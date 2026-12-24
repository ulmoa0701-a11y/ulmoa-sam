// Optional and private-by-default. No student names or real records in source.
// Authenticated API is provided by the existing application; nothing is saved
// to this browser's shared localStorage.
const examplePlan='09:00 일어나기 · 아침 먹기\n10:00 씻기 · 로션 바르기\n11:00 오전 공부 (짧게)\n12:00 점심 먹기\n13:00 오후 공부 (쉬어가면서)\n14:00 자유시간 · 휴식\n16:00 즐거운 운동\n17:00 씻기\n18:00 자유시간\n19:00 저녁 먹기\n20:00 자유시간\n21:00 일기 쓰기\n21:20 남은 공부 (선택)\n22:00 잠자기';
const statuses={done:'계획대로 했어요',moved:'시간을 바꿨어요',changed:'다른 활동을 했어요',partial:'조금 했어요',rest:'오늘은 쉬었어요'};
const symbols={done:'✓',moved:'↔',changed:'↺',partial:'◐',rest:'–'};
const colors={done:'#d9ebde',moved:'#dce9f8',changed:'#ede1f6',partial:'#f9eacb',rest:'#eceeec'};
const dateKey=(d=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const add=(s,n)=>{const d=new Date(s+'T12:00:00+09:00');d.setUTCDate(d.getUTCDate()+n);return dateKey(d)};
const dow=s=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',weekday:'short'}).format(new Date(s+'T12:00:00+09:00'));
const week=s=>{const offset=(['일','월','화','수','목','금','토'].indexOf(dow(s))+6)%7;return Array.from({length:7},(_,i)=>add(s,i-offset))};
const clone=x=>JSON.parse(JSON.stringify(x));
const key=()=>crypto.randomUUID();
function e(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n}
function b(txt,fn,cls='button-ghost'){const n=e('button',txt,cls);n.type='button';n.onclick=fn;return n}
function field(label,node){const l=e('label');l.append(e('span',label),node);return l}
function input(type,value='',max){const n=e('input');n.type=type;n.value=value;if(max)n.maxLength=max;return n}
function labelStatus(r){return r?symbols[r.status]+' '+statuses[r.status]:'아직 기록하지 않았어요'}
function textActual(r){if(!r)return '';return [r.actualTime,r.actualName,r.memo].filter(Boolean).join(' · ')}
function parseRows(text,existing=[]){const lines=text.split('\n').map(x=>x.trim()).filter(Boolean);if(lines.length>24)throw Error('한 시간표에는 24개까지 넣을 수 있어요.');return lines.map(line=>{const m=line.match(/^([01]\d|2[0-3]):([0-5]\d)\s+(.+)$/);if(!m)throw Error('HH:MM 활동 이름 형식으로 한 줄씩 작성해 주세요.');const time=m[1]+':'+m[2],optional=m[3].endsWith(' (선택)'),name=optional?m[3].slice(0,-5).trim():m[3].trim();if(!name||name.length>100)throw Error('활동 이름을 100자 이내로 적어 주세요.');const old=existing.find(x=>x.time===time&&x.name===name&&x.optional===optional);return {id:old?.id??key(),time,name,optional}}).sort((a,b)=>a.time.localeCompare(b.time))}
function rowsText(rows){return rows.map(r=>r.time+' '+r.name+(r.optional?' (선택)':'')).join('\n')}
export async function mountLifePlanner(root,{role,students=[],api,toast,onAvailability,onDiary}){
 if(!root||!['student','therapist'].includes(role))return;const therapist=role==='therapist';
 let studentId='',date=dateKey(),mode='day',enabled=false,rows=[],templateRevision=0,days=new Map(),busy=false,version=0,loadError='',draft=null;
 root.classList.add('life-planner');
 const header=e('div'),controls=e('div',undefined,'lp-controls'),body=e('div'),status=e('p','','lp-status');status.setAttribute('role','status');
 root.replaceChildren(header,controls,status,body);header.append(e('h2','나의 생활계획표'),e('p',therapist?'학생이 직접 공유한 날짜만 확인할 수 있어요.':'원래 계획은 그대로, 실제로 한 활동은 자유롭게 기록해요.'));
 const apiPath=()=>{let w=week(date),q=new URLSearchParams({from:w[0],to:w[6]});if(therapist)q.set('studentId',studentId);return 'practice-planner?'+q.toString()};
 function setBusy(x){busy=x;root.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=x)}
 async function refresh(){if(therapist&&!studentId){enabled=false;draw();return}const v=++version;setBusy(true);status.textContent='생활계획표를 불러오는 중이에요.';try{const data=await api(apiPath());if(v!==version||!root.isConnected)return;enabled=data.enabled;rows=data.rows||[];templateRevision=data.templateRevision||0;days=new Map((data.days||[]).map(d=>[d.day,d]));loadError='';if(!therapist)onAvailability?.(enabled);status.textContent='';draw()}catch(err){if(v!==version||!root.isConnected)return;loadError=String(err.message||'연결을 확인해 주세요.');status.textContent='불러오지 못했어요. '+loadError;draw()}finally{if(v===version&&root.isConnected)setBusy(false)}}
 function current(){return days.get(date)||{day:date,rows:clone(rows),records:{},extras:[],revision:0,shared:false}}
 function showError(err){status.textContent='저장되지 않았어요. '+err.message;toast?.('생활계획표를 저장하지 못했어요.')}
 async function saveDay(next,target=date){if(busy)return false;setBusy(true);try{const out=await api('practice-planner-day',{method:'POST',body:{day:target,data:{rows:next.rows,records:next.records,extras:next.extras},revision:next.revision,shared:next.shared===true}});if(!root.isConnected)return false;next.revision=out.revision;next.shared=out.shared;days.set(target,next);status.textContent='서버에 저장했어요.';draw();return true}catch(err){showError(err);return false}finally{if(root.isConnected)setBusy(false)}}
 function selectDate(s){if(!s||busy)return;date=s;draft=null;void refresh()}
 function draw(){if(!root.isConnected)return;controls.replaceChildren();body.replaceChildren();
   if(therapist){const select=e('select');select.setAttribute('aria-label','담당 학생');const placeholder=e('option','학생을 선택해 주세요');placeholder.value='';select.append(placeholder);for(const s of students){const o=e('option',s.nickname||'학생');o.value=s.id;select.append(o)}select.value=studentId;select.onchange=()=>{studentId=select.value;draft=null;void refresh()};controls.append(field('담당 학생',select))}
   if(loadError){body.append(b('다시 연결',refresh));return}
   if(!studentId&&therapist){body.append(e('p',students.length?'생활계획표를 확인할 학생을 선택해 주세요.':'담당 학생이 없어요.'));return}
   if(!enabled){if(!therapist){body.append(e('p','현재 생활계획표를 사용하지 않아요.'));return}
     const area=e('textarea');area.rows=6;area.placeholder='09:00 기상\n11:00 공부\n21:00 일기 쓰기\n21:20 남은 공부 (선택)';
     body.append(e('p','선택한 학생에게만 기능을 켤 수 있어요. 처음 계획표를 함께 정했다면 한 줄에 시간과 활동을 적어 주세요.'),field('첫 기본계획 (선택)',area),b('방학 시간표 예시 넣기',()=>{area.value=examplePlan;area.focus()}),b('이 학생에게 생활계획표 켜기',async()=>{let initial;try{initial=parseRows(area.value)}catch(err){status.textContent=err.message;return}setBusy(true);try{await api('practice-planner-enable',{method:'POST',body:{studentId,enabled:true,rows:initial}});toast?.('생활계획표를 켰어요.');await refresh()}catch(err){showError(err)}finally{setBusy(false)}},'button'));return}
   const dateInput=input('date',date);dateInput.setAttribute('aria-label','기록 날짜');dateInput.onchange=()=>selectDate(dateInput.value);controls.append(b('‹',()=>selectDate(add(date,mode==='week'?-7:-1))),dateInput,b('›',()=>selectDate(add(date,mode==='week'?7:1))),b('오늘',()=>selectDate(dateKey())),b('오늘 기록',()=>{mode='day';draw()}),b('주간 시간표',()=>{mode='week';draw()}));
   if(!therapist)controls.append(b('기본 계획 수정',()=>{mode='plan';draw()}));else controls.append(b('기능 끄기',async()=>{if(!confirm('학생의 생활계획표 메뉴를 끌까요? 기존 기록은 삭제하지 않아요.'))return;setBusy(true);try{await api('practice-planner-enable',{method:'POST',body:{studentId,enabled:false}});await refresh()}catch(err){showError(err)}finally{setBusy(false)}}));
   if(mode==='plan'&&!therapist){plan();return}if(mode==='week'){weekly();return}daily()
 }
 function plan(){body.append(e('p','이미 기록한 날짜는 그대로 두고, 아직 기록하지 않은 날짜의 기본 계획을 바꿔요. 선택 활동은 꼭 하지 않아도 괜찮아요.'));const area=e('textarea');area.rows=10;area.value=rowsText(rows);area.placeholder='09:00 기상\n11:00 오전 공부\n21:00 일기 쓰기\n21:20 남은 공부 (선택)';body.append(field('한 줄에 시간과 활동',area),b('기본 계획 저장',async()=>{let next;try{next=parseRows(area.value,rows)}catch(err){status.textContent=err.message;return}setBusy(true);try{const r=await api('practice-planner-template',{method:'POST',body:{rows:next,revision:templateRevision}});if(!root.isConnected)return;rows=next;templateRevision=r.revision;mode='day';status.textContent='기본 계획을 저장했어요.';draw()}catch(err){showError(err)}finally{setBusy(false)}},'button'))}
 function daily(){body.append(e('h3',date+' ('+dow(date)+')'));const d=current();
   if(therapist&&!days.has(date)){body.append(e('p','이 날짜에 공유된 생활기록이 없어요.'));return}
   if(!d.rows.length&&!therapist)body.append(e('p','기본 계획 수정에서 나만의 시간표를 만들어 보세요.'));
   if(!therapist){const share=input('checkbox');share.checked=d.shared;const control=field('이 날짜 기록을 담당 치료사에게 공유',share);share.onchange=async()=>{let next=clone(current());next.shared=share.checked;if(!(await saveDay(next)))share.checked=current().shared};body.append(control,e('p','기본값은 비공개예요. 공유를 끄면 담당 치료사는 이 날짜를 더 이상 볼 수 없어요.','lp-sub'))}
   if(d.rows.length){
    const head=e('div',undefined,'lp-day-head');head.append(e('strong','원래 계획'),e('strong','실제로 한 활동'));body.append(head);
   }
   d.rows.forEach(row=>{
    const r=d.records[row.id],card=e('article',undefined,'lp-row lp-plan-row');
    const planned=e('div',undefined,'lp-plan-side'),actual=e('div',undefined,'lp-actual-side');
    planned.append(e('strong',row.time,'lp-plan-time'),e('h4',row.name+(row.optional?' (선택)':'')));
    if(!therapist&&onDiary&&date===dateKey()&&/일기|일단\s*써봄/.test(row.name))planned.append(b('일기 쓰러 가기',onDiary));
    if(!therapist){
     const check=input('checkbox');check.checked=r?.status==='done';
     check.setAttribute('aria-label',row.name+' 계획대로 했어요');
     const checkLabel=e('label',undefined,'lp-done-check');checkLabel.append(check,e('span','계획대로 했어요'));
     check.onchange=async()=>{
      const next=clone(current());
      if(check.checked)next.records[row.id]={status:'done',actualTime:row.time,actualName:row.name,memo:''};
      else if(next.records[row.id]?.status==='done')delete next.records[row.id];
      if(!(await saveDay(next)))check.checked=current().records[row.id]?.status==='done';
     };
     actual.append(checkLabel);
    }
    if(r){
     const st=e('span',labelStatus(r),'lp-chip');st.style.background=colors[r.status];if(r.status!=='done'||therapist)actual.append(st);
     if(textActual(r))actual.append(e('p','실제: '+textActual(r),'lp-sub lp-actual-text'));
    }else if(therapist)actual.append(e('p','미기록','lp-sub'));
    if(!therapist){
     const tools=e('div',undefined,'lp-actual-tools');
     const choice=e('select');choice.setAttribute('aria-label',row.name+' 실제 활동 선택');
     const option=(value,label)=>{const o=e('option',label);o.value=value;return o};
     choice.append(option('','다른 활동 선택'),option('move','시간만 바꿨어요'),option('partial','조금 했어요'),option('rest','오늘은 쉬었어요'),option('custom','직접 쓰기'));
     const seen=new Set([row.name]);
     const group=(label,items)=>{const g=e('optgroup');g.label=label;for(const name of items){if(!name||seen.has(name))continue;seen.add(name);g.append(option('activity:'+name,name))}if(g.children.length)choice.append(g)};
     group('다른 계획 활동',d.rows.map(x=>x.name));
     group('자주 하는 활동',['숙제','독서','산책','운동','닌텐도 운동 게임','게임','휴식','친구와 놀기','가족과 시간 보내기','외출','집안일','간식 먹기']);
     choice.onchange=()=>{
      if(busy)return;
      const selected=choice.value;choice.value='';
      if(!selected)return;
      if(selected==='rest'){
       const next=clone(current());next.records[row.id]={status:'rest',actualTime:'',actualName:'',memo:''};void saveDay(next);return;
      }
      if(selected==='move')editor(row,r,{status:'moved',actualName:row.name,actualTime:r?.actualTime||row.time});
      else if(selected==='partial')editor(row,r,{status:'partial',actualName:r?.actualName||row.name,actualTime:r?.actualTime||row.time});
      else if(selected==='custom')editor(row,r,{status:'changed',actualName:'',actualTime:r?.actualTime||row.time});
      else if(selected.startsWith('activity:'))editor(row,r,{status:'changed',actualName:selected.slice(9),actualTime:r?.actualTime||row.time});
     };
     tools.append(choice,b('직접 쓰기',()=>editor(row,r,{status:'changed',actualName:'',actualTime:r?.actualTime||row.time})));
     if(r)tools.append(b('기록 수정',()=>editor(row,r)));
     actual.append(tools);
    }
    card.append(planned,actual);body.append(card);
   });
   body.append(e('h3','계획에 없던 활동'));if(!d.extras.length)body.append(e('p','추가 활동이 없어요.','lp-sub'));d.extras.slice().sort((a,b)=>a.actualTime.localeCompare(b.actualTime)).forEach(r=>{const row=e('article',undefined,'lp-row');row.append(e('strong',r.actualTime));const inner=e('div');inner.append(e('h4',r.actualName),e('p',r.memo,'lp-sub'));if(!therapist)inner.append(b('수정',()=>editor(null,r)));row.append(inner);body.append(row)});if(!therapist)body.append(b('＋ 활동 추가',()=>editor(null,null),'button'));
 }
 function editor(row,r,preset={}){if(busy||root.querySelector('.lp-dialog[open]'))return;root.querySelectorAll('.lp-dialog:not([open])').forEach(n=>n.remove());const dlg=e('dialog',undefined,'lp-dialog'),form=e('form',undefined,'form');const closeDialog=()=>{if(dlg.open)dlg.close();dlg.remove()};form.append(e('h3',row?'오늘 어떻게 했나요?':'새로운 활동 추가'));if(row)form.append(e('p','원래 계획: '+row.time+' '+row.name));
   const select=e('select');if(row){for(const [value,label] of Object.entries(statuses)){let o=e('option',label);o.value=value;select.append(o)}select.value=preset.status||r?.status||'changed';form.append(field('기록 방식',select))}
   const t=input('time',preset.actualTime??r?.actualTime??row?.time??''),n=input('text',preset.actualName??r?.actualName??'',100),memo=input('text',r?.memo||'',160);const ft=field('실제 시간',t),fn=field('실제 활동',n);
   const update=()=>{let s=row?select.value:'extra';ft.hidden=fn.hidden=['done','rest'].includes(s);t.required=['moved','changed','extra'].includes(s);n.required=['changed','extra'].includes(s)};select.onchange=update;form.append(ft,fn,field('메모 (선택)',memo));update();
   const footer=e('div',undefined,'lp-controls');footer.append(b('닫기',closeDialog));if(r)footer.append(b('이 기록 지우기',()=>{if(!confirm('이 기록만 지울까요?'))return;let nx=clone(current());if(row)delete nx.records[row.id];else nx.extras=nx.extras.filter(x=>x.id!==r.id);void saveDay(nx).then(ok=>{if(ok)closeDialog();else feedback.textContent='삭제하지 못했어요. 다시 시도해 주세요.'})}));const save=e('button','저장','button');save.type='submit';footer.append(save);form.append(footer);
   const feedback=e('p','','lp-status');feedback.setAttribute('role','alert');form.append(feedback);form.onsubmit=async ev=>{ev.preventDefault();if(busy)return;let nx=clone(current());if(row){let s=select.value;const actualName=n.value.trim()||row.name;
    if(['moved','changed'].includes(s))s=actualName!==row.name?'changed':t.value!==row.time?'moved':'done';
    nx.records[row.id]={status:s,actualTime:s==='done'?row.time:s==='rest'?'':t.value,actualName:s==='done'?row.name:s==='rest'?'':actualName,memo:memo.value.trim()}}else{if(!r&&nx.extras.length>=12){feedback.textContent='하루 추가 활동은 12개까지 기록해요.';return}const rec={id:r?.id||key(),actualTime:t.value,actualName:n.value.trim(),memo:memo.value.trim()};if(r)nx.extras=nx.extras.map(x=>x.id===r.id?rec:x);else nx.extras.push(rec)}feedback.textContent='저장 중이에요.';if(await saveDay(nx))closeDialog();else feedback.textContent='저장하지 못했어요. 입력은 그대로 있으니 잠시 후 다시 시도해 주세요.'};
   dlg.append(form);root.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal()
 }
 function weekly(){const dates=week(date),scroll=e('div',undefined,'lp-week-scroll'),table=e('table'),head=e('tr');head.append(e('th','계획 시간 · 활동'));dates.forEach(x=>head.append(e('th',dow(x)+' '+x.slice(8))));table.append(head);const all=new Map(),rk=r=>JSON.stringify([r.id,r.name,r.time,r.optional]);dates.forEach(x=>{(days.get(x)?.rows||(therapist?[]:rows)).forEach(row=>all.set(rk(row),row))});
   for(const row of [...all.values()].sort((a,b)=>a.time.localeCompare(b.time))){const tr=e('tr');tr.append(e('th',row.time+' '+row.name+(row.optional?' (선택)':'')));for(const x of dates){const d=days.get(x),plan=(d?.rows||(therapist?[]:rows)).find(a=>rk(a)===rk(row)),r=plan?d?.records[row.id]:null;const cell=e('td');if(r)cell.style.background=colors[r.status];const tap=b(r?symbols[r.status]:plan?'·':'—',()=>{mode='day';selectDate(x)});tap.title=r?textActual(r):'기록 확인';tap.setAttribute('aria-label',x+' '+row.name+' '+labelStatus(r));cell.append(tap);tr.append(cell)}table.append(tr)}scroll.append(table);body.append(scroll,e('p','✓ 계획대로 · ↔ 시간 변경 · ↺ 활동 변경 · ◐ 조금 함 · – 쉬었어요 · · 미기록','lp-sub'));dates.forEach(x=>{const count=days.get(x)?.extras.length||0;if(count)body.append(b(dow(x)+' 추가 활동 '+count+'개',()=>{mode='day';selectDate(x)}))});if(therapist&&!all.size)body.append(e('p','이번 주에 학생이 공유한 기록이 없어요.'))}
 await refresh();
}
