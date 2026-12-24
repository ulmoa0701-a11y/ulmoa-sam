// Independent optional life planner API, intentionally does not deploy or alter ildan-api.
// Sandbox practice only, using the same existing authenticated membership and assignment rules.
import {createClient} from 'npm:@supabase/supabase-js@2';
import {practicePlanner} from './practice-planner.ts';
const env=(name:string)=>Deno.env.get(name)||'';
const allowed='https://ulmoa0701-a11y.github.io';
const encoder=new TextEncoder(),decoder=new TextDecoder();
const endpoints=new Set(['practice-planner','practice-planner-enable','practice-planner-template','practice-planner-day']);
const b64=(u:Uint8Array)=>btoa(String.fromCharCode(...u));
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
let cachedKey:CryptoKey|null=null;
async function key(){
 if(cachedKey)return cachedKey;
 // Same sandbox key lifecycle as existing practice records, with a separate purpose label.
 // Never rotate the service role key without a migration of existing practice data.
 // This is not approved for clinical storage.
 const raw=env('SUPABASE_SERVICE_ROLE_KEY');if(!raw)throw Error('PLANNER_KEY_MISSING');
 const hash=await crypto.subtle.digest('SHA-256',encoder.encode('ildan-life-planner-v1:'+raw));
 cachedKey=await crypto.subtle.importKey('raw',hash,'AES-GCM',false,['encrypt','decrypt']);
 return cachedKey;
}
async function seal(payload:unknown){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),encoder.encode(JSON.stringify(payload)));
 return {nonce:b64(iv),ciphertext:b64(new Uint8Array(encrypted))};
}
async function open(nonce:string,ciphertext:string){
 return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(nonce)},await key(),unb64(ciphertext))));
}
async function body(request:Request){
 const reader=request.body?.getReader();if(!reader)throw Error('INVALID_BODY');
 const chunks:Uint8Array[]=[];let length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>64000){await reader.cancel();throw Error('BODY_TOO_LARGE')}chunks.push(value)}
 const bytes=new Uint8Array(length);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 const value=JSON.parse(decoder.decode(bytes));if(!value||typeof value!=='object'||Array.isArray(value))throw Error('INVALID_BODY');return value;
}
const checkStudent=async(admin:any,studentId:string,therapistId:string)=>{
 if(!/^[a-f0-9-]{36}$/i.test(studentId)||!therapistId)return false;
 const {data,error}=await admin.from('ildan_members').select('user_id').eq('user_id',studentId).eq('role','student').eq('therapist_id',therapistId).maybeSingle();
 if(error)throw Error('STUDENT_LOOKUP_FAILED');return !!data;
};
Deno.serve(async(request:Request)=>{
 const origin=request.headers.get('origin')||'';
 const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'});
 if(origin&&origin!==allowed)return new Response(null,{status:403,headers});
 if(origin===allowed)headers.set('Access-Control-Allow-Origin',allowed);
 const send=(value:object,status=200)=>new Response(JSON.stringify(value),{status,headers});
 if(request.method==='OPTIONS'){
  headers.set('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  headers.set('Access-Control-Allow-Headers','authorization,apikey,content-type');
  return new Response(null,{status:204,headers});
 }
 if(!['GET','POST'].includes(request.method))return send({error:'지원하지 않는 요청입니다.'},405);
 const url=env('SUPABASE_URL'),pubkey=env('SUPABASE_ANON_KEY'),secret=env('SUPABASE_SERVICE_ROLE_KEY');
 if(url!=='https://miohovwmhmtcvkurjamm.supabase.co'||env('CLINICAL_WRITES_ENABLED')==='true')return send({error:'연습 환경 전용입니다.'},403);
 const apiName=new URL(request.url).pathname.split('/').filter(Boolean).at(-1)||'';
 if(apiName==='health'&&request.method==='GET'){
  try{
   if(!url||!pubkey||!secret)throw Error('CONFIG_MISSING');
   const check=await seal({probe:'planner-ready'});
   if((await open(check.nonce,check.ciphertext)).probe!=='planner-ready')throw Error('KEY_CHECK_FAILED');
   const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
   // Schema availability only: HEAD queries do not return any user records or counts.
   const a=await admin.from('ildan_life_planner_settings').select('revision',{head:true}).limit(0);
   const b=await admin.from('ildan_life_planner_days').select('revision',{head:true}).limit(0);
   if(a.error||b.error)throw Error('SCHEMA_NOT_READY');
   return send({ready:true,mode:'practice-only'});
  }catch{return send({ready:false,mode:'practice-only'},503)}
 }
 if(!endpoints.has(apiName))return send({error:'경로를 찾을 수 없습니다.'},404);
 if((apiName==='practice-planner')!==(request.method==='GET'))return send({error:'지원하지 않는 요청입니다.'},405);
 const bearer=request.headers.get('authorization')||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(bearer))return send({error:'로그인이 필요합니다.'},401);
 try{
  if(!url||!pubkey||!secret)throw Error('CONFIG_MISSING');
  const auth=createClient(url,pubkey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await auth.auth.getUser(bearer.slice(7));
  if(error||!data.user||!(data.user.email_confirmed_at||data.user.phone_confirmed_at))return send({error:'로그인이 필요합니다.'},401);
  const uid=data.user.id;
  const userDb=createClient(url,pubkey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:bearer}}});
  const {data:member,error:me}=await userDb.from('ildan_members').select('user_id,role,therapist_id').eq('user_id',uid).maybeSingle();
  if(me||!member||!['student','therapist'].includes(member.role))return send({error:'학생과 담당 치료사만 사용할 수 있어요.'},403);
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  return await practicePlanner({apiName,request,admin,member,uid,send,body,seal,open,checkStudent});
 }catch{return send({error:'생활계획표에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'},503)}
});
