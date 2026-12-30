// Optional and private-by-default. No student names or real records in source.
// Authenticated API is provided by the existing application; nothing is saved
// to this browser's shared localStorage.
const examplePlan='09:00 일어나기 · 아침 먹기\n10:00 씻기 · 로션 바르기\n11:00 오전 공부 (짧게)\n12:00 점심 먹기\n13:00 오후 공부 (쉬어가면서)\n14:00 자유시간 · 휴식\n16:00 즐거운 운동\n17:00 씻기\n18:00 자유시간\n19:00 저녁 먹기\n20:00 자유시간\n21:00 일기 쓰기\n21:20 남은 공부 (선택)\n22:00 잠자기';
const statuses={done:'계획대로 했어요',moved:'시간을 바꿨어요',changed:'다른 활동을 했어요',partial:'조금 했어요',rest:'오늘은 쉬었어요',unknown:'시간은 기억 안 나요'};
const symbols={done:'✓',moved:'↔',changed:'↺',partial:'◐',rest:'–',unknown:'?'};
const colors={done:'#d9ebde',moved:'#dce9f8',changed:'#ede1f6',partial:'#f9eacb',rest:'#eceeec',unknown:'#e5e8ee'};
const dateKey=(d=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const add=(s,n)=>{const d=new Date(s+'T12:00:00+09:00');d.setUTCDate(d.getUTCDate()+n);return dateKey(d)};
const dow=s=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',weekday:'short'}).format(new Date(s+'T12:00:00+09:00'));
const weekday=s=>String(['일','월','화','수','목','금','토'].indexOf(dow(s)));
const week=s=>{const offset=(['일','월','화','수','목','금','토'].indexOf(dow(s))+6)%7;return Array.from({length:7},(_,i)=>add(s,i-offset))};
const clone=x=>JSON.parse(JSON.stringify(x));
const key=()=>crypto.randomUUID();
function e(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n}
function b(txt,fn,cls='button-ghost'){const n=e('button',txt,cls);n.type='button';n.onclick=fn;return n}
function field(label,node){const l=e('label');l.append(e('span',label),node);return l}
function input(type,value='',max){const n=e('input');n.type=type;n.value=value;if(max)n.maxLength=max;return n}
function labelStatus(r){return r?symbols[r.status]+' '+statuses[r.status]:'아직 기록하지 않았어요'}
function textActual(r){if(!r)return '';return [r.actualTime||((r.status!=='rest'&&r.actualName)?'시간 미기록':''),r.actualName,r.memo].filter(Boolean).join(' · ')}
const reviewOptions={
 focusId:{},reason:{easy:'시작하기 쉬웠어요',distracted:'다른 일에 집중했어요',tired:'피곤했어요',changed:'일정이 달라졌어요',hard:'어렵거나 부담됐어요',other:'다른 이유 / 잘 모르겠어요'},
 strategy:{small:'5분만 먼저 해 보기',prepare:'필요한 물건 먼저 준비하기',break:'쉬었다가 다시 해 보기',reschedule:'편한 시간으로 옮겨 보기',help:'도움 요청하기',same:'지금 방식 유지하기'},
 feeling:{good:'괜찮았어요',fun:'재미있었어요',mixed:'보통이었어요',hard:'힘들었어요',unknown:'잘 모르겠어요'}
};
const hasLog=d=>!!d&&(Object.keys(d.records||{}).length>0||d.extras?.length>0||Object.values(d.review||{}).some(Boolean));
const diaryChoices=d=>[...new Set([...Object.values(d.records).filter(r=>r.status!=='rest'),...d.extras].map(r=>r.actualName).filter(Boolean))].slice(0,6);
function optionSelect(values,value='',placeholder='선택하지 않음'){const n=e('select');const blank=e('option',placeholder);blank.value='';n.append(blank);for(const [k,v] of Object.entries(values)){const o=e('option',v);o.value=k;n.append(o)}n.value=value||'';return n}

function parseRows(text,existing=[]){const lines=text.split('\n').map(x=>x.trim()).filter(Boolean);if(lines.length>24)throw Error('한 시간표에는 24개까지 넣을 수 있어요.');return lines.map(line=>{const m=line.match(/^([01]\d|2[0-3]):([0-5]\d)\s+(.+)$/);if(!m)throw Error('HH:MM 활동 이름 형식으로 한 줄씩 작성해 주세요.');const time=m[1]+':'+m[2],optional=m[3].endsWith(' (선택)'),name=optional?m[3].slice(0,-5).trim():m[3].trim();if(!name||name.length>100)throw Error('활동 이름을 100자 이내로 적어 주세요.');const old=existing.find(x=>x.time===time&&x.name===name&&x.optional===optional);return {id:old?.id??key(),time,name,optional}}).sort((a,b)=>a.time.localeCompare(b.time))}
function rowsText(rows){return rows.map(r=>r.time+' '+r.name+(r.optional?' (선택)':'')).join('\n')}
export async function mountLifePlanner(root,{role,students=[],api,toast,onAvailability,onDiary,onCoding,onQuickDiary,onSharedDiaries,onAlerts,onPlanSaved}){
 if(!root||!['student','therapist'].includes(role))return;const therapist=role==='therapist';
 let studentId='',date=dateKey(),mode='day',enabled=false,rows=[],weekdays={},templateRevision=0,days=new Map(),busy=false,version=0,loadError='',draft=null,reviewOpen=false,full=false,goalOpen=false,goalsOnly=false;
 let timer={minutes:5,left:300,until:0},tick=null;
 const diaryDrafts=new Map(),diaryMessages=new Map();
 root._lpCleanup?.();root._lpCleanup=()=>{clearInterval(tick);tick=null};root.classList.add('life-planner');
 const header=e('div'),controls=e('div',undefined,'lp-controls'),body=e('div'),status=e('p','','lp-status');status.setAttribute('role','status');
 root.replaceChildren(header,controls,status,body);header.append(e('h2','나의 생활계획표'),e('p',therapist?'학생이 직접 공유한 날짜만 확인할 수 있어요.':'원래 계획은 그대로, 실제로 한 활동은 자유롭게 기록해요.'));
 const apiPath=()=>{let w=week(date),q=new URLSearchParams({from:therapist?w[0]:add(w[0],-1),to:w[6]});if(therapist)q.set('studentId',studentId);return 'practice-planner?'+q.toString()};
 function setBusy(x){busy=x;root.setAttribute('aria-busy',String(x));root.querySelectorAll('button,input,select,textarea').forEach(n=>{if(x){if(!n.disabled){n.disabled=true;n.dataset.lpLocked='yes'}}else if(n.dataset.lpLocked==='yes'){n.disabled=false;delete n.dataset.lpLocked}})}
 async function refresh(){if(therapist&&!studentId){enabled=false;draw();return}const v=++version;setBusy(true);status.textContent='생활계획표를 불러오는 중이에요.';try{const data=await api(apiPath());if(v!==version||!root.isConnected)return;enabled=data.enabled;rows=data.rows||[];weekdays=data.weekdays||{};templateRevision=data.templateRevision||0;days=new Map((data.days||[]).map(d=>[d.day,d]));loadError='';if(!therapist)onAvailability?.(enabled);status.textContent='';draw()}catch(err){if(v!==version||!root.isConnected)return;loadError=String(err.message||'연결을 확인해 주세요.');if(!therapist)onAvailability?.(null);status.textContent='불러오지 못했어요. '+loadError;draw()}finally{if(v===version&&root.isConnected)setBusy(false)}}
 function planFor(day){return Object.hasOwn(weekdays,weekday(day))?weekdays[weekday(day)]:rows}
 function current(){return days.get(date)||{day:date,rows:clone(planFor(date)),records:{},extras:[],revision:0,shared:false}}
 function showError(err){status.textContent='저장되지 않았어요. '+err.message;toast?.('생활계획표를 저장하지 못했어요.')}
 async function saveDay(next,target=date,rowId=null){if(busy)return false;setBusy(true);status.textContent='저장 중이에요.';try{const out=await api('practice-planner-day',{method:'POST',body:{day:target,data:{rows:next.rows,records:next.records,extras:next.extras,...(next.review!==undefined?{review:next.review}:{}),...(next.focusIds!==undefined?{focusIds:next.focusIds}:{})},revision:next.revision,shared:next.shared===true}});if(!root.isConnected)return false;next.revision=out.revision;next.shared=out.shared;days.set(target,next);status.textContent='서버에 저장했어요.';
   if(rowId&&date===target&&mode==='day'){
    const old=[...body.querySelectorAll('[data-lp-row]')].find(n=>n.dataset.lpRow===rowId),row=next.rows.find(r=>r.id===rowId);
    if(old&&row){const hadFocus=old.contains(document.activeElement);const fresh=renderPlanRow(row,next);old.replaceWith(fresh);if(hadFocus)fresh.querySelector('button,input,select')?.focus({preventScroll:true});updateDaySummary(next);updateDiaryChoices(next)}
    else draw();
   }else draw();return true}catch(err){showError(err);return false}finally{if(root.isConnected)setBusy(false)}}
 function selectDate(s){if(!s||busy)return;date=s;draft=null;reviewOpen=false;goalOpen=false;goalsOnly=false;void refresh()}
 function draw(){if(!root.isConnected)return;controls.replaceChildren();body.replaceChildren();
   if(therapist){const select=e('select');select.setAttribute('aria-label','담당 학생');const placeholder=e('option','학생을 선택해 주세요');placeholder.value='';select.append(placeholder);for(const s of students){const o=e('option',s.nickname||'학생');o.value=s.id;select.append(o)}select.value=studentId;select.onchange=()=>{studentId=select.value;draft=null;void refresh()};controls.append(field('담당 학생',select))}
   if(loadError){body.append(b('다시 연결',refresh));return}
   if(!studentId&&therapist){body.append(e('p',students.length?'생활계획표를 확인할 학생을 선택해 주세요.':'담당 학생이 없어요.'));return}
   if(!enabled){if(!therapist){body.append(e('p','현재 생활계획표를 사용하지 않아요.'));return}
     const area=e('textarea');area.rows=6;area.placeholder='09:00 기상\n11:00 공부\n21:00 일기 쓰기\n21:20 남은 공부 (선택)';
     body.append(e('p','선택한 학생에게만 기능을 켤 수 있어요. 처음 계획표를 함께 정했다면 한 줄에 시간과 활동을 적어 주세요.'),field('첫 기본계획 (선택)',area),b('방학 시간표 예시 넣기',()=>{area.value=examplePlan;area.focus()}),b('이 학생에게 생활계획표 켜기',async()=>{let initial;try{initial=parseRows(area.value)}catch(err){status.textContent=err.message;return}setBusy(true);try{await api('practice-planner-enable',{method:'POST',body:{studentId,enabled:true,rows:initial}});toast?.('생활계획표를 켰어요.');await refresh()}catch(err){showError(err)}finally{setBusy(false)}},'button'));return}
   const dateInput=input('date',date);dateInput.setAttribute('aria-label','기록 날짜');dateInput.onchange=()=>selectDate(dateInput.value);controls.append(b('‹',()=>selectDate(add(date,mode==='week'?-7:-1))),dateInput,b('›',()=>selectDate(add(date,mode==='week'?7:1))),b('오늘',()=>selectDate(dateKey())),b('오늘 기록',()=>{mode='day';draw()}),b('주간 시간표',()=>{mode='week';draw()}));
   if(!therapist){controls.append(b('기본 계획 수정',()=>{mode='plan';draw()}));if(onAlerts)controls.append(b('🔔 시간별 알림',()=>onAlerts()))}else controls.append(b('기능 끄기',async()=>{if(!confirm('학생의 생활계획표 메뉴를 끌까요? 기존 기록은 삭제하지 않아요.'))return;setBusy(true);try{await api('practice-planner-enable',{method:'POST',body:{studentId,enabled:false}});await refresh()}catch(err){showError(err)}finally{setBusy(false)}}));
   if(mode==='plan'&&!therapist){plan();return}if(mode==='week'){weekly();return}daily()
 }
 function plan(){
   body.append(e('p','매일 기본계획을 유지하면서 원하는 요일만 다르게 정할 수 있어요. 이미 저장한 날짜의 계획과 기록은 바뀌지 않아요.'));
   const opts={'base':'매일 기본','1':'월요일','2':'화요일','3':'수요일','4':'목요일','5':'금요일','6':'토요일','0':'일요일'};
   const choice=e('select');for(const k of ['base','1','2','3','4','5','6','0']){const o=e('option',opts[k]);o.value=k;choice.append(o)}choice.setAttribute('aria-label','계획 적용 요일');
   const weekdayTabs=e('div',undefined,'lp-weekday-tabs');
   const keys=['base','1','2','3','4','5','6','0'];const tabMap=new Map();
   for(const k of keys){const tab=b(k==='base'?'기본':opts[k].slice(0,1),()=>{choice.value=k;choice.onchange()});tab.dataset.day=k;tabMap.set(k,tab);weekdayTabs.append(tab)}
   const area=e('textarea');area.rows=10;area.placeholder='09:00 기상\n11:00 오전 공부\n21:00 일기 쓰기';
   const notice=e('p','','lp-sub');const controls=e('div',undefined,'lp-controls');let loaded='base',loadedText='';
   const editList=e('div',undefined,'lp-template-list'),raw=e('details',undefined,'lp-template-raw');raw.append(e('summary','여러 줄로 직접 입력 (선택)'),field('한 줄에 시간과 활동',area));
   const syncText=()=>{area.value=[...editList.querySelectorAll('.lp-template-row')].map(row=>{const [time,name,optional]=row.querySelectorAll('input');return time.value+' '+name.value.trim()+(optional.checked?' (선택)':'')}).join('\n')};
   function addPlanRow(row={time:'',name:'',optional:false}){const line=e('div',undefined,'lp-template-row'),t=input('time',row.time),n=input('text',row.name,100),opt=input('checkbox');opt.checked=row.optional;t.oninput=n.oninput=opt.onchange=syncText;line.append(field('시간',t),field('활동',n),field('선택',opt),b('삭제',()=>{line.remove();syncText()}));editList.append(line)}
   function renderPlanInputs(text){try{const items=parseRows(text);editList.replaceChildren();for(const row of items)addPlanRow(row);addBtn.disabled=false}catch{raw.open=true;addBtn.disabled=true}}
   area.oninput=()=>renderPlanInputs(area.value);
   const addBtn=b('＋ 계획 추가',()=>{if(editList.children.length>=24){status.textContent='한 시간표에는 24개까지 넣을 수 있어요.';return}addPlanRow({time:'09:00',name:'',optional:false});syncText();editList.lastElementChild.querySelector('input[type=text]').focus()});

   const load=()=>{const k=choice.value,isBase=k==='base',override=Object.hasOwn(weekdays,k);area.value=rowsText(isBase?rows:override?weekdays[k]:rows);notice.textContent=isBase?'모든 요일의 기본값이에요. 별도로 정한 요일은 유지돼요.':override?'이 요일만 별도 계획을 사용해요.':'아직 별도 계획이 없어요. 기본계획에서 시작할 수 있어요.';restore.hidden=isBase||!override;loaded=k;loadedText=area.value;renderPlanInputs(area.value);for(const [id,tab] of tabMap){tab.classList.toggle('lp-selected-day',id===k);tab.setAttribute('aria-pressed',String(id===k));tab.textContent=id==='base'?'기본':opts[id].slice(0,1)+(Object.hasOwn(weekdays,id)?' •':'');tab.title=opts[id]+(id==='base'?'':Object.hasOwn(weekdays,id)?' 별도 계획':' 기본계획 사용')}};
   const persist=async(remove=false)=>{let nextRows=rows,nextWeek=clone(weekdays),k=choice.value;try{if(remove){delete nextWeek[k]}else{const next=parseRows(area.value,k==='base'?rows:(weekdays[k]??rows));if(k==='base')nextRows=next;else nextWeek[k]=next}}catch(err){status.textContent=err.message;return}setBusy(true);try{const result=await api('practice-planner-template',{method:'POST',body:{rows:nextRows,weekdays:nextWeek,revision:templateRevision}});if(!root.isConnected)return;rows=nextRows;weekdays=nextWeek;templateRevision=result.revision;mode='day';status.textContent='계획을 저장했어요.';draw();if(onPlanSaved)void Promise.resolve(onPlanSaved({rows,weekdays})).catch(()=>{})}catch(err){showError(err)}finally{if(root.isConnected)setBusy(false)}};
   const restore=b('이 요일을 기본계획으로 되돌리기',()=>{if(confirm('아직 기록하지 않은 이 요일의 계획을 매일 기본계획으로 되돌릴까요?'))void persist(true)});choice.onchange=()=>{if(area.value!==loadedText&&!confirm('저장하지 않은 변경을 버리고 다른 요일을 볼까요?')){choice.value=loaded;return}load()};
   const copyDay=e('select');for(const k of keys){const o=e('option',opts[k]);o.value=k;copyDay.append(o)}const copyTools=e('details',undefined,'lp-copy-day');copyTools.append(e('summary','다른 요일 시간표 복사'),field('복사할 요일',copyDay),b('이 요일에 가져오기',()=>{if(area.value!==loadedText&&!confirm('현재 미저장 수정을 바꿀까요?'))return;area.value=rowsText(copyDay.value==='base'?rows:(weekdays[copyDay.value]??rows));renderPlanInputs(area.value);status.textContent='복사했어요. 필요한 부분을 수정하고 저장해 주세요.'}));
   controls.append(b('기본 계획 저장',()=>persist(),'button'),restore);body.append(weekdayTabs,field('계획 적용 요일',choice),notice,copyTools,editList,addBtn,raw,controls);load()
 }
 function daily(){body.append(e('h3',date+' ('+dow(date)+')'));const d=current();
   if(therapist&&!days.has(date)){body.append(e('p','이 날짜에 공유된 생활기록이 없어요.'));sharedDiaries();return}
   const summary=e('section',undefined,'lp-day-summary');summary.dataset.lpSummary='';summary.setAttribute('aria-live','polite');body.append(summary);updateDaySummary(d);
   if(!therapist&&date===dateKey())projectCard(d);
   if(therapist&&d.focusIds?.length){const focus=e('p','학생이 고른 핵심 목표: '+d.rows.filter(r=>d.focusIds.includes(r.id)).map(r=>r.name).join(' · '),'lp-rule');body.append(focus)}
   if(!d.rows.length&&!therapist)body.append(e('p','기본 계획 수정에서 나만의 시간표를 만들어 보세요.'));
   if(!therapist){
     const top=e('div',undefined,'lp-controls lp-mode-controls');const toggle=b(full?'간편 모드':'자세히 보기',()=>{full=!full;draw()});toggle.setAttribute('aria-pressed',String(full));top.append(e('strong',full?'자세히 기록':'간편 기록'),toggle);
     if(d.focusIds?.length)top.append(b(goalsOnly?'전체 시간표 보기':'핵심 목표만 보기',()=>{goalsOnly=!goalsOnly;draw()}));
     if(date===dateKey())top.append(b('한 줄 일기 쓰기',()=>{const card=body.querySelector('.lp-quick-diary');if(card){card.scrollIntoView({block:'start',behavior:'smooth'});card.querySelector('textarea')?.focus({preventScroll:true})}else openDiary(current())}));
     body.append(top,e('p',full?'모든 기록 방법을 펼쳐 보여요.':'계획대로 했다면 체크해요. 다시 누르면 바로 취소돼요. 달랐다면 다른 활동을 골라요.','lp-sub'));
   }
   if(d.rows.length){
    const head=e('div',undefined,'lp-day-head');head.append(e('strong','원래 계획'),e('strong','실제로 한 활동'));body.append(head);
   }
   const visibleRows=!therapist&&goalsOnly&&d.focusIds?.length?d.rows.filter(r=>d.focusIds.includes(r.id)):d.rows;
   if(visibleRows.length!==d.rows.length)body.append(e('p','핵심 목표 '+visibleRows.length+'개만 표시 중 · 나머지 활동은 전체 시간표에서 볼 수 있어요.','lp-sub'));
   visibleRows.forEach(row=>body.append(renderPlanRow(row,d)));
   body.append(e('h3','계획에 없던 활동'));if(!d.extras.length)body.append(e('p','추가 활동이 없어요.','lp-sub'));d.extras.slice().sort((a,b)=>a.actualTime.localeCompare(b.actualTime)).forEach(r=>{const row=e('article',undefined,'lp-row');row.append(e('strong',r.actualTime||'시간 미기록'));const inner=e('div');inner.append(e('h4',r.actualName),e('p',r.memo,'lp-sub'));if(!therapist)inner.append(b('수정',()=>editor(null,r)));row.append(inner);body.append(row)});if(!therapist)body.append(b('＋ 활동 추가',()=>editor(null,null),'button'));
   if(!therapist&&date===dateKey()&&onQuickDiary)quickDiary(d);
   reflection(d);
   if(therapist)sharedDiaries();
   if(!therapist){const share=input('checkbox');share.checked=d.shared;const control=field('이 날짜 기록을 담당 치료사에게 공유',share);share.onchange=async()=>{let next=clone(current());next.shared=share.checked;if(!(await saveDay(next)))share.checked=current().shared};const box=e('section',undefined,'lp-sharing');box.append(control,e('p','기본값은 비공개예요. 공유를 끄면 담당 치료사는 이 날짜를 더 이상 볼 수 없어요.','lp-sub'));body.append(box)}
 }
 function renderPlanRow(row,d){
    const r=d.records[row.id],card=e('article',undefined,'lp-row lp-plan-row');
    card.dataset.lpRow=row.id;const planned=e('div',undefined,'lp-plan-side'),actual=e('div',undefined,'lp-actual-side');
    planned.append(e('strong',row.time,'lp-plan-time'),e('h4',row.name+(row.optional?' (선택)':'')));
    if(d.focusIds?.includes(row.id)){card.classList.add('lp-goal-row');planned.append(e('span','핵심 목표','lp-goal-tag'))}
    if(!therapist&&onDiary&&date===dateKey()&&/일기|일단\s*써봄/.test(row.name))planned.append(b('일기 쓰러 가기',()=>{const card=body.querySelector('.lp-quick-diary');if(card){card.scrollIntoView({block:'start',behavior:'smooth'});card.querySelector('textarea')?.focus({preventScroll:true})}else openDiary(current())}));
    if(!therapist){
     const check=input('checkbox');check.checked=r?.status==='done';
     check.setAttribute('aria-label',row.name+' 계획대로 했어요');
     const checkLabel=e('label',undefined,'lp-done-check');checkLabel.append(check,e('span','계획대로 했어요'));
     check.onchange=async()=>{
      const next=clone(current());
      if(check.checked)next.records[row.id]={status:'done',actualTime:row.time,actualName:row.name,memo:''};
      else if(next.records[row.id]?.status==='done')delete next.records[row.id];
      if(!(await saveDay(next,date,row.id)))check.checked=current().records[row.id]?.status==='done';
     };
     actual.append(checkLabel);
    }
    if(!therapist&&!full&&r){
     card.classList.add('lp-compact-row');
     if(r.status!=='done'){const line=e('span',labelStatus(r),'lp-chip');line.style.background=colors[r.status];actual.append(line)}
     if(textActual(r))actual.append(e('p','실제: '+textActual(r),'lp-sub lp-actual-text'));
     const actions=e('div',undefined,'lp-controls lp-compact-actions');
     actions.append(b('기록 수정',()=>editor(row,r)));
     if(r.status!=='done')actions.append(b('기록 취소',()=>{const next=clone(current());delete next.records[row.id];void saveDay(next,date,row.id)}));
     actual.append(actions);card.append(planned,actual);return card;
    }

    if(r){
     const st=e('span',labelStatus(r),'lp-chip');st.style.background=colors[r.status];if(r.status!=='done'||therapist)actual.append(st);
     if(textActual(r))actual.append(e('p','실제: '+textActual(r),'lp-sub lp-actual-text'));
    }else if(therapist)actual.append(e('p','미기록','lp-sub'));
    if(!therapist){
     const tools=e('div',undefined,'lp-actual-tools');
     const choice=e('select');choice.setAttribute('aria-label',row.name+' 실제 활동 선택');
     const option=(value,label)=>{const o=e('option',label);o.value=value;return o};
     choice.append(option('','다른 활동 선택'),option('move','시간만 바꿨어요'),option('partial','조금 했어요'),option('unknown','시간은 기억 안 나요'),option('rest','오늘은 쉬었어요'),option('custom','직접 쓰기'));
     const seen=new Set([row.name]);
     const group=(label,items)=>{const g=e('optgroup');g.label=label;for(const name of items){if(!name||seen.has(name))continue;seen.add(name);g.append(option('activity:'+name,name))}if(g.children.length)choice.append(g)};
     group('다른 계획 활동',d.rows.map(x=>x.name));
     group('자주 하는 활동',['숙제','독서','산책','운동','닌텐도 운동 게임','코딩','게임','휴식','친구와 놀기','가족과 시간 보내기','외출','집안일','간식 먹기']);
     choice.onchange=()=>{
      if(busy)return;
      const selected=choice.value;choice.value='';
      if(!selected)return;
      if(selected==='rest'){
       const next=clone(current());next.records[row.id]={status:'rest',actualTime:'',actualName:'',memo:''};void saveDay(next,date,row.id);return;
      }
      if(selected==='move')editor(row,r,{status:'moved',actualName:row.name,actualTime:r?.actualTime||row.time});
      else if(selected==='unknown')editor(row,r,{status:'unknown',actualName:r?.actualName||row.name,actualTime:''});
      else if(selected==='partial')editor(row,r,{status:'partial',actualName:r?.actualName||row.name,actualTime:r?.actualTime||row.time});
      else if(selected==='custom')editor(row,r,{status:'changed',actualName:'',actualTime:r?.actualTime||row.time});
      else if(selected.startsWith('activity:'))editor(row,r,{status:'changed',actualName:selected.slice(9),actualTime:r?.actualTime||row.time});
     };
     tools.append(choice);if(!full&&!r){const rest=b('오늘은 쉬었어요',()=>{const next=clone(current());next.records[row.id]={status:'rest',actualTime:'',actualName:'',memo:''};void saveDay(next,date,row.id)});rest.setAttribute('aria-label',row.name+' 오늘은 쉬었어요');tools.append(rest)}if(full)tools.append(b('직접 쓰기',()=>editor(row,r,{status:'changed',actualName:'',actualTime:r?.actualTime||row.time})));
     if(r)tools.append(b('기록 수정',()=>editor(row,r)));
     actual.append(tools);
    }
    card.append(planned,actual);return card;
 }
 function updateDaySummary(d){
   const section=body.querySelector('[data-lp-summary]');if(!section)return;
   const count=d.rows.filter(r=>Object.hasOwn(d.records,r.id)).length;
   const unrecorded=d.rows.length-count;
   section.replaceChildren(e('strong','기록 '+count+' / '+d.rows.length+'개'),e('span','미기록 '+unrecorded+'개 · 추가 활동 '+d.extras.length+'개'));
   const share=e('span',therapist?'학생이 공유한 날짜':d.shared?'치료사에게 공유 중':'나만 보는 시간표','lp-share-state');section.append(share);
   const track=e('div',undefined,'lp-record-track'),bar=e('div');bar.style.width=(d.rows.length?count/d.rows.length*100:0)+'%';track.append(bar);section.append(track);
 }
 function diaryState(){if(!diaryDrafts.has(date))diaryDrafts.set(date,{note:'',shared:false});return diaryDrafts.get(date)}
 function updateDiaryChoices(d){
   const list=body.querySelector('[data-lp-quick-choices]');if(!list)return;list.replaceChildren();
   const choices=diaryChoices(d),area=body.querySelector('[data-lp-quick-note]'),state=diaryState();
   for(const name of choices){const button=b(name,()=>{const line='한 일: '+name;if(state.note.split('\n').includes(line))return;const next=[state.note,line].filter(Boolean).join('\n');if(next.length>area.maxLength){toast?.('한 줄 일기의 글자 수를 확인해 주세요.');return}state.note=next;area.value=next;area.focus();button.disabled=true});button.disabled=state.note.split('\n').includes('한 일: '+name);list.append(button)}
   if(!choices.length)list.append(e('p','실제 활동을 기록하면 여기에서 골라 가져올 수 있어요.','lp-sub'));
 }
 function quickDiary(d){
   const state=diaryState(),box=e('section',undefined,'lp-quick-diary');
   box.append(e('h3','오늘 한 줄 일기'),e('p','하고 싶은 말이 있을 때만 남겨요. 기록한 활동을 골라 가져와도 돼요.','lp-sub'));
   const list=e('div',undefined,'lp-diary-chips');list.dataset.lpQuickChoices='';box.append(list);
   const area=e('textarea');area.rows=3;area.maxLength=4000;area.placeholder='오늘 기억에 남는 일은?';area.value=state.note;area.dataset.lpQuickNote='';area.oninput=()=>{state.note=area.value;updateDiaryChoices(current())};
   const share=input('checkbox');share.checked=state.shared;share.onchange=()=>{state.shared=share.checked};
   const msg=e('p',diaryMessages.get(date)||'','lp-diary-status');msg.setAttribute('role','status');
   const actions=e('div',undefined,'lp-controls');
   const save=b('한 줄 일기 저장',async()=>{
     if(busy)return;const note=state.note.trim();if(!note){msg.textContent='한 줄이나 활동 하나를 먼저 남겨 주세요.';area.focus();return}
     const target=date;setBusy(true);msg.textContent='저장 중이에요.';
     try{await onQuickDiary({day:target,note,share:state.shared});diaryDrafts.delete(target);diaryMessages.set(target,state.shared?'일기를 저장하고 담당 치료사에게 공유했어요.':'일기를 저장했어요. 나만 볼 수 있어요.');if(root.isConnected&&date===target)draw()}
     catch(err){msg.textContent='저장이 확인되지 않았어요. 입력은 그대로 두었어요. 내 기록을 확인한 뒤 다시 시도해 주세요.';toast?.(err.message||'저장 오류')}
     finally{if(root.isConnected)setBusy(false)}
   },'button');
   actions.append(save);if(onDiary)actions.append(b('사진·그림·자세한 기록',()=>openDiary(current())));
   const shareLabel=field('이 일기를 담당 치료사에게 공유',share);shareLabel.className='lp-diary-share';
   box.append(field('오늘의 이야기',area),shareLabel,e('p','일기와 시간표의 공유는 각각 선택해요. 연습용 가상 기록만 저장할 수 있어요.','lp-sub'),actions,msg);body.append(box);updateDiaryChoices(d);
 }
 function sharedDiaries(){
   if(!onSharedDiaries)return;const targetStudent=studentId,targetDay=date,box=e('section',undefined,'lp-shared-diaries');box.append(e('h3','이 날짜에 공유된 학생 일기'));const results=e('div');box.append(results);body.append(box);
   const load=async()=>{results.replaceChildren(e('p','공유된 일기를 확인하는 중이에요.','lp-sub'));try{
    const list=await onSharedDiaries(targetStudent,targetDay);
    if(!box.isConnected||targetStudent!==studentId||targetDay!==date)return;results.replaceChildren();
    if(!list.length)results.append(e('p','공유된 학생 일기가 없어요.','lp-sub'));
    for(const record of list){const item=e('article',undefined,'lp-shared-note');if(record.time)item.append(e('strong',record.time));item.append(e('p',record.note));results.append(item)}
   }catch{if(box.isConnected)results.replaceChildren(e('p','일기를 불러오지 못했어요.','lp-sub'),b('다시 확인',load))}};
   void load()
 }
 function editor(row,r,preset={}){if(busy||root.querySelector('.lp-dialog[open]'))return;root.querySelectorAll('.lp-dialog:not([open])').forEach(n=>n.remove());const dlg=e('dialog',undefined,'lp-dialog'),form=e('form',undefined,'form');const closeDialog=()=>{if(dlg.open)dlg.close();dlg.remove()};form.append(e('h3',row?'오늘 어떻게 했나요?':'새로운 활동 추가'));if(row)form.append(e('p','원래 계획: '+row.time+' '+row.name));
   const select=e('select');if(row){for(const [value,label] of Object.entries(statuses)){let o=e('option',label);o.value=value;select.append(o)}select.value=preset.status||r?.status||'changed';form.append(field('기록 방식',select))}
   const t=input('time',preset.actualTime??r?.actualTime??row?.time??''),n=input('text',preset.actualName??r?.actualName??'',100),memo=input('text',r?.memo||'',160);const ft=field('실제 시간',t),fn=field('실제 활동',n);
   const update=()=>{let s=row?select.value:'extra';ft.hidden=['done','rest','unknown'].includes(s);fn.hidden=['done','rest'].includes(s);t.required=s==='moved';n.required=['changed','extra','unknown'].includes(s);if(s==='unknown')t.value=''};select.onchange=update;form.append(ft,fn,field('메모 (선택)',memo));update();
   const footer=e('div',undefined,'lp-controls');footer.append(b('닫기',closeDialog));if(r)footer.append(b('이 기록 지우기',()=>{if(!confirm('이 기록만 지울까요?'))return;let nx=clone(current());if(row)delete nx.records[row.id];else nx.extras=nx.extras.filter(x=>x.id!==r.id);void saveDay(nx,date,row?.id??null).then(ok=>{if(ok)closeDialog();else feedback.textContent='삭제하지 못했어요. 다시 시도해 주세요.'})}));const save=e('button','저장','button');save.type='submit';footer.append(save);form.append(footer);
   const feedback=e('p','','lp-status');feedback.setAttribute('role','alert');form.append(feedback);form.onsubmit=async ev=>{ev.preventDefault();if(busy)return;let nx=clone(current());if(row){let s=select.value;const actualName=n.value.trim()||row.name;
    if(['moved','changed'].includes(s))s=!t.value?'unknown':actualName!==row.name?'changed':t.value!==row.time?'moved':'done';
    nx.records[row.id]={status:s,actualTime:s==='done'?row.time:['rest','unknown'].includes(s)?'':t.value,actualName:s==='done'?row.name:s==='rest'?'':actualName,memo:memo.value.trim()}}else{if(!r&&nx.extras.length>=12){feedback.textContent='하루 추가 활동은 12개까지 기록해요.';return}const rec={id:r?.id||key(),actualTime:t.value,actualName:n.value.trim(),memo:memo.value.trim()};if(r)nx.extras=nx.extras.map(x=>x.id===r.id?rec:x);else nx.extras.push(rec)}feedback.textContent='저장 중이에요.';if(await saveDay(nx,date,row?.id??null))closeDialog();else feedback.textContent='저장하지 못했어요. 입력은 그대로 있으니 잠시 후 다시 시도해 주세요.'};
   dlg.append(form);root.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal()
 }
 function showTimer(){if(timer.until){timer.left=Math.max(0,Math.ceil((timer.until-Date.now())/1000));if(!timer.left){timer.until=0;clearInterval(tick);tick=null}}
   const display=root.querySelector('[data-lp-timer]');if(display){display.textContent=String(Math.floor(timer.left/60)).padStart(2,'0')+':'+String(timer.left%60).padStart(2,'0');const toggle=root.querySelector('[data-lp-toggle]');if(toggle)toggle.textContent=timer.until?'잠시 멈추기':timer.left?'시작':'다시 시작';const msg=root.querySelector('[data-lp-timer-msg]');if(msg)msg.textContent=timer.left?'끝나도 자동으로 체크하지 않아요.':'시간이 다 됐어요. 계속할지 쉴지 내가 정해요.'}}
 function projectCard(d){
   const card=e('section',undefined,'lp-project');card.append(e('div','MY DAY  /  생활 프로젝트','lp-code-label'),e('h3','오늘의 프로젝트'));
   const yesterday=days.get(add(date,-1)),past=yesterday?.review,previous=reviewOptions.strategy[past?.strategy];
   if(previous){const prior=yesterday.rows.find(r=>r.id===past.focusId);const suggestion=e('div',undefined,'lp-rule');suggestion.append(e('strong','어제 내가 선택한 전략'),e('p',(prior?prior.name+' 할 때 → ':'')+previous));card.append(suggestion)}
   const goals=e('details',undefined,'lp-goals');goals.open=goalOpen;goals.ontoggle=()=>{goalOpen=goals.open};const selected=new Set(d.focusIds||[]),selectedNames=d.rows.filter(r=>selected.has(r.id)).map(r=>r.name);
   goals.append(e('summary',selectedNames.length?'PLAN · 핵심 목표 수정 ('+selectedNames.length+'개)':'PLAN · 오늘 핵심 목표 고르기 (선택)'));
   if(selectedNames.length)card.append(e('p','오늘 핵심: '+selectedNames.join(' · '),'lp-goal-line'));
   goals.append(e('p','가장 신경 써 보고 싶은 활동만 최대 3개 골라요. 선택하지 않아도 괜찮아요.','lp-sub'));
   const opts=e('div',undefined,'lp-goal-options'),count=e('p','선택 '+selected.size+' / 최대 3개','lp-sub');count.setAttribute('role','status');
   for(const row of d.rows){const check=input('checkbox');check.checked=selected.has(row.id);check.setAttribute('aria-label','핵심 목표 '+row.name+' '+row.time);check.onchange=()=>{if(check.checked&&selected.size>=3){check.checked=false;count.textContent='최대 3개까지 골라요. 다른 목표를 먼저 해제해 주세요.';return}if(check.checked)selected.add(row.id);else selected.delete(row.id);count.textContent='선택 '+selected.size+' / 최대 3개'};opts.append(field(row.time+' '+row.name,check))}
   goals.append(opts,count,b('핵심 목표 저장',async()=>{const next=clone(current());next.focusIds=[...selected];goalOpen=false;if(await saveDay(next))goalOpen=false;else goalOpen=true},'button'));card.append(goals);
   const now=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()),ordered=d.rows.slice().sort((a,b)=>a.time.localeCompare(b.time)),next=ordered.find(x=>x.time>now),active=ordered.filter(x=>x.time<=now).at(-1);
   if(active)card.append(e('p','최근 예정된 활동: '+active.time+' '+active.name,'lp-project-now'));
   if(next)card.append(e('p','다음 계획: '+next.time+' '+next.name,'lp-sub'));
   if(!active&&!next)card.append(e('p','시간표에 계획을 넣으면 여기에 보여요.','lp-sub'));
   const details=e('details',undefined,'lp-focus');details.open=!!timer.until;details.append(e('summary','작게 시작하기 · 타이머 (선택)'));
   const tools=e('div',undefined,'lp-controls');const mins=optionSelect({'5':'5분','10':'10분','20':'20분'},String(timer.minutes));mins.firstChild.remove();mins.setAttribute('aria-label','집중 시간');mins.onchange=()=>{clearInterval(tick);tick=null;timer={minutes:Number(mins.value),left:Number(mins.value)*60,until:0};showTimer()};
   const display=e('strong','','lp-clock');display.dataset.lpTimer='';display.setAttribute('aria-label','남은 시간');
   const toggle=b('시작',()=>{if(timer.until){showTimer();timer.until=0;clearInterval(tick);tick=null}else{if(!timer.left)timer.left=timer.minutes*60;timer.until=Date.now()+timer.left*1000;clearInterval(tick);tick=setInterval(()=>{if(!root.isConnected){clearInterval(tick);tick=null;return}showTimer()},250)}showTimer()});toggle.dataset.lpToggle='';
   const reset=b('초기화',()=>{timer.until=0;clearInterval(tick);tick=null;timer.left=timer.minutes*60;showTimer()});
   tools.append(mins,display,toggle,reset);const msg=e('p','','lp-sub');msg.dataset.lpTimerMsg='';details.append(tools,msg);card.append(details);
   if(onCoding)card.append(b('코딩 실험실 열기',()=>onCoding()));
   body.append(card);showTimer()
 }
 function openDiary(d){
   if(!onDiary||date!==dateKey())return;
   const rev=d.review||{},suggestions=[];
   if(rev.focusId){const plan=d.rows.find(r=>r.id===rev.focusId);if(plan)suggestions.push('돌아본 활동: '+plan.name)}
   if(reviewOptions.reason[rev.reason])suggestions.push('그때 상황: '+reviewOptions.reason[rev.reason]);
   if(reviewOptions.feeling[rev.feeling])suggestions.push('느낌: '+reviewOptions.feeling[rev.feeling]);
   if(reviewOptions.strategy[rev.strategy])suggestions.push('다음 시도: '+reviewOptions.strategy[rev.strategy]);
   onDiary(diaryChoices(d),suggestions)
 }
 function reflection(d){
   const rev=d.review||{};
   if(therapist){if(!Object.values(rev).some(Boolean))return;const box=e('section',undefined,'lp-review');box.append(e('h3','학생의 돌아보기'));const plan=d.rows.find(x=>x.id===rev.focusId);if(plan)box.append(e('p','돌아본 활동: '+plan.name));for(const [k,label] of Object.entries({reason:'상황',feeling:'느낌',strategy:'다음 시도'}))if(reviewOptions[k][rev[k]])box.append(e('p',label+': '+reviewOptions[k][rev[k]]));body.append(box);return}
   if(!draft)draft=clone(rev);
   const box=e('details',undefined,'lp-review');box.open=reviewOpen;box.ontoggle=()=>{reviewOpen=box.open};box.append(e('summary','REVIEW · 하루 돌아보기 (선택)'),e('p','하나만 골라도 돼요. 계획이 달라지면 다음 버전을 만들어 보면 돼요.','lp-sub'));
   const choices={focusId:Object.fromEntries(d.rows.map(r=>[r.id,r.time+' '+r.name])),...{reason:reviewOptions.reason,feeling:reviewOptions.feeling,strategy:reviewOptions.strategy}};
   const labels={focusId:'어떤 활동을 돌아볼까?',reason:'그때 어떤 상황이었어?',feeling:'어떤 느낌이었어?',strategy:'다음에는 어떻게 해 볼까?'};
   const preview=e('p','','lp-rule');const previewRule=()=>{const activity=choices.focusId[draft.focusId],strategy=choices.strategy[draft.strategy];preview.hidden=!strategy;preview.textContent=strategy?'IF '+(activity?activity+' 할 때':'다시 시작할 때')+' → THEN '+strategy:''};
   for(const k of Object.keys(labels)){const sel=optionSelect(choices[k],draft[k]);sel.onchange=()=>{draft[k]=sel.value;previewRule()};box.append(field(labels[k],sel))}
   box.append(preview);previewRule();
   const save=async(toDiary=false)=>{const next=clone(current());const values=Object.fromEntries(Object.keys(labels).map(k=>[k,draft[k]||'']));const had=Object.values(next.review||{}).some(Boolean),has=Object.values(values).some(Boolean);
   if(!had&&!has&&toDiary){openDiary(next);return}next.review=values;reviewOpen=true;if(await saveDay(next)){draft=clone(next.review);reviewOpen=true;if(toDiary)openDiary(next)}};
   const action=e('div',undefined,'lp-controls');action.append(b('돌아보기 저장',()=>save(),'button'));if(onDiary&&date===dateKey())action.append(b('저장하고 일기 이어 쓰기',()=>save(true)));box.append(action);
   body.append(box);
 }
 function weeklySummary(){
   const available=week(date).map(x=>days.get(x)).filter(hasLog),counts=Object.fromEntries(Object.keys(statuses).map(x=>[x,0]));let extras=0,reviewed=0;
   for(const d of available){for(const r of Object.values(d.records))if(r.status in counts)counts[r.status]++;extras+=d.extras.length;if(Object.values(d.review||{}).some(Boolean))reviewed++}
   const box=e('section',undefined,'lp-project');box.append(e('h3',therapist?'공유된 기록 요약':'나만의 프로젝트 로그'),e('p',(therapist?'공유된 기록':'나의 기록')+' '+available.length+'일 · 돌아보기 '+reviewed+'일','lp-sub'));
   if(!available.length){box.append(e('p','기록이 있는 날부터 여기에 표시돼요. 쉬거나 기록하지 않은 날도 괜찮아요.','lp-sub'));body.append(box);return}
   const logs=e('div',undefined,'lp-log-list');for(const d of available){const btn=b(dow(d.day)+' '+d.day.slice(5).replace('-','/')+'  LOG',()=>{mode='day';selectDate(d.day)});logs.append(btn)}box.append(logs);
   const grid=e('div',undefined,'lp-log-counts');for(const [key,label] of Object.entries({done:'계획대로',moved:'시간 변경',changed:'활동 변경',partial:'조금 함',rest:'쉬기',unknown:'시간 미기록'})){const item=e('div');item.append(e('strong',String(counts[key])+'건'),e('span',label));grid.append(item)}const other=e('div');other.append(e('strong',extras+'건'),e('span','추가 활동'));grid.append(other);box.append(grid,e('p','기록한 내용만 집계해요. 점수나 달성률은 아니에요.','lp-sub'));
   const last=available.filter(d=>reviewOptions.strategy[d.review?.strategy]).at(-1);if(last)box.append(e('p','최근 선택한 다음 시도: '+reviewOptions.strategy[last.review.strategy],'lp-rule'));
   body.append(box)
 }
 function weekly(){weeklySummary();const dates=week(date),scroll=e('div',undefined,'lp-week-scroll'),table=e('table'),head=e('tr');head.append(e('th','계획 시간 · 활동'));dates.forEach(x=>head.append(e('th',dow(x)+' '+x.slice(8))));table.append(head);const all=new Map(),rk=r=>JSON.stringify([r.id,r.name,r.time,r.optional]);dates.forEach(x=>{(days.get(x)?.rows||(therapist?[]:planFor(x))).forEach(row=>all.set(rk(row),row))});
   for(const row of [...all.values()].sort((a,b)=>a.time.localeCompare(b.time))){const tr=e('tr');tr.append(e('th',row.time+' '+row.name+(row.optional?' (선택)':'')));for(const x of dates){const d=days.get(x),plan=(d?.rows||(therapist?[]:planFor(x))).find(a=>rk(a)===rk(row)),r=plan?d?.records[row.id]:null;const cell=e('td');if(r)cell.style.background=colors[r.status];const tap=b(r?symbols[r.status]:plan?'·':'—',()=>{mode='day';selectDate(x)});tap.title=r?textActual(r):'기록 확인';tap.setAttribute('aria-label',x+' '+row.name+' '+labelStatus(r));cell.append(tap);tr.append(cell)}table.append(tr)}scroll.append(table);body.append(scroll,e('p','✓ 계획대로 · ↔ 시간 변경 · ↺ 활동 변경 · ◐ 조금 함 · – 쉬었어요 · ? 시간 미기록 · · 미기록','lp-sub'));dates.forEach(x=>{const count=days.get(x)?.extras.length||0;if(count)body.append(b(dow(x)+' 추가 활동 '+count+'개',()=>{mode='day';selectDate(x)}))});if(therapist&&!all.size)body.append(e('p','이번 주에 학생이 공유한 기록이 없어요.'))}
 await refresh();
}

