// Hotel Garden: pre-session tablet touch and layout smoke test.
// Chromium iPad/Android viewport emulation; not a claim of physical iOS Safari QA.
import puppeteer from "puppeteer-core";
import fs from "node:fs";
fs.mkdirSync("qa/results",{recursive:true});
const base=process.env.HOTEL_GARDEN_URL||"https://ulmoa0701-a11y.github.io/ulmoa-sam/lab/babylon-hotel-garden/";
const browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",args:["--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const cases=[{name:"tablet-portrait",width:820,height:1180},{name:"tablet-landscape",width:1180,height:820},{name:"compact-tablet",width:768,height:1024}];
const report={date:new Date().toISOString(),url:base,cases:[],pass:false};
for(const c of cases){
 const page=await browser.newPage();
 await page.setViewport({width:c.width,height:c.height,isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const errors=[],http=[];
 page.on("pageerror",e=>errors.push(String(e)));
 page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
 page.on("response",r=>{if(r.status()>=400)http.push({status:r.status(),url:r.url()})});
 const item={device:c.name,size:[c.width,c.height],checks:{},errors,http};
 const check=(name,ok)=>{item.checks[name]=!!ok;console.log("TABLET_CHECK",c.name,name,!!ok)};
 const cd=await page.createCDPSession();
 async function pts(type,points){await cd.send("Input.dispatchTouchEvent",{type,touchPoints:points.map(([id,x,y])=>({id,x,y,radiusX:8,radiusY:8,force:.8}))})}
 async function center(selector){return page.$eval(selector,e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})}
 async function tap(selector){const [x,y]=await center(selector);await pts("touchStart",[[0,x,y]]);await wait(120);await pts("touchEnd",[]);await wait(250)}
 const state=()=>page.evaluate(()=>window.__ulmoaGardenFeedbackV6.state());
 try{
  await page.goto(base+"?tabletQA="+encodeURIComponent(c.name)+"-"+Date.now(),{waitUntil:"domcontentloaded",timeout:65000});
  await page.waitForFunction(()=>window.__hgShadersReady&&window.__ulmoaGardenFeedbackV6?.state()&&window.__bench?.frames>2,{timeout:70000});
  check("3dSceneLoads",await page.evaluate(()=>document.querySelectorAll("canvas").length===1&&window.__hgShadersReady));
  const layout=await page.evaluate(()=>{
   const b=s=>{const e=document.querySelector(s),r=e?.getBoundingClientRect();return !r?null:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height,visible:getComputedStyle(e).display!=="none",hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===e}};
   const move=b("#touchMove"),action=b("#touchAction"),button=b('#touchMove [data-move="up"]'),jump=b('#touchAction [data-action="jump"]'),dialog=b("#dialogBtn"),hud=b("#hud");
   return {screen:[innerWidth,innerHeight],overflow:document.documentElement.scrollWidth>innerWidth+5,move,action,button,jump,dialog,hud};
  });
  check("noHorizontalOverflow",!layout.overflow);
  check("touchPadsDoNotOverlap",layout.move?.right+12<layout.action?.left);
  check("startDialogTouchable",layout.dialog?.hit&&layout.dialog?.w>=100);
  await page.screenshot({path:"qa/results/hotel-garden-"+c.name+"-start.png"});
  await tap("#dialogBtn");
  check("startByFingerTap",await page.$eval("#dialog",e=>!e.classList.contains("show")));
  const gameplayHits=await page.evaluate(()=>{
   function touchable(s){const e=document.querySelector(s),r=e.getBoundingClientRect();return {width:r.width,height:r.height,visible:getComputedStyle(e).display!=="none",hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e};}
   return {move:touchable('#touchMove [data-move="up"]'),jump:touchable('#touchAction [data-action="jump"]')};
  });
  check("directionPadTouchable",gameplayHits.move.visible&&gameplayHits.move.hit&&gameplayHits.move.width>=45&&gameplayHits.move.height>=45);
  check("jumpButtonTouchable",gameplayHits.jump.visible&&gameplayHits.jump.hit&&gameplayHits.jump.width>=55&&gameplayHits.jump.height>=45);
  let before=await state();
  const [mx,my]=await center('#touchMove [data-move="up"]');
  await pts("touchStart",[[1,mx,my]]);await wait(900);await pts("touchEnd",[]);await wait(220);
  const moved=await state();
  check("heldTouchMovesPlayer",Math.hypot(moved.player[0]-before.player[0],moved.player[2]-before.player[2])>.25);
  check("touchReleaseStopsPlayer",!(await page.$eval('#touchMove [data-move="up"]',e=>e.classList.contains("active"))));
  // Two-finger test: hold the direction pad while tapping the jump button.
  const [jx,jy]=await center('#touchAction [data-action="jump"]');
  await pts("touchStart",[[1,mx,my]]);await wait(130);
  await pts("touchStart",[[1,mx,my],[2,jx,jy]]);await wait(150);
  const jump=(await state()).jumpActive;
  await pts("touchEnd",[[1,mx,my]]);await pts("touchEnd",[]);
  check("twoFingerWalkAndJump",jump);
  check("eTalkActionVisible",await page.$eval('#touchAction [data-action="talk"]',e=>!e.classList.contains("hidden")));
  const woods=await page.evaluate(()=>window.__ulmoaGardenV2.previewBoss("woods"));
  check("woodsStageReachable",woods&&(await state()).stage===2);
  const trap=await page.evaluate(()=>{const el=document.querySelector('[data-action="trap"]');window.__tabletTrapTouch=0;el.addEventListener("pointerdown",()=>window.__tabletTrapTouch++,{once:true});return !el.classList.contains("hidden")});
  await tap('#touchAction [data-action="trap"]');
  check("qTrapReceivesTouch",trap&&await page.evaluate(()=>window.__tabletTrapTouch===1));
  const eye=await page.evaluate(()=>window.__ulmoaGardenV2.previewBoss("eye"));
  const slash=await page.evaluate(()=>{const el=document.querySelector('[data-action="slash"]');window.__tabletSlashTouch=0;el.addEventListener("pointerdown",()=>window.__tabletSlashTouch++,{once:true});return !el.classList.contains("hidden")});
  const eyeDiagBefore=await page.evaluate(()=>{const el=document.querySelector('[data-action="slash"]'),r=el.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {stage:window.__ulmoaGardenFeedbackV6.state().stage,modal:document.getElementById("dialog").classList.contains("show"),slashHidden:el.classList.contains("hidden"),touchTop:top?.id||top?.getAttribute("data-action")||top?.tagName}});
  console.log("TABLET_EYE_DIAG",c.name,JSON.stringify({eye,slash,...eyeDiagBefore}));
  if(eyeDiagBefore.modal)await tap('#dialogBtn');
  await page.evaluate(()=>{
   window.__tabletFingerDiag=[];
   for(const name of ["pointerdown","touchstart","pointerup","pointercancel","click"]){
    document.addEventListener(name,e=>window.__tabletFingerDiag.push({type:name,target:e.target?.dataset?.action||e.target?.id||e.target?.tagName,stage:window.__ulmoaGardenFeedbackV6.state().stage,dialog:document.getElementById("dialog").classList.contains("show")}),true);
   }
  });
  await tap('#touchAction [data-action="slash"]');
  const fingerDiag=await page.evaluate(()=>window.__tabletFingerDiag);
  console.log("TABLET_FINGER_DIAG",c.name,JSON.stringify(fingerDiag));
  const slashTouch=await page.evaluate(()=>window.__tabletSlashTouch);
  console.log("TABLET_F_TOUCH",c.name,slashTouch);
  check("fSlashReceivesTouch",eye&&slash&&slashTouch===1);
  await page.screenshot({path:"qa/results/hotel-garden-"+c.name+"-touch.png"});
  check("noScriptErrors",errors.length===0);
  check("noHTTPFailures",http.length===0);
 }catch(e){item.failure=String(e);errors.push(String(e))}
 item.pass=Object.keys(item.checks).length>=13&&Object.values(item.checks).every(Boolean);
 console.log("TABLET_RESULT",JSON.stringify(item));
 report.cases.push(item);
 await page.close();
}
await browser.close();
report.pass=report.cases.every(i=>i.pass);
fs.writeFileSync("qa/results/hotel-garden-tablet-qa.json",JSON.stringify(report,null,2));
console.log("HOTEL_GARDEN_TABLET_QA",JSON.stringify({pass:report.pass,devices:report.cases.map(i=>({name:i.device,pass:i.pass,failed:Object.keys(i.checks).filter(k=>!i.checks[k]),error:i.failure}))}));
if(!report.pass)process.exitCode=1;
