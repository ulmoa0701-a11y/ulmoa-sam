// No direct table access from clients. Reuse verified JWT, assignment checks,
// existing encrypted practice payload helpers and the sandbox-only gate.
import {dateOK,validateRows,validateDay,validateWeekdays} from './planner-contract.mjs';
export async function practicePlanner({apiName,request,admin,member,uid,send,body,seal,open,checkStudent}:any){
 const url=new URL(request.url),role=member.role;
 if(!['student','therapist'].includes(role))return send({error:'학생과 담당 치료사만 사용할 수 있어요.'},403);
 const post=request.method==='POST',b=post?await body(request):{},studentId=role==='student'?uid:(post?b.studentId:url.searchParams.get('studentId'));
 const therapistId=role==='therapist'?uid:member.therapist_id;
 if(typeof studentId!=='string'||!therapistId||!(await checkStudent(admin,studentId,therapistId)))return send({error:'담당 학생 연결을 확인해 주세요.'},403);
 const settingsTable='ildan_life_planner_settings', daysTable='ildan_life_planner_days';
 const {data:settings,error:se}=await admin.from(settingsTable).select('*').eq('student_id',studentId).maybeSingle();
 if(se)throw Error('PLANNER_SETTINGS_READ_FAILED');
 const enabled=!!settings?.enabled&&settings.assigned_by===therapistId;
 if(apiName==='practice-planner-enable'&&post&&role==='therapist'){
   if(typeof b.enabled!=='boolean')return send({error:'사용 여부를 확인해 주세요.'},400);
   if(settings){
     // Disable/re-enable only, without replacing the student's saved template.
     // On reassignment old materials remain private until a student reshares.
     const {error}=await admin.from(settingsTable).update({enabled:b.enabled,assigned_by:uid,updated_at:new Date().toISOString()}).eq('student_id',studentId);
     if(error)throw Error('PLANNER_ENABLE_FAILED');
   }else if(b.enabled){
     let rows;try{rows=validateRows(b.rows??[])}catch(e){return send({error:(e as Error).message},400)}
     const enc=await seal({rows});const {error}=await admin.from(settingsTable).insert({student_id:studentId,enabled:true,assigned_by:uid,template_nonce:enc.nonce,template_ciphertext:enc.ciphertext});
     if(error)throw Error('PLANNER_ENABLE_FAILED');
   }
   return send({enabled:b.enabled});
 }
 if(apiName==='practice-planner'&&!post){
   if(!enabled)return send({enabled:false,days:[],rows:[],templateRevision:0});
   const start=url.searchParams.get('from'),end=url.searchParams.get('to');
   if(!dateOK(start)||!dateOK(end)||Date.parse(end!)-Date.parse(start!)>31*86400000||start!>end!)return send({error:'조회 기간을 확인해 주세요.'},400);
   let q=admin.from(daysTable).select('day,private_nonce,private_ciphertext,shared_with,revision').eq('student_id',studentId).gte('day',start).lte('day',end).order('day');
   if(role==='therapist')q=q.eq('shared_with',uid);
   const {data,error}=await q;if(error)throw Error('PLANNER_READ_FAILED');
   const days=await Promise.all((data||[]).map(async (r:any)=>({day:r.day,...await open(r.private_nonce,r.private_ciphertext),shared:r.shared_with===therapistId,revision:r.revision})));
   const template=role==='student'?await open(settings.template_nonce,settings.template_ciphertext):{rows:[],weekdays:{}};
   return send({enabled:true,days,rows:template.rows,weekdays:template.weekdays??{},templateRevision:role==='student'?settings.revision:0});
 }
 if(!enabled||role!=='student')return send({error:'학생이 활성화된 생활계획표에서만 기록할 수 있어요.'},403);
 if(apiName==='practice-planner-template'&&post){
   let rows,weekdays;try{rows=validateRows(b.rows);weekdays=Object.hasOwn(b,'weekdays')?validateWeekdays(b.weekdays):(await open(settings.template_nonce,settings.template_ciphertext)).weekdays??{}}catch(e){return send({error:(e as Error).message},400)}
   if(b.revision!==settings.revision)return send({error:'다른 기기에서 계획이 바뀌었어요. 새로고침 후 다시 수정해 주세요.'},409);
   const enc=await seal({rows,weekdays});
   const {data,error}=await admin.from(settingsTable).update({template_nonce:enc.nonce,template_ciphertext:enc.ciphertext,revision:settings.revision+1,updated_at:new Date().toISOString()}).eq('student_id',uid).eq('revision',settings.revision).select('revision').maybeSingle();
   if(error||!data)return send({error:'저장 충돌이 발생했어요. 다시 확인해 주세요.'},409);
   return send({revision:data.revision});
 }
 if(apiName==='practice-planner-day'&&post){
   if(!dateOK(b.day)||typeof b.shared!=='boolean'||!Number.isInteger(b.revision)||b.revision<0)return send({error:'기록 날짜를 확인해 주세요.'},400);
   let day;try{day=validateDay(b.data)}catch(e){return send({error:(e as Error).message},400)}
   const {data:old,error:oe}=await admin.from(daysTable).select('revision,private_nonce,private_ciphertext').eq('student_id',uid).eq('day',b.day).maybeSingle();
   if(oe)throw Error('PLANNER_DAY_READ_FAILED');
   if((old?.revision||0)!==b.revision)return send({error:'다른 기기에서 기록이 바뀌었어요. 새로고침 후 다시 기록해 주세요.'},409);
   // Old cached clients do not send the optional review; keep it intact.
   if(old&&(!Object.hasOwn(b.data,'review')||!Object.hasOwn(b.data,'focusIds'))){const previous=await open(old.private_nonce,old.private_ciphertext);const prior={...(!Object.hasOwn(b.data,'review')&&previous.review?{review:previous.review}:{}),...(!Object.hasOwn(b.data,'focusIds')&&previous.focusIds?{focusIds:previous.focusIds}:{})};try{day=validateDay({...day,...prior})}catch(e){return send({error:'기존 돌아보기와 목표를 보존하려면 새로고침해 주세요.'},409)} }
   const enc=await seal(day);const values={private_nonce:enc.nonce,private_ciphertext:enc.ciphertext,shared_with:b.shared?therapistId:null,revision:b.revision+1,updated_at:new Date().toISOString()};
   let result=old?await admin.from(daysTable).update(values).eq('student_id',uid).eq('day',b.day).eq('revision',b.revision).select('revision').maybeSingle():await admin.from(daysTable).insert({student_id:uid,day:b.day,...values}).select('revision').maybeSingle();
   if(result.error||!result.data)return send({error:'저장 충돌이 발생했어요. 다시 확인해 주세요.'},409);
   return send({revision:result.data.revision,shared:b.shared});
 }
 return send({error:'지원하지 않는 생활계획표 요청입니다.'},405);
}
