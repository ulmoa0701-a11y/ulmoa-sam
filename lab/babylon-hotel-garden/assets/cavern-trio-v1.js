export function installArena({R,H,fc,Df,Yf,Xf,Rp,under,mat,phase,paused,release,shortcut,lock}){
 const elm=(tag,parent,cls,txt='')=>{let el=document.createElement(tag);el.className=cls;el.textContent=txt;parent.append(el);return el};
 elm('style',document.head,'',`
 #deepGate,.deepUI button{border:1px solid #93f5da;border-radius:16px;background:#102439f5;color:white;font:bold 16px system-ui;padding:11px 15px;touch-action:manipulation;cursor:pointer;box-shadow:0 4px 0 #071122}
 #deepGate{position:fixed;z-index:42;left:50%;transform:translateX(-50%);top:25%;color:#acffe2}
 body.duel>*:not(#game,.deepUI),body.duel #game>*:not(canvas,#hgZoomPanel){display:none!important}
 .deepUI{position:fixed;inset:0;z-index:60;pointer-events:none;color:#fff;font:700 clamp(14px,2.1vw,19px) system-ui;text-align:center;user-select:none}
 .deepUI button{pointer-events:auto;min-height:46px}
 .deepUI button:active{transform:translateY(2px);background:#365876}
 .deepUI .bar{margin:10px auto 0;background:#0b162af2;border:1px solid #acc7ef66;border-radius:18px;width:min(480px,68%);padding:9px 5px;line-height:1.45}
 .deepUI .heading{color:#a8ffe1;font-size:.86em}
 .deepUI .hp{color:#ff9ca6;letter-spacing:3px}
 .deepUI .exit{position:absolute;right:9px;top:12px;font-size:14px;padding:8px}
 .deepUI .pad{position:absolute;bottom:max(16px,env(safe-area-inset-bottom));display:flex;gap:10px;left:50%;transform:translateX(-50%)}
 .deepUI .pad button{width:clamp(68px,15vw,115px);height:clamp(50px,8vh,68px);font-size:20px}
 .deepUI .pad .go{background:#ffdb80;color:#201b31;border-color:white;width:clamp(115px,25vw,166px);font-size:17px}
 .deepUI .pad button:disabled{opacity:.65}
 @media(max-height:520px){.deepUI .bar{padding:3px;margin-top:3px;line-height:1.18}.deepUI .pad{bottom:7px}}
 `);
 const gate=elm('button',document.body,'','✦ 지하 보스전');gate.id='deepGate';gate.hidden=true;
 const ui=elm('div',document.body,'deepUI');ui.hidden=true;
 const bar=elm('div',ui,'bar'),heading=elm('div',bar,'heading'),hint=elm('div',bar,''),hp=elm('div',bar,'hp');
 const exit=elm('button',ui,'exit','나가기'),pad=elm('div',ui,'pad');
 const left=elm('button',pad,'','◀'),go=elm('button',pad,'go'),right=elm('button',pad,'','▶');
 left.ariaLabel='왼쪽 이동';right.ariaLabel='오른쪽 이동';
 let active=false,world,back,oldRot,boss=0,mode='intro',life,score,lane,target,clock,elapsed=0,last=0,variant,clear=false;
 const names=['그린햇','크램푸스','비전'],forms=['행복','슬픔','바퀴','L','모자이크','거짓 미소'],count=[3,3,6];
 const actors=[],faces=[],tiles=[],stars=[],runes=[];
 let gift,blade,orb,shot,halo,warning,hat;
 const node=(p,x=0,y=0,z=0)=>{let m=new fc('cavern',Yf);m.parent=p;m.position.set(x,y,z);return m};
 const ink='15152b',white='fff9e8',gold='ffbe36',mint='55ffcd',red='ff4956',jade='039854',ice='8ddfff';
 const tint=(m,c,k=.23)=>{const col=H.FromHexString('#'+c);m.material=mat('trio'+c+k,col,col.scale(k));return m};
 function shape(p,c,x,y,z,w,h,d,kind=0,k){
  let m=kind===1?Df.CreateSphere('gem',{diameter:1,segments:10},Yf):kind===2?Df.CreateCylinder('spire',{diameterTop:0,diameterBottom:1,height:1,tessellation:12},Yf):kind===3?Df.CreateCylinder('seal',{diameter:1,height:1,tessellation:48},Yf):Df.CreateBox('inlay',{size:1},Yf);
  m.parent=p;m.position.set(x,y,z);m.scaling.set(w,h,d);m.isPickable=false;return tint(m,c,k)
 }
 const ball=(p,c,x,y,z,w,h=w,d=w,k)=>shape(p,c,x,y,z,w,h,d,1,k);
 function arc(p,c,x,y,z,r,a,b,n=10,th=.08){
  for(let j=0;j<n;j++){let t=a+(b-a)*(j+.5)/n;shape(p,c,x+Math.cos(t)*r,y+Math.sin(t)*r,z,th,r*(b-a)/n*1.12,th,0,.55).rotation.z=t}
 }
 function build(){
  world=node(under,-12,-59.85,5);
  shape(world,'1b2341',0,0,1,21,.24,21,3);
  shape(world,'485081',0,.13,1,20,.05,20,3);
  shape(world,'222444',0,.17,1,19.75,.05,19.75,3);
  for(let i=-6;i<=6;i++){
   let a=i*.265,x=9.4*Math.sin(a),z=1+9.4*Math.cos(a),h=3+(i*i%5);
   shape(world,'343663',x,h/2,z,1.36,h,1.36).rotation.y=a;
   shape(world,'c6a063',x,h,z,1.56,.24,1.56);
   shape(world,i%2?ice:'da93ff',x,h+1,z,1,2,1,2,.7);
   stars.push(ball(world,gold,x*.83,h*.68,z-.8,.12,.12,.12,1))
  }
  for(let i=-1;i<=1;i++){
   const x=i*3.6;
   tiles.push(shape(world,'264463',x,.2,-.7,3.44,.05,10));
   for(const s of [-1,1])shape(world,'7191c4',x+s*1.7,.25,-.7,.045,.04,10);
   shape(world,'6694b9',x,.25,-4,2.8,.04,2.8,3)
  }
  halo=shape(world,mint,0,.29,-4,2.4,.04,2.4,3,.7);
  shot=ball(world,gold,0,1,0,.54,.54,.54,1);
  warning=shape(world,red,0,.32,-4,12,.05,.32,0,.8);
  const g=node(world);actors.push(g);
  for(let s of [-1,1]){
   shape(g,jade,s*.59,.83,0,.49,1.25,.63);ball(g,'ab2438',s*.59,.38,-.15,.72,.42,1);
   ball(g,white,s*1.4,1.82,0,.62,.88,.72)
  }
  shape(g,jade,0,1.87,0,2.36,1.85,1.5);
  shape(g,'6a8290',0,1.17,0,2.44,.46,1.54);
  shape(g,ink,0,1.98,-.78,.42,1.19,.08);
  for(let y of [1.7,2.19])ball(g,gold,0,y,-.86,.2);
  ball(g,gold,0,2.78,0,2.95,.54,2.2);shape(g,gold,.75,2.51,-.88,.34,.82,.23).rotation.z=.23;
  ball(g,white,0,4.05,0,3.58,3.07,2.72);
  for(let s of [-1,1])ball(g,ink,s*.54,4.22,-1.3,.17,.26,.15);
  arc(g,ink,0,3.92,-1.31,.36,3.4,6.02);
  hat=node(g,0,5.12);
  ball(hat,'79c900',0,.48,0,3,1.55,2.3);
  arc(hat,'78ce00',1.04,.14,0,1.04,.19,1.6,11,.63);
  ball(hat,gold,2.15,.27,0,.63);shape(hat,white,0,0,0,3.34,.53,2.65,3);
  gift=node(world);shape(gift,'03c470',0,0,0,1.3,1.16,1.3);shape(gift,jade,0,.49,0,1.49,.29,1.49);
  shape(gift,gold,0,0,0,.23,1.36,1.54);shape(gift,gold,0,0,0,1.52,1.35,.22);
  for(let s of [-1,1])ball(gift,gold,s*.28,.83,0,.78,.28,.31).rotation.z=s*.5;
  const k=node(world);actors.push(k);
  for(let s of [-1,1]){
   shape(k,'667381',s*.49,1.62,0,.7,2.81,.78).rotation.z=-s*.06;
   ball(k,ink,s*.59,.36,-.17,.85,.46,1.24);
   shape(k,ink,s*1.26,3.75,0,.52,2.32,.68).rotation.z=s*.17;
   ball(k,white,s*1.45,2.7,0,.48,.59,.53)
  }
  for(let i=-5;i<=5;i++){
   const h=3.85+.5*Math.cos(i*2.3);
   shape(k,'100f22',i*.31,4.87-h/2,.58,.36,h,.33).rotation.z=i*.038;
   if(i%2)ball(k,'676089',i*.36,1.62+.2*Math.sin(i),.38,.15,.32,.11)
  }
  shape(k,'151321',0,3.92,0,1.97,2.22,1.18);shape(k,white,0,3.98,-.6,.65,2,.09);
  shape(k,ink,0,4,-.68,.25,1.89,.12);shape(k,white,0,2.97,0,2.06,.25,1.3);
  shape(k,gold,0,2.97,-.69,.4,.33,.1);
  ball(k,white,0,5.85,0,2.79,2.84,2.18);
  shape(k,'91aabb',-1,7,0,.59,1.31,.58,2).rotation.z=.39;
  ball(k,'070616',0,5.8,-.45,2.33,2.39,1.66);
  for(let s of [-1,1])ball(k,white,-.62,5.8+s*.44,-1.17,.15);
  for(let x of [-.16,.39]){
   runes.push(shape(k,white,x,5.8,-1.3,.065,1.6,.07));
   for(let s of [-1,1])for(let u of [-1,1]){
    runes.push(shape(k,white,x+u*.13,5.8+s*(x>0?.64:.85),-1.31,.07,.39,.07));runes.at(-1).rotation.z=s*u*(x>0?.72:-.72)}
  }
  blade=node(k,-1.46,2.75,-.4);
  shape(blade,ink,0,1.1,0,.17,7.12,.17);
  for(let i=0;i<12;i++){
   const t=i/12;
   shape(blade,'9ab4cb',-t*2.67,4.41-.88*t*t,0,.32,.75*(1-t)+.05,.18).rotation.z=t*.6;
   shape(blade,white,-t*2.67,4.04-.88*t*t+.36*t,0,.32,.085,.19).rotation.z=t*.55
  }
  orb=node(world);actors.push(orb);
  for(let i=0;i<6;i++){
   const f=node(orb);faces.push(f);
   if(i<2){
    ball(f,i?ice:'ffdb16',0,0,0,3.4,3.4,1.6);
    for(let s of [-1,1])if(i)arc(f,ink,s*.54,.52,-.84,.24,3.26,6.15,7,.1);else ball(f,ink,s*.52,.4,-.8,.15,.71,.14);
    arc(f,ink,0,i?-1.07:.17,-.81,.8,i?.22:3.36,i?2.92:6.09,14,.12)
   }else if(i===2){
    ball(f,white,0,0,0,3.3,3.3,.73);arc(f,ink,0,0,-.36,1.6,0,6.283,36,.21);
    for(let j=0;j<4;j++)shape(f,ink,0,0,-.42,.49,3.19,.18).rotation.z=j*.7854
   }else if(i===3){
    shape(f,ink,-.75,0,0,.54,3.4,.58);shape(f,ink,.29,-1.42,0,2.6,.56,.58)
   }else if(i===4){
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)shape(f,(x+y)%2?'201d32':'090814',x,y,0,.97,.97,.78)
   }else{
    ball(f,red,0,0,0,3.1,3.6,1.7);
    for(let s of [-1,1])shape(f,ink,-.37,s*.31,-.87,1.19,.12,.1);
    arc(f,ink,-.56,0,-.86,1.51,-1.04,1.04,15,.12)
   }
  }
  // Keep the signaler beside Vision.
  for(const f of faces)f.setEnabled(false)
 }
 lock(()=>active);
 function enter(){
  if(active||phase()!=='underground'||paused())return;
  if(!world)build();
  back=Rp.position.clone();oldRot=Rp.rotation.y;active=true;release();gate.hidden=true;ui.hidden=false;
  world.setEnabled(true);document.body.classList.add('duel');start(clear?0:boss)
 }
 function leave(){
  if(!active)return;
  active=false;world.setEnabled(false);release();Rp.position.copyFrom(back);Rp.rotation.y=oldRot;
  ui.hidden=true;document.body.classList.remove('duel')
 }
 function start(i){
  boss=i;clear=false;life=3;score=lane=target=variant=0;
  actors.forEach((a,j)=>a.setEnabled(j===i||i===2&&j===1));
  actors[1].scaling.setAll(i===2?.61:1);
  show('intro',['모든 아이에게 선물을 주고 싶어. 도와줄래?','내 낫을 피한 뒤 반격해 봐!','가면이 빛나면 비전이 돌진해!'][i],'도전하기')
 }
 function show(next,message,button=''){
  mode=next;clock=0;
  heading.textContent=(boss+1)+' / 3　'+names[boss]+'　'+score+' / '+count[boss];
  hp.textContent='♥'.repeat(life)+'♡'.repeat(3-life);
  hint.textContent=message;go.textContent=button||'피하기';go.disabled=!button;
  left.disabled=right.disabled=!['warn','rush'].includes(mode);
  ui.dataset.state=mode;
 }
 function warn(){
  variant=score%6;target=boss===0?[-1,1,0][score]:lane;
  show('warn',boss===0?'금빛 칸으로 이동해서 선물 받기':boss===1?'붉은 칸을 벗어나 낫을 피해!':forms[variant]+' 돌진 준비 · 붉은 칸에서 나와!',boss===0?'선물 받기':'')
 }
 function miss(){
  if(--life===0)show('lose','한 번 더 해 볼까?','다시 도전');
  else show('miss',boss===0?'선물과 같은 칸에서 받아 봐':'붉은 칸 옆으로 한 칸 이동해 봐')
 }
 function act(){
  if(!active)return;
  if(mode==='lose')return start(boss);
  if(mode==='done')return clear?leave():start(boss+1);
  if(mode==='intro')return warn();
  if(mode==='counter'||(mode==='warn'&&!boss&&lane===target)){
   score++;show('hit',boss?'반격 성공!':'선물을 전했어!');return
  }
  if(mode==='warn'&&!boss)hint.textContent=target<lane?'◀ 왼쪽으로 이동해 봐':'오른쪽으로 이동해 봐 ▶'
 }
 function move(d){if(active&&!left.disabled)lane=Math.max(-1,Math.min(1,lane+d))}
 exit.onclick=leave;left.onclick=()=>move(-1);right.onclick=()=>move(1);go.onclick=act;gate.onclick=enter;
 window.addEventListener('keydown',e=>{
  if(!active)return;
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Tab')return;
  if(e.code==='Enter'&&ui.contains(e.target))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.repeat)return;
  if(['KeyA','ArrowLeft'].includes(e.code))move(-1);
  if(['KeyD','ArrowRight'].includes(e.code))move(1);
  if(['Space','KeyE','Enter'].includes(e.code))act();
  if(e.code==='Escape')leave()
 },true);
 function update(dt){
  elapsed+=dt;clock+=dt;
  if(mode==='warn'&&clock>(boss?1.85:5)){
   if(!boss)miss();else show('rush',boss===1?'낫 휘두르기!':'돌진!')
  }else if(mode==='rush'&&clock>.62){
   if(lane===target)miss();else show('counter','지금 반격해!','반격')
  }else if(mode==='counter'&&clock>2.6)show('miss','다음에는 노란 반격 버튼을 눌러 봐')
  else if(mode==='miss'&&clock>1.2)warn();
  else if(mode==='hit'&&clock>.85){
   if(score===count[boss]){
    clear=boss===2;
    show('done',['모두에게 선물을 줬어! 크램푸스가 나타났어.','가면의 신호를 받은 비전이 깨어났어!','지하 보스 3명 클리어! 저택을 탐험해 봐.'][boss],clear?'탐험 계속':'다음 보스')
   }else warn()
  }
  const t=elapsed,rush=mode==='rush'?Math.min(1,clock/.62):0,hit=mode==='hit'?Math.min(1,clock/.8):0;
  const danger=mode==='warn'||mode==='rush',flash=boss===2&&mode==='warn'&&Math.sin(t*6)>0;
  const x=lane*3.6,tx=target*3.6;
  Rp.position.set(-12+x,-59.52,1);Rp.rotation.y=0;
  Xf.position.set(-12,-52.2,5-Math.max(15,9*innerHeight/innerWidth) * Math.max(1,.56/Math.tan(Xf.fov/2)));Xf.setTarget(new R(-12,-57.45,6));
  halo.position.x=x;
  tiles.forEach((tile,i)=>tint(tile,danger&&i===target+1?(boss?'bb2248':'cf8c24'):'264463',.42));
  stars.forEach((s,i)=>s.position.y=3+1.7*Math.sin(i+t*.9));
  gift.setEnabled(!boss&&danger);gift.position.set(tx,1.56+.23*Math.sin(4*t),3-clock*1.18);gift.rotation.y=t;
  actors[0].position.set(0,.21+.09*Math.sin(3*t),4.5);hat.rotation.z=.07*Math.sin(t*2);
  actors[1].position.set(boss===2?-5.8:danger?tx:0,.2,boss===1?4.5-6.8*Math.sin(Math.PI*rush):5);
  blade.rotation.z=boss===1?-.2-2.2*Math.sin(Math.PI*rush):.1;
  runes.forEach(m=>tint(m,flash?red:white,flash?1.4:.5));
  faces.forEach((f,i)=>f.setEnabled(i===variant));
  orb.position.set(tx,2.5+.19*Math.cos(3*t),4-8.1*Math.sin(Math.PI*rush/2));
  faces[2].rotation.z=-t*2;faces[4].scaling.setAll(.88+.12*Math.sin(t*6));
  warning.setEnabled(!!boss&&danger);warning.position.x=tx;warning.scaling.x=3.3;warning.position.z=3-7*rush;
  shot.setEnabled(hit>0);shot.position.set(x+(actors[boss].position.x-x)*hit,1+2*hit+Math.sin(hit*Math.PI),-4+8*hit);
  actors[boss].rotation.x=.28*Math.sin(hit*Math.PI)
 }
 Yf.onBeforeRenderObservable.add(()=>{
  const now=performance.now(),dt=Math.min(.12,(now-last)/1000);last=now;
  if(active&&phase()!=='underground')leave();
  gate.hidden=active||phase()!=='underground'||paused();
  if(active)update(document.hidden?0:dt)
 });
 if(location.hash==='#bosses'){
  const btn=document.getElementById('dialogBtn');
  btn.textContent='지하 보스전 시작';
  document.getElementById('dialogText').textContent='그린햇 · 크램푸스 · 비전과 만나는 지하 특별전';
  btn.onclick=()=>{shortcut();enter()}
 }
}
