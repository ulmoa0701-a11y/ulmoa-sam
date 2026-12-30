// Pure validation and event scheduling, shared by the Edge Function and tests.
export const VERSION=/^\d{8}-\d{1,4}$/;
export const timePattern=/^([01]\d|2[0-3]):[0-5]\d$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text=(value,max,required=false)=>{
 if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f<>]/.test(value)||required&&!value.trim())throw Error('알림 문구와 활동을 확인해 줘.');
 return value.trim();
};
export function validate(input){
 if(!input||!VERSION.test(input.version)||!Array.isArray(input.rules)||input.rules.length>168)throw Error('알림 설정을 확인해 줘.');
 const result={version:input.version,rules:[]},ids=new Set(),sources=new Set();
 for(const name of ['scheduleEnabled','feedbackEnabled','updateEnabled','showDetails']){
  if(typeof input[name]!=='boolean')throw Error('알림 설정을 확인해 줘.');result[name]=input[name];
 }
 for(const r of input.rules){
  if(!r||!uuid.test(r.id)||ids.has(r.id)||!Number.isInteger(r.day)||r.day<0||r.day>6||!timePattern.test(r.time)||typeof r.enabled!=='boolean')throw Error('요일과 시간을 확인해 줘.');
  const source=r.source==null?null:text(r.source,100,true);
  if(source&&(sources.has(source)||!source.startsWith(r.day+':')))throw Error('중복된 활동을 확인해 줘.');
  ids.add(r.id);if(source)sources.add(source);
  result.rules.push({id:r.id,day:r.day,time:r.time,enabled:r.enabled,activity:text(r.activity,100,true),message:text(r.message,100),source});
 }
 return result;
}
export function seoulClock(now){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday),minute:Number(p.hour)*60+Number(p.minute)};
}
export function dueRules(rules,now){
 // Never deliver old missed reminders when a device or worker comes back online.
 const c=seoulClock(now);return rules.filter(r=>r.enabled&&r.day===c.day).filter(r=>{const [h,m]=r.time.split(':').map(Number);const diff=c.minute-(h*60+m);return diff>=0&&diff<5;}).map(r=>({...r,event:'schedule:'+c.date+':'+r.id}));
}
export function scheduleBody(r,details){
 if(!details)return '지금 계획한 활동을 확인해 볼까?';
 return (r.time+' · '+r.activity+' — '+(r.message||'지금 시작해 볼까?')).slice(0,220);
}
export function newerVersion(next,prev){
 if(!VERSION.test(next)||!VERSION.test(prev))return false;
 const [a,b]=next.split('-').map(Number),[c,d]=prev.split('-').map(Number);
 return a>c||a===c&&b>d;
}
export function parseRelease(html){return html.match(/app\.js\?v=(\d{8}-\d{1,4})["']/)?.[1]||null}
