export const statuses=['done','moved','changed','partial','rest','unknown'];
export const timeOK=x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
export const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!isNaN(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
const fail=()=>{throw Error('생활계획표의 시간과 활동 내용을 확인해 주세요.')};
const string=(x,max,required=false)=>{if(typeof x!=='string'||x.length>max||(required&&!x.trim()))fail();return x.trim()};
const id=x=>{if(typeof x!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(x))fail();return x};
export function validateRows(raw){
 if(!Array.isArray(raw)||raw.length>24)fail();const seen=new Set();
 return raw.map(x=>{if(!x||!timeOK(x.time)||typeof x.optional!=='boolean')fail();const key=id(x.id);if(seen.has(key))fail();seen.add(key);return {id:key,time:x.time,name:string(x.name,100,true),optional:x.optional}}).sort((a,b)=>a.time.localeCompare(b.time));
}
export function validateWeekdays(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['0','1','2','3','4','5','6'].includes(k)))fail();
 return Object.fromEntries(Object.entries(raw).map(([k,value])=>[k,validateRows(value)]));
}
export function validateDay(raw){
 if(!raw||typeof raw!=='object'||!raw.records||typeof raw.records!=='object'||Array.isArray(raw.records)||!Array.isArray(raw.extras)||raw.extras.length>12)fail();
 const rows=validateRows(raw.rows),byId=new Map(rows.map(r=>[r.id,r])),records=Object.create(null);
 for(const [key,r] of Object.entries(raw.records)){const plan=byId.get(key);if(!plan||!r||!statuses.includes(r.status))fail();
   let actualTime=string(r.actualTime,5),actualName=string(r.actualName,100),memo=string(r.memo??'',160);
   if(actualTime&&!timeOK(actualTime))fail();if(['moved','changed'].includes(r.status)&&!timeOK(actualTime))fail();
   if(r.status==='changed'&&!actualName)fail();
   if(r.status==='unknown')actualTime='';
   if(r.status==='rest'){actualTime='';actualName=''}else if(r.status==='done'){actualTime=plan.time;actualName=plan.name}else if(!actualName){actualName=plan.name}
   records[key]={status:r.status,actualTime,actualName,memo};
 }
 const seen=new Set();const extras=raw.extras.map(r=>{if(!r||!(r.actualTime===''||timeOK(r.actualTime)))fail();let key=id(r.id);if(seen.has(key))fail();seen.add(key);return {id:key,actualTime:r.actualTime,actualName:string(r.actualName,100,true),memo:string(r.memo??'',160)}});
 const result={rows,records,extras};
 if(Object.hasOwn(raw,'focusIds')){
   if(!Array.isArray(raw.focusIds)||raw.focusIds.length>3||new Set(raw.focusIds).size!==raw.focusIds.length||raw.focusIds.some(x=>!byId.has(x)))fail();
   result.focusIds=[...raw.focusIds];
 }
 if(Object.hasOwn(raw,'review')){
   const v=raw.review;if(!v||typeof v!=='object'||Array.isArray(v))fail();
   const allowed={focusId:['',...byId.keys()],reason:['','easy','distracted','tired','changed','hard','other'],feeling:['','good','fun','mixed','hard','unknown'],strategy:['','small','prepare','break','reschedule','help','same']};
   if(Object.keys(v).some(k=>!Object.hasOwn(allowed,k)))fail();
   const review={};for(const [k,values] of Object.entries(allowed)){const value=v[k]??'';if(!values.includes(value))fail();review[k]=value}result.review=review;
 }
 return result;
}
