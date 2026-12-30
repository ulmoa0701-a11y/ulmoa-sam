// Optional student notification preferences: explicit opt in, no clinical details.
export const releaseVersion='20261230-2';
const weekdays=['일','월','화','수','목','금','토'];
const dayOrder=[1,2,3,4,5,6,0];
const el=(t,s,c)=>{const x=document.createElement(t);if(s!=null)x.textContent=s;if(c)x.className=c;return x};
const button=(s,f,cls='button-ghost')=>{const x=el('button',s,cls);x.type='button';x.onclick=f;return x};
const field=(s,x)=>{const y=el('label');y.append(el('span',s),x);return y};
const input=(type,v='')=>{const x=el('input');x.type=type;if(type==='checkbox')x.checked=Boolean(v);else x.value=v;return x};
const dayNow=()=>Number(new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'Asia/Seoul'}).format(new Date()).replace(/Sun|Mon|Tue|Wed|Thu|Fri|Sat/,v=>String(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(v))));
const today=()=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day};
const defaultMessage=activity=>activity.length<70?activity+' 할 시간이야. 지금 시작해 볼까?':'지금 계획한 활동을 시작해 볼까?';
export function mergePlanAlerts(plan,old=[]){
 const prev=new Map(old.filter(r=>r.source).map(r=>[r.source,r]));const newRules=old.filter(r=>!r.source);
 for(const day of dayOrder){
  const rows=Object.hasOwn(plan.weekdays||{},String(day))?plan.weekdays[String(day)]:(plan.rows||[]);
  for(const row of rows){const source=day+':'+row.id,prior=prev.get(source);newRules.push({id:prior?.id||crypto.randomUUID(),day,time:row.time,activity:row.name.slice(0,100),message:prior?.message||defaultMessage(row.name),enabled:prior?.enabled??!row.optional,source})}
 }
 return newRules;
}
// Once imported, weekday rules follow planner saves. Manual rules are preserved.
export async function syncPlannerAlerts(api,plan){
 const cfg=await api('student-alerts-settings');
 if(!cfg.rules?.some(r=>r.source))return false;
 const rules=mergePlanAlerts(plan,cfg.rules);
 if(rules.length>168)throw Error('최대 168개 알림까지 설정할 수 있어.');
 await api('student-alerts-settings',{method:'POST',body:{scheduleEnabled:cfg.scheduleEnabled,feedbackEnabled:cfg.feedbackEnabled,updateEnabled:cfg.updateEnabled,showDetails:cfg.showDetails,rules,version:releaseVersion,ifUpdatedAt:cfg.updatedAt}});
 return true;
}
export async function setupStudentAlerts({slot,api,toast}){
 if(!slot)return;
 slot.replaceChildren(el('h2','시간표·댓글·업데이트 알림'),el('p','내 휴대폰에 필요한 알림만 골라 켜고, 요일과 시간에 맞춰 문구를 정해 봐.','muted'));
 const body=el('div'),status=el('p','알림 설정을 확인하는 중…','muted');status.setAttribute('role','status');slot.append(status,body);
 let cfg=null,busy=false,chosen=dayNow();if(!dayOrder.includes(chosen))chosen=1;
 let dirty=false;
 const setDirty=()=>{dirty=true;status.textContent='수정한 내용은 저장 버튼을 누르면 적용돼.'};
 const refresh=async()=>{try{cfg=await api('student-alerts-settings');if(!slot.isConnected)return;cfg.rules=Array.isArray(cfg.rules)?cfg.rules:[];status.textContent=cfg.deviceReady?'휴대폰 알림 연결됨 · 필요한 알림을 선택해 줘.':'휴대폰 알림을 먼저 위에서 켜 줘. 설정은 미리 저장할 수 있어.';dirty=false;draw()}catch{status.textContent='추가 알림 설정을 불러오지 못했어. 잠시 후 다시 확인해 줘.';body.replaceChildren(button('다시 확인',refresh))}};
 const run=async fn=>{if(busy)return;busy=true;const changed=[...body.querySelectorAll('button,input,select,textarea')].filter(x=>!x.disabled);changed.forEach(x=>x.disabled=true);try{await fn()}catch(e){status.textContent=e.message||'설정에 실패했어.'}finally{busy=false;changed.forEach(x=>x.disabled=false)}};
 function draw(){
  body.replaceChildren();
  const opts=el('div',null,'sa-options');
  for(const [k,title,desc] of [['scheduleEnabled','시간표 알림','정해 둔 시간에 활동을 제안해 줘.'],['feedbackEnabled','선생님 코멘트 알림','새 반응이나 코멘트가 오면 알려줘. 내용은 잠금화면에 나오지 않아.'],['updateEnabled','업데이트 알림','새 버전이 공개되면 알려줘.'],['showDetails','알림에 시간·활동·내 문구 표시','잠금화면에도 문구가 보일 수 있어. 이름, 연락처, 상담내용은 쓰지 마.']]){
   const x=input('checkbox',cfg[k]);x.onchange=()=>{cfg[k]=x.checked;setDirty();if(k==='showDetails')draw()};const y=el('label',null,'sa-toggle');const z=el('div');z.append(el('strong',title),el('p',desc,'muted'));y.append(x,z);opts.append(y);
  }
  body.append(opts);
  const h=el('div',null,'sa-header');h.append(el('h3','요일별 알림 시간표'),button('생활계획표에서 가져오기',()=>run(async()=>{
    const plan=await api('practice-planner?from='+today()+'&to='+today());
    if(!plan.enabled)throw Error('생활계획표를 먼저 켜 줘.');
    const next=mergePlanAlerts(plan,cfg.rules);if(next.length>168)throw Error('최대 168개까지 설정할 수 있어. 일부 알림을 지운 뒤 다시 시도해 줘.');
    cfg.rules=next;setDirty();draw();status.textContent='시간표를 가져왔어. 예전 문구는 같은 활동에 유지했어. 아래에서 바꾸고 저장해 줘.';
  })));
  body.append(h,el('p','생활계획표에서 가져온 활동은 계획을 저장하면 알림 시간도 맞춰져. 알림을 받기 싫은 활동은 끄고, 별도로 알림을 추가할 수도 있어.','muted'));
  const tabs=el('div',null,'sa-tabs');
  for(const d of dayOrder){const n=cfg.rules.filter(r=>r.day===d&&r.enabled).length;const btn=button(weekdays[d]+' '+n+'개',()=>{chosen=d;draw()});btn.classList.toggle('sa-selected',chosen===d);btn.setAttribute('aria-pressed',String(chosen===d));tabs.append(btn)}
  body.append(tabs);
  const list=el('div',null,'sa-rule-list');
  const rules=cfg.rules.filter(r=>r.day===chosen).sort((a,b)=>a.time.localeCompare(b.time));
  if(!rules.length)list.append(el('p','이 요일에 정한 알림이 없어. 시간표를 가져오거나 직접 추가해 봐.','muted'));
  for(const r of rules){
   const card=el('article',null,'sa-rule');const top=el('div',null,'sa-rule-top');const enabled=input('checkbox',r.enabled);enabled.onchange=()=>{r.enabled=enabled.checked;setDirty()};
   const time=input('time',r.time);time.onchange=()=>{r.time=time.value;setDirty()};
   const act=input('text',r.activity);act.maxLength=100;act.placeholder='예: 코딩, 운동';act.oninput=()=>{r.activity=act.value;setDirty()};
   const msg=el('textarea');msg.rows=2;msg.maxLength=100;msg.value=r.message;msg.placeholder='예: 잠깐 쉬고 다시 시작해 볼까?';msg.oninput=()=>{r.message=msg.value;setDirty()};
   const preview=el('p','','sa-preview');const paint=()=>{preview.textContent=cfg.showDetails?r.time+' · '+r.activity+' — '+(r.message.trim()||'지금 시작해 볼까?'):'일단써봄 · 계획한 활동을 확인할 시간이야.'};
   for(const x of [time,act,msg])x.addEventListener('input',paint);paint();
   top.append(field('알림 켜기',enabled),field('시간',time));
   if(r.source){time.readOnly=true;act.readOnly=true;top.append(el('small','생활계획표 연결','muted'))}else top.append(button('삭제',()=>{cfg.rules=cfg.rules.filter(x=>x.id!==r.id);setDirty();draw()}));
   card.append(top,field('활동',act),field('나에게 들려줄 문구',msg),preview);
   if('speechSynthesis' in window)card.append(button('문구 읽어보기',()=>{const utterance=new SpeechSynthesisUtterance(r.message.trim()||defaultMessage(r.activity));utterance.lang='ko-KR';window.speechSynthesis.cancel();window.speechSynthesis.speak(utterance)}));
   list.append(card)
  }
  body.append(list,button('＋ '+weekdays[chosen]+'요일 알림 추가',()=>{if(cfg.rules.length>=168){status.textContent='최대 168개까지 추가할 수 있어.';return}cfg.rules.push({id:crypto.randomUUID(),day:chosen,time:'09:00',activity:'',message:'',enabled:true,source:null});setDirty();draw()}));
  const save=button('알림 설정 저장',()=>run(async()=>{
    if(cfg.rules.some(r=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)||!r.activity.trim()))throw Error('모든 알림의 시간과 활동을 확인해 줘.');
    if(cfg.showDetails&&!confirm('알림 문구가 잠금화면에서 보일 수 있어. 개인정보·상담 내용 없이 저장할까?'))return;
    const value={scheduleEnabled:cfg.scheduleEnabled===true,feedbackEnabled:cfg.feedbackEnabled===true,updateEnabled:cfg.updateEnabled===true,showDetails:cfg.showDetails===true,rules:cfg.rules.map(r=>({...r,activity:r.activity.trim(),message:r.message.trim().replace(/\s+/g,' ')})),version:releaseVersion,ifUpdatedAt:cfg.updatedAt};
    await api('student-alerts-settings',{method:'POST',body:value});toast?.('알림 설정을 저장했어.');await refresh();status.textContent='서버에 알림 설정을 저장했어. 실제 수신은 휴대폰 권한·연결 상태에 따라 달라질 수 있어.';
  }),'button');
  body.append(el('p','알림은 선택이야. 꺼 둔 요일이나 활동에는 알림이 오지 않아. 웹푸시가 잠금화면에서 음성으로 자동 읽어주는 기능은 아니야.','muted'),save);
  const history=el('div',null,'sa-history');history.append(el('h3','최근 추가 알림'));
  for(const x of (cfg.history||[]).slice(0,20)){const t=x.kind==='schedule'?'시간표':x.kind==='feedback'?'선생님 코멘트':'업데이트';history.append(el('p',t+' · '+new Date(x.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' · '+(x.accepted?'휴대폰으로 발송 요청':'수신 확인 안 됨'),'muted'))}
  if(!cfg.history?.length)history.append(el('p','아직 추가 알림 발송 기록이 없어.','muted'));body.append(history)
 }
 slot.addEventListener('ildan-alerts-synced',()=>{if(!dirty)void refresh();else status.textContent='시간표가 바뀌었어. 설정 저장 전 다시 확인해 줘.'});
 await refresh()
}
