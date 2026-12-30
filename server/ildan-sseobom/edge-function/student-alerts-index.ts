import {createClient} from 'npm:@supabase/supabase-js@2';
import {send as pushSend} from 'jsr:@daaku/webpush@0.2.0';
import {validate,dueRules,scheduleBody,newerVersion,parseRelease} from './student-alerts-core.mjs';
const env=(k:string)=>Deno.env.get(k)||'';
const enc=new TextEncoder(),dec=new TextDecoder();
const B=Uint8Array as any;
if(typeof B.fromBase64!=='function')Object.defineProperty(B,'fromBase64',{configurable:true,value:(input:string,opts:any={})=>Uint8Array.from(atob(opts.alphabet==='base64url'?input.replace(/-/g,'+').replace(/_/g,'/'):input),c=>c.charCodeAt(0))});
if(typeof (Uint8Array.prototype as any).toBase64!=='function')Object.defineProperty(Uint8Array.prototype,'toBase64',{configurable:true,value:function(this:Uint8Array,opts:any={}){let binary='';for(let i=0;i<this.length;i+=8192)binary+=String.fromCharCode(...this.subarray(i,i+8192));let s=btoa(binary);if(opts.alphabet==='base64url')s=s.replace(/\+/g,'-').replace(/\//g,'_');return opts.omitPadding?s.replace(/=+$/,''):s}});
const hash=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const b64=(a:Uint8Array)=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const key=async()=>{const secret=env('SUPABASE_SERVICE_ROLE_KEY');if(!secret)throw Error('missing encryption');return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('ildan-student-alerts-v1:'+secret)),'AES-GCM',false,['encrypt','decrypt'])};
async function encrypt(uid:string,rules:any[]){const nonce=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:enc.encode(uid)},await key(),enc.encode(JSON.stringify(rules)));return {rules_nonce:b64(nonce),rules_ciphertext:b64(new Uint8Array(cipher))}}
async function decrypt(uid:string,row:any){return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(row.rules_nonce),additionalData:enc.encode(uid)},await key(),unb64(row.rules_ciphertext))))}
function goodEndpoint(raw:string){try{const u=new URL(raw),h=u.hostname;return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&(h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h==='push.services.mozilla.com'||h==='web.push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com'))}catch{return false}}
const read=(r:any)=>{if(r.error)throw Error('database failure');return r.data};
const settings='ildan_student_alert_settings',events='ildan_student_alert_events',prefs='ildan_student_reminder_preferences',subs='ildan_student_reminder_subscriptions';
const site='https://ulmoa0701-a11y.github.io/ulmoa-sam/test/ildan-sseobom/supabase-staging/';
const liveVersion=async()=>{try{const r=await fetch(site+'?release='+Math.floor(Date.now()/60000),{cache:'no-store',signal:AbortSignal.timeout(6000)});return r.ok?parseRelease(await r.text()):null}catch{return null}};
async function readSettings(db:any,uid:string){const row=read(await db.from(settings).select('*').eq('student_id',uid).maybeSingle());const pref=read(await db.from(prefs).select('enabled').eq('student_id',uid).maybeSingle());
 const devices=await db.from(subs).select('id',{count:'exact',head:true}).eq('student_id',uid);if(devices.error)throw Error('device failure');
 const history=read(await db.from(events).select('kind,attempted_at,accepted_count').eq('student_id',uid).order('attempted_at',{ascending:false}).limit(20));
 return {scheduleEnabled:row?.schedule_enabled??false,feedbackEnabled:row?.feedback_enabled??false,updateEnabled:row?.update_enabled??false,showDetails:row?.show_details??false,rules:row?await decrypt(uid,row):[],updatedAt:row?.updated_at??null,deviceReady:!!pref?.enabled&&devices.count>0,history:history.map((x:any)=>({kind:x.kind,at:x.attempted_at,accepted:x.accepted_count>0}))};
}
async function emit(db:any,config:any,uid:string,devices:any[],kind:string,event:string,body:string,expectedUpdatedAt:string){
 const eventKey=await hash(event); 
 const claim=read(await db.from(events).upsert({student_id:uid,event_key:eventKey,kind},{onConflict:'student_id,event_key',ignoreDuplicates:true}).select('event_key'));
 if(!claim?.length)return 0; // concurrent workers cannot send duplicates
 let accepted=0;
 for(const d of devices){
  if(!goodEndpoint(d.endpoint))continue;
  // Check opt-in again before each provider request after a settings change.
  const p=read(await db.from(prefs).select('enabled').eq('student_id',uid).maybeSingle());
  const s=read(await db.from(settings).select('schedule_enabled,feedback_enabled,update_enabled,show_details,updated_at').eq('student_id',uid).maybeSingle());
  if(!p?.enabled||!s?.[kind+'_enabled']||s.updated_at!==expectedUpdatedAt)break;
  const safeBody=kind==='schedule'&&!s.show_details?'지금 계획한 활동을 확인해 볼까?':body;
  try{await pushSend({endpoint:d.endpoint,keys:{p256dh:d.p256dh,auth:d.auth_key}},JSON.stringify({title:'일단써봄',body:safeBody,kind:'student-'+kind,tag:'ildan-'+eventKey.slice(0,24)}),{vapid:config.vapid_jwk,subscriber:'https://ulmoa.co.kr',ttl:kind==='schedule'?300:3600,urgency:'normal'});accepted++}catch{/* No endpoint, content or credentials in logs. */}
 }
 read(await db.from(events).update({accepted_count:accepted}).eq('student_id',uid).eq('event_key',eventKey));return accepted
}
async function dispatch(db:any,req:Request,send:any){
 if(req.method!=='POST')return send({error:'POST 전용입니다.'},405);
 const config=read(await db.from('ildan_push_server_config').select('vapid_jwk,dispatch_token').eq('singleton',true).maybeSingle());
 const supplied=req.headers.get('x-ildan-push-dispatch')||'';
 if(!config||!supplied||supplied.length>200||await hash(supplied)!==await hash(config.dispatch_token))return send({error:'권한이 없습니다.'},403);
 const rows=read(await db.from(settings).select('*').or('schedule_enabled.eq.true,feedback_enabled.eq.true,update_enabled.eq.true').limit(200));
 const version=rows.some((r:any)=>r.update_enabled)?await liveVersion():null;let accepted=0,failed=0;const now=new Date();
 for(const r of rows){try{
  const uid=r.student_id,m=read(await db.from('ildan_members').select('role,therapist_id').eq('user_id',uid).maybeSingle());if(m?.role!=='student')continue;
  const pref=read(await db.from(prefs).select('enabled,updated_at').eq('student_id',uid).maybeSingle());if(!pref?.enabled)continue;
  const devices=read(await db.from(subs).select('endpoint,p256dh,auth_key').eq('student_id',uid).limit(10));if(!devices.length)continue;
  if(r.schedule_enabled)for(const rule of dueRules(await decrypt(uid,r),now)){
   // Opting in late must not emit reminders for past minutes before settings were saved.
   const planned=Date.parse(rule.event.split(':')[1]+'T'+rule.time+':00+09:00');if(planned+60000<=Math.max(new Date(r.updated_at).getTime(),new Date(pref.updated_at).getTime()))continue;
   accepted+=await emit(db,config,uid,devices,'schedule',rule.event,scheduleBody(rule,r.show_details),r.updated_at);
  }
  if(r.feedback_enabled&&m.therapist_id){
   const since=new Date(Math.max(new Date(r.feedback_since).getTime(),new Date(pref.updated_at).getTime(),now.getTime()-86400000)).toISOString();
   const feedback=read(await db.from('ildan_practice_feedback').select('record_id,updated_at,ildan_practice_records!inner(author_id,student_id,therapist_id,kind,shared_at)').eq('therapist_id',m.therapist_id).eq('ildan_practice_records.author_id',uid).eq('ildan_practice_records.student_id',uid).eq('ildan_practice_records.therapist_id',m.therapist_id).eq('ildan_practice_records.kind','student').not('ildan_practice_records.shared_at','is',null).gte('updated_at',since).order('updated_at',{ascending:false}).limit(20));
   for(const f of feedback)accepted+=await emit(db,config,uid,devices,'feedback','feedback:'+f.record_id+':'+f.updated_at,'선생님의 새로운 코멘트나 반응이 도착했어. 내 기록에서 확인해 봐.',r.updated_at);
  }
  if(r.update_enabled&&version&&newerVersion(version,r.last_release)){
   accepted+=await emit(db,config,uid,devices,'update','update:'+version,'새로운 일단써봄 업데이트가 있어. 앱을 다시 열어 봐!',r.updated_at);
   read(await db.from(settings).update({last_release:version}).eq('student_id',uid).eq('last_release',r.last_release));
  }
 }catch{failed++}}
 return send({ok:failed===0,accepted,failed});
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get('origin')||'',allowed=env('PUBLIC_SITE_ORIGIN')||'https://ulmoa0701-a11y.github.io';
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin===allowed?{'Access-Control-Allow-Origin':allowed,'Vary':'Origin'}:{})};
 const send=(data:any,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&origin!==allowed)return send({error:'허용되지 않은 출처입니다.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Max-Age':'600'}});
 try{
  if(!env('SUPABASE_URL')||!env('SUPABASE_SERVICE_ROLE_KEY') )return send({error:'알림 서버 설정을 확인해 주세요.'},503);
  const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
  const path=new URL(req.url).pathname.split('/').pop();
  if(path==='dispatch')return await dispatch(db,req,send);
  if(path==='health'&&req.method==='GET')return send({ready:true,mode:'optional-student-alerts'});
  if(path!=='student-alerts-settings')return send({error:'찾을 수 없어요.'},404);
  const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if(!token)return send({error:'로그인이 필요해요.'},401);
  const user=await db.auth.getUser(token);if(user.error||!user.data.user)return send({error:'로그인이 필요해요.'},401);
  const uid=user.data.user.id;
  const member=read(await db.from('ildan_members').select('role').eq('user_id',uid).maybeSingle());
  if(member?.role!=='student')return send({error:'학생 계정에서만 사용할 수 있어요.'},403);
  if(req.method==='GET')return send(await readSettings(db,uid));
  if(req.method!=='POST')return send({error:'지원하지 않는 요청입니다.'},405);
  const raw=await req.text();if(raw.length>100000)return send({error:'최대 168개 알림까지 설정할 수 있어요.'},413);
  let input,requested;try{requested=JSON.parse(raw);input=validate(requested)}catch(e){return send({error:'알림의 시간, 요일, 활동, 문구를 확인해 줘. (줄바꿈·특수 괄호 제외)'},400)}
  const old=read(await db.from(settings).select('feedback_enabled,feedback_since,update_enabled,last_release,updated_at').eq('student_id',uid).maybeSingle());
  const now=new Date().toISOString();
  if(Object.hasOwn(requested,'ifUpdatedAt')&&requested.ifUpdatedAt!==(old?.updated_at??null))return send({error:'알림 설정이 다른 곳에서 바뀌었어. 다시 확인해 줘.'},409);
  const value={student_id:uid,schedule_enabled:input.scheduleEnabled,feedback_enabled:input.feedbackEnabled,update_enabled:input.updateEnabled,show_details:input.showDetails,...await encrypt(uid,input.rules),feedback_since:old?.feedback_enabled&&input.feedbackEnabled?old.feedback_since:now,last_release:old?.update_enabled&&input.updateEnabled?old.last_release:input.version,updated_at:now};
  if(old){const result=read(await db.from(settings).update(value).eq('student_id',uid).eq('updated_at',old.updated_at).select('student_id'));if(!result.length)return send({error:'알림 설정이 다른 곳에서 바뀌었어. 다시 확인해 줘.'},409)}
  else {const result=await db.from(settings).insert(value);if(result.error)return send({error:'알림 설정을 다시 확인해 줘.'},409)}
  return send({ok:true});
 }catch{return send({error:'알림 설정을 처리하지 못했어요. 잠시 후 다시 시도해 줘.'},500)}
});
