/*
 * Ulmoa Heart Score AI OMR adapter v7.02
 * Local browser runtime: ./omr-local-v686.js
 * Model: alexanderalber/satb-line-omr model-public-domain/omr-line.fp16.onnx
 * Upstream commit c60823117a5c92b0c29f921dbca023e94026d279 — MIT.
 */

import * as omr from './omr-local-v686.js?v=702';
import {scanConnectedHeads,scanPitchFromY,scanRhythm,scanHollowHeads} from './omr-scan-evidence-v1.mjs?v=703';
import {planBarRows} from './omr-bar-consensus-v1.mjs?v=703';
import {recoverFaintBarlines} from './omr-bar-rescue-v1.mjs?v=703';

import {readMaestroPage} from './omr-vector-maestro-v1.mjs?v=1';
import {straightenStaffPhoto,improvePhotoLighting,enlargeSmallPhoto} from './omr-photo-geometry-v1.mjs?v=2';
const W=window;
const ORT_VERSION='1.27.0';
const ORT_BASE=`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const MODEL_URL='https://raw.githubusercontent.com/alexanderalber/satb-line-omr/c60823117a5c92b0c29f921dbca023e94026d279/model-public-domain/omr-line.fp16.onnx';
const legacyImport=W.importScoreFromFile;
let runtimePromise=null;

function el(id){return document.getElementById(id);}
function status(msg,type=''){
  if(typeof W.importStatus==='function')return W.importStatus(msg,type);
  const n=el('imageStatus');if(n){n.className='status'+(type?` ${type}`:'');n.textContent=msg;}
}
function preview(text,meta=''){if(typeof W.updateOcrPreview==='function')return W.updateOcrPreview(text,meta);}
function esc(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function busy(label='새 악보를 분석하고 있어요…'){
  preview('');const pages=el('pages'),info=el('pageInfo');if(info)info.textContent='새 악보 분석 중';
  if(pages)pages.innerHTML=`<div style="margin:24px auto;max-width:620px;padding:28px 22px;border:1px solid #dbe3ef;border-radius:22px;background:#fff;text-align:center;font-weight:850;color:#233654;overflow-wrap:anywhere">🎼 ${esc(label)}<div style="margin-top:8px;font-size:13px;font-weight:600;color:#718096">이전 저장 결과는 새 분석 결과처럼 보여주지 않습니다.</div></div>`;
}
function stopped(msg){
  const pages=el('pages'),info=el('pageInfo');if(info)info.textContent='자동 변환 보류';
  if(pages)pages.innerHTML=`<div style="margin:24px auto;max-width:650px;padding:26px 22px;border:1px solid #f2c9c9;border-radius:22px;background:#fffafa;color:#7b2f36;overflow-wrap:anywhere;word-break:break-word"><div style="font-size:18px;font-weight:900">자동 변환을 중단했어요</div><div style="margin-top:9px;line-height:1.6;font-weight:650">${esc(msg)}</div><div style="margin-top:10px;font-size:13px;color:#8d6670">틀린 악보를 성공으로 표시하지 않습니다. MusicXML/MIDI는 그대로 사용할 수 있어요.</div></div>`;
}
function assertHost(){
  const names=['fileToCanvas','pdfToCanvases','emptyState','ev','nearestDuration','loadState','resetActiveLibrary','mergeImportedStates','summariseImportedState','findStaffSystems','omrConnectedHeads','omrPitchFromY','omrFindBarlines','omrMeasureDurations','omrGrayAt'];
  const missing=names.filter(n=>typeof W[n]!=='function');if(missing.length)throw new Error(`기존 악보 편집기 연결 실패: ${missing.join(', ')}`);
}
function loadScript(src){return new Promise((resolve,reject)=>{const old=[...document.scripts].find(s=>s.src===src);if(old){if(W.ort)return resolve();old.addEventListener('load',resolve,{once:true});old.addEventListener('error',()=>reject(new Error('AI 실행 엔진 다운로드 실패')),{once:true});return;}const s=document.createElement('script');s.src=src;s.async=true;s.onload=resolve;s.onerror=()=>reject(new Error('AI 실행 엔진 다운로드 실패'));document.head.appendChild(s);});}
async function ensureRuntime(){
  if(runtimePromise)return runtimePromise;
  runtimePromise=(async()=>{
    assertHost();
    if(!W.ort)await loadScript(`${ORT_BASE}ort.min.js`);
    if(!W.ort)throw new Error('AI 실행 엔진을 불러오지 못했습니다.');
    W.ort.env.wasm.wasmPaths=ORT_BASE;W.ort.env.wasm.numThreads=1;
    status('AI 모델을 처음 한 번 불러오고 있어요…');
    const session=await W.ort.InferenceSession.create(MODEL_URL,{executionProviders:['wasm'],graphOptimizationLevel:'disabled'});
    return{prep:omr,dec:omr,i2w:omr.i2wFromVocab(omr.VOCAB_TOKENS),session};
  })().catch(err=>{runtimePromise=null;throw err;});
  return runtimePromise;
}
function canvasGray(canvas){const ctx=canvas.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(0,0,canvas.width,canvas.height).data,out=new Float32Array(canvas.width*canvas.height);for(let i=0,j=0;i<im.length;i+=4,j++)out[j]=(im[i]*.299+im[i+1]*.587+im[i+2]*.114)/255;return out;}
function enhanceScanCrop(src,w,h){
  const r=12,n=w*h,tmp=new Float32Array(n),mean=new Float32Array(n);
  for(let y=0;y<h;y++){
    const row=y*w;let l=0,rr=Math.min(w-1,r),sum=0;
    for(let x=0;x<=rr;x++)sum+=src[row+x];
    for(let x=0;x<w;x++){
      while(l<Math.max(0,x-r)){sum-=src[row+l];l++;}
      const wantR=Math.min(w-1,x+r);while(rr<wantR){rr++;sum+=src[row+rr];}
      tmp[row+x]=sum/(rr-l+1);
    }
  }
  for(let x=0;x<w;x++){
    let t=0,b=Math.min(h-1,r),sum=0;
    for(let y=0;y<=b;y++)sum+=tmp[y*w+x];
    for(let y=0;y<h;y++){
      while(t<Math.max(0,y-r)){sum-=tmp[t*w+x];t++;}
      const wantB=Math.min(h-1,y+r);while(b<wantB){b++;sum+=tmp[b*w+x];}
      mean[y*w+x]=sum/(b-t+1);
    }
  }
  for(let i=0;i<n;i++){
    const v=src[i],local=Math.sqrt(Math.max(0,Math.min(1,(mean[i]-v-.003)/.045)));
    const global=Math.max(0,Math.min(1,(.92-v)/.35))*.72,ink=Math.max(local,global);
    tmp[i]=1-ink;
  }
  return tmp;
}
function enhancedInput(prep,gray,pageW,pageH,input){
  const b=input.box,crop=new Float32Array(b.w*b.h);
  for(let y=0;y<b.h;y++){const src=(b.y+y)*pageW+b.x,dst=y*b.w;for(let x=0;x<b.w;x++)crop[dst+x]=gray[src+x];}
  const crisp=enhanceScanCrop(crop,b.w,b.h),norm=prep.normalizeStaff(crisp,b.w,b.h,b.lineSpacing,b.padUp,10,128);
  const sourceW=Math.min(norm.width,1800),truncated=norm.width>1800;
  // White trailing context avoids losing final notes at the inference boundary.
  const ww=Math.min(1800,sourceW+(sourceW>1400?128:0));
  const data=new Float32Array(norm.height*ww);
  for(let y=0;y<norm.height;y++){const src=y*norm.width,dst=y*ww;for(let x=0;x<sourceW;x++)data[dst+x]=1-norm.data[src+x];}
  return{...input,data,width:ww,height:norm.height,truncated};
}
function rightEdgeModelInput(input){
  const start=Math.max(0,input.width-900),sourceWidth=input.width-start,extra=Math.min(120,1800-sourceWidth);
  const destWidth=sourceWidth+extra,data=new Float32Array(input.height*destWidth);
  for(let y=0;y<input.height;y++)data.set(input.data.subarray(y*input.width+start,y*input.width+input.width),y*destWidth);
  const pixelScale=(Number(input.box.lineSpacing)||10)/10;
  const shifted={...input,box:{...input.box,x:input.box.x+start*pixelScale}};
  return{shifted,model:{...input,data,width:destWidth},start};
}
function pitchName(p){if(!p?.step)return'';const ko={C:'도',D:'레',E:'미',F:'파',G:'솔',A:'라',B:'시'},flat={C:'도♭',D:'레♭',E:'미♭',F:'파♭',G:'솔♭',A:'라♭',B:'시♭'};let n=ko[p.step]||'';if(!n)return'';if(Number(p.alter)===1)n+='#';else if(Number(p.alter)===-1)n=flat[p.step]||n;if(Number(p.octave)>=5)n='높은'+n;return n;}
function eventFromIr(ir){if(!ir)return null;const div=Number(ir.duration?.divisions)||48,beats=W.nearestDuration(Math.max(.25,div/48));if(ir.kind==='rest')return W.ev('쉼',beats,'');if(ir.kind!=='note')return null;const note=pitchName(ir.pitch);return note?W.ev(note,beats,''):null;}
function musicalEvents(fragment){return fragment.filter(ir=>ir.kind==='note'||ir.kind==='rest').map(ir=>({ir,e:eventFromIr(ir),x:(ir.src?.bbox?.[0]||0)+(ir.src?.bbox?.[2]||0)/2})).filter(v=>v.e);}
function eventBeat(v,timeD=4){return Math.max(.125,(Number(v?.e?.dur)||0)*(Number(timeD)||4)/4);}
function partitionLineByBeat(fragment,timeN=4,timeD=4){const mus=musicalEvents(fragment),n=mus.length,target=Number(timeN)||4;if(!n)return{measures:[],exactRatio:0,score:-999,noteCount:0,totalBeat:0};const prefix=[0];for(const v of mus)prefix.push(prefix[prefix.length-1]+eventBeat(v,timeD));const barXs=fragment.filter(v=>v.kind==='barline').map(v=>(v.src?.bbox?.[0]||0)+(v.src?.bbox?.[2]||0)/2).filter(Number.isFinite);const boundaryBonus=j=>{if(j<=0||j>=n||!barXs.length)return 0;const x=(mus[j-1].x+mus[j].x)/2,span=Math.max(12,Math.abs(mus[j].x-mus[j-1].x)*.8);return barXs.some(b=>Math.abs(b-x)<=span)?-2.2:0;};const dpv=Array(n+1).fill(Infinity),prev=Array(n+1).fill(-1);dpv[0]=0;for(let j=1;j<=n;j++)for(let i=Math.max(0,j-12);i<j;i++){const sum=prefix[j]-prefix[i],diff=Math.abs(sum-target),over=Math.max(0,sum-target);let cost=diff*diff*5+(over>0?over*over*14:0);if(diff<.08)cost-=5.5;else if(diff<.26)cost-=2;if(sum<target*.45)cost+=5;if(j-i>9)cost+=(j-i-9)*1.8;if(i>0)cost+=boundaryBonus(i);if(j===n&&diff>.75)cost+=2.5;const v=dpv[i]+cost;if(v<dpv[j]){dpv[j]=v;prev[j]=i;}}const segs=[];let j=n;while(j>0&&prev[j]>=0){const i=prev[j];segs.push([i,j,prefix[j]-prefix[i]]);j=i;}if(j!==0)return{measures:[mus.map(v=>v.e)],exactRatio:0,score:-999,noteCount:mus.filter(v=>v.ir.kind==='note').length,totalBeat:prefix[n]};segs.reverse();const exact=segs.filter(s=>Math.abs(s[2]-target)<.08).length,near=segs.filter(s=>Math.abs(s[2]-target)<.26).length,confs=mus.map(v=>Number(v.ir.confidence)).filter(Number.isFinite),avgConfidence=confs.length?confs.reduce((a,b)=>a+b,0)/confs.length:0;return{measures:segs.map(([i,j])=>mus.slice(i,j).map(v=>v.e)),exactRatio:segs.length?exact/segs.length:0,nearRatio:segs.length?near/segs.length:0,score:exact*5+near*1.5-Math.max(0,segs.length-exact)*.35+avgConfidence*2-Math.max(0,dpv[n])*.03,noteCount:mus.filter(v=>v.ir.kind==='note').length,totalBeat:prefix[n],avgConfidence};}
function lineDecodeScore(fragment){let timeN=4,timeD=4;for(const ir of fragment)if(ir.kind==='attribute'&&ir.time?.num&&ir.time?.den){timeN=Number(ir.time.num);timeD=Number(ir.time.den);break;}const p=partitionLineByBeat(fragment,timeN,timeD),unparseable=fragment.filter(v=>v.kind==='unparseable').length;return p.score+p.exactRatio*8-Math.min(8,unparseable*1.2)+Math.min(3,p.noteCount*.08);}
function toStateBeat(lines,filename){let timeN=4,timeD=4,keyLabel='',measures=[],noteCount=0,allExact=0,allMeasure=0;const refs=[],conf=[];for(const line of lines){for(const ir of line.fragment){if(Number.isFinite(ir.confidence))conf.push(ir.confidence);if(ir.kind==='attribute'){if(ir.time?.num&&ir.time?.den){timeN=Number(ir.time.num);timeD=Number(ir.time.den);}if(Number.isFinite(ir.keyFifths)&&Number(ir.keyFifths)===0)keyLabel='C';}}const part=partitionLineByBeat(line.fragment,timeN,timeD);measures.push(...part.measures);allMeasure+=part.measures.length;allExact+=Math.round(part.exactRatio*part.measures.length);noteCount+=part.noteCount;for(const v of musicalEvents(line.fragment))refs.push({system:line.system,x:v.x,event:v.e});}const base=typeof W.fileBaseName==='function'?W.fileBaseName(filename):String(filename||'').replace(/\.[^.]+$/,'');return{state:{...W.emptyState(),title:base||'가져온 악보',pageOrientation:'landscape',timeN,timeD,keyLabel,measures},refs,noteCount,avgConfidence:conf.length?conf.reduce((a,b)=>a+b,0)/conf.length:0,segmentation:'beat-dp',dpExactRatio:allMeasure?allExact/allMeasure:0};}
function toStateModel(lines,filename){
  let timeN=4,timeD=4,keyLabel='',current=[],measures=[],noteCount=0;const refs=[],conf=[];
  for(const line of lines){for(const ir of line.fragment){if(Number.isFinite(ir.confidence))conf.push(ir.confidence);if(ir.kind==='attribute'){if(ir.time?.num&&ir.time?.den){timeN=Number(ir.time.num);timeD=Number(ir.time.den);}if(Number.isFinite(ir.keyFifths)&&Number(ir.keyFifths)===0)keyLabel='C';continue;}if(ir.kind==='barline'){if(current.length){measures.push(current);current=[];}continue;}const e=eventFromIr(ir);if(!e)continue;current.push(e);if(ir.kind==='note')noteCount++;const b=ir.src?.bbox;if(b)refs.push({system:line.system,x:b[0]+b[2]/2,event:e});}if(current.length){measures.push(current);current=[];}}
  measures=measures.filter(m=>m?.length);const base=typeof W.fileBaseName==='function'?W.fileBaseName(filename):String(filename||'').replace(/\.[^.]+$/,'');
  return{state:{...W.emptyState(),title:base||'가져온 악보',pageOrientation:'landscape',timeN,timeD,keyLabel,measures},refs,noteCount,avgConfidence:conf.length?conf.reduce((a,b)=>a+b,0)/conf.length:0};
}

function pxGray(gray,w,h,x,y){
  x=Math.max(0,Math.min(w-1,Math.round(x)));y=Math.max(0,Math.min(h-1,Math.round(y)));
  return gray[y*w+x];
}
function pageGray(gray,w,h,x,y){
  x=Math.max(0,Math.min(w-1,Math.round(x)));y=Math.max(0,Math.min(h-1,Math.round(y)));
  return gray[y*w+x];
}
function longestVerticalRunPage(gray,w,h,x,y0,y1,thr=.843){
  let best=0,cur=0;
  for(let y=Math.max(0,Math.round(y0));y<=Math.min(h-1,Math.round(y1));y++){
    if(pageGray(gray,w,h,x,y)<thr){cur++;if(cur>best)best=cur;}else cur=0;
  }
  return best;
}
function horizontalRunThrough(gray,w,h,x,y,thr=.863,maxRad=200){
  const xi=Math.round(x),yi=Math.round(y);if(pageGray(gray,w,h,xi,yi)>=thr)return 0;
  let l=xi,r=xi;
  while(l>0&&xi-l<maxRad&&pageGray(gray,w,h,l-1,yi)<thr)l--;
  while(r<w-1&&r-xi<maxRad&&pageGray(gray,w,h,r+1,yi)<thr)r++;
  return r-l+1;
}
function beamAboveRun(gray,w,h,staffTop,sp,x){
  let best=0;
  for(let i=0;i<13;i++){
    const off=-2+i*((2-.45)/12),run=horizontalRunThrough(gray,w,h,x,staffTop+off*sp,.863,200);
    if(run>best)best=run;
  }
  return best;
}
function visualBarCandidates(gray,w,h,line){
  const b=line.input.box,sp=Number(b.lineSpacing)||10;
  const staffTop=(Number(b.y)||0)+(Number(b.padUp)||0),staffBottom=staffTop+4*sp;
  const x0=Math.max(0,Math.floor(Number(b.x)||0)),x1=Math.min(w-1,Math.ceil((Number(b.x)||0)+(Number(b.w)||0)));
  const y0=Math.max(0,Math.round(staffTop-sp*.30)),y1=Math.min(h-1,Math.round(staffBottom+sp*.30));
  const dark=.843,need=(y1-y0+1)*.80,raw=[];
  for(let x=x0;x<=x1;x++){
    let best=0,run=0;
    for(let y=y0;y<=y1;y++){if(pageGray(gray,w,h,x,y)<dark){run++;if(run>best)best=run;}else run=0;}
    if(best>=need)raw.push(x);
  }
  const groups=[];
  if(raw.length){let a=raw[0],z=a;for(let i=1;i<raw.length;i++){const x=raw[i];if(x-z<=2)z=x;else{groups.push([a,z]);a=z=x;}}groups.push([a,z]);}
  const staffYs=[0,1,2,3,4].map(k=>staffTop+k*sp),rad=Math.max(6,Math.round(sp*1.30)),out=[];
  for(const [a,z] of groups){
    const x=(a+z)/2,xi=Math.round(x);let sideN=0,sideD=0;
    for(let y=y0;y<=y1;y++){
      if(staffYs.some(sy=>Math.abs(y-sy)<=2.3))continue;
      for(let xx=Math.max(x0,xi-rad);xx<=Math.min(x1,xi+rad);xx++){
        if(Math.abs(xx-xi)<=3)continue;
        sideD++;if(pageGray(gray,w,h,xx,y)<dark)sideN++;
      }
    }
    const side=sideD?sideN/sideD:1;
    out.push({x,side,width:z-a+1,sp,x0,x1});
  }
  return out;
}
function printedAccidentalProbe(gray,w,h,staff,x,note){
  if(!staff)return null;
  const base=String(note||'').replace(/^높은/,'').replace(/[#♭]/g,'');
  const degree={도:-2,레:-1,미:0,파:1,솔:2,라:3,시:4}[base];
  if(!Number.isFinite(degree))return null;
  const sp=staff.spacing,dy=degree+(String(note||'').startsWith('높은')?7:0),cy=staff.lines[4]-dy*sp/2;
  const pixel=(xx,yy)=>gray[Math.max(0,Math.min(h-1,yy))*w+Math.max(0,Math.min(w-1,xx))];
  const staffLine=yy=>staff.lines.some(l=>Math.abs(yy-l)<=1);
  let headX=null,headScore=-1;
  for(let cx=Math.round(x-5.7*sp);cx<=Math.round(x-.55*sp);cx++){
    if(cx<=3||cx>=w-4)continue;
    let score=0;
    for(let yy=Math.round(cy-sp*.38);yy<=Math.round(cy+sp*.38);yy++){
      if(yy<0||yy>=h||staffLine(yy))continue;
      for(let xx=cx-Math.round(sp*.48);xx<=cx+Math.round(sp*.48);xx++)if(pixel(xx,yy)<.70)score++;
    }
    if(score>headScore){headScore=score;headX=cx;}
  }
  if(headX===null)return null;
  const start=Math.max(0,Math.round(headX-3.5*sp)),end=Math.min(w-1,Math.round(headX-.85*sp)),counts=[];
  for(let xx=start;xx<=end;xx++){
    let ink=0;
    for(let yy=Math.round(cy-2.2*sp);yy<=Math.round(cy+2.2*sp);yy++){
      if(yy<0||yy>=h||staffLine(yy))continue;
      if(pixel(xx,yy)<.70)ink++;
    }
    counts.push({x:xx,n:ink});
  }
  const vertical=counts.filter(v=>v.n>=Math.max(6,sp*.85)),groups=[];
  for(const v of vertical){const last=groups.at(-1);if(!last||v.x-last.at(-1).x>1)groups.push([v]);else last.push(v);}
  return{headX,headScore,span:[start,end],total:counts.reduce((a,b)=>a+b.n,0),max:Math.max(0,...counts.map(v=>v.n)),groups:groups.map(g=>({from:g[0].x-headX,to:g.at(-1).x-headX,max:Math.max(...g.map(v=>v.n))}))};
}
function visualPitchProposals(staff,fragment){
  if(!staff)return[];
  const heads=scanConnectedHeads(staff);
  return musicalEvents(fragment).filter(v=>v.ir.kind==='note').map(v=>{
    const nearby=heads.map(h=>({h,delta:Math.abs(h.x-v.x)})).filter(o=>o.delta<staff.spacing*6).sort((a,b)=>a.delta-b.delta);
    const chosen=nearby[0];
    if(!chosen)return {x:Math.round(v.x),model:pitchName(v.ir.pitch),found:false};
    const p=scanPitchFromY(staff,chosen.h.x,chosen.h.y);
    const rhythm=scanRhythm(staff,{x:chosen.h.x,y:chosen.h.y});return {x:Math.round(v.x),model:pitchName(v.ir.pitch),proposal:p.note,cvX:Math.round(chosen.h.x),cvY:Math.round(chosen.h.y),delta:+chosen.delta.toFixed(1),gap:nearby[1]?+(nearby[1].delta-chosen.delta).toFixed(1):null,area:Math.round(chosen.h.area||0),cvAccidental:chosen.h.accidental||null,rhythm:{dur:rhythm.dur,dot:rhythm.dot,flag:rhythm.flag,beam:+rhythm.beam.toFixed(1),hollow:rhythm.hollow}};
  });
}
function modelNoteShapeDiagnostics(staff,fragment){
  if(!staff)return[];
  const degrees={C:0,D:1,E:2,F:3,G:4,A:5,B:6};
  return musicalEvents(fragment).filter(v=>v.ir.kind==='note').map(v=>{
    const p=v.ir.pitch,di=degrees[p?.step],oct=Number(p?.octave);
    if(!Number.isFinite(di)||!Number.isFinite(oct))return{x:Math.round(v.x),model:v.e.dur,skipped:true};
    const k=(oct-4)*7+di-2,y=staff.lines[4]-k*staff.spacing/2;
    const shape=scanRhythm(staff,{x:v.x,y});
    return{x:Math.round(v.x),k,model:v.e.dur,shape:shape.dur,dot:shape.dot,hollow:shape.hollow,beam:+shape.beam.toFixed(1)};
  });
}
function visualBarPlan(gray,w,h,lines){
  const rows=lines.map(line=>{
    const b=line.input.box||{},sp=Number(b.lineSpacing)||10,x0=Math.max(0,Number(b.x)||0),x1=Math.min(w-1,(Number(b.x)||0)+(Number(b.w)||0));
    let c=visualBarCandidates(gray,w,h,line);
    const found=c.filter(q=>q.x>x0+sp*6&&q.x<x1-sp*4&&q.side<=.12);
    // The old detector sometimes returned zero interior lines for a complete score.
    // Recover only from continuous ink in *all four* staff spaces; no equal-width guesses.
    if(found.length<2){
      const recovered=recoverFaintBarlines(gray,w,h,b);
      for(const q of recovered)if(!c.some(v=>Math.abs(v.x-q.x)<sp*.85))c.push(q);
    }
    const internal=c.filter(q=>q.x>x0+sp*6&&q.x<x1-sp*4);
    const strong=internal.filter(q=>q.side<=.04),moderate=internal.filter(q=>q.side<=.12),extended=internal.filter(q=>q.side<=.18);
    return{line,c,sp,x0,x1,strong,moderate,extended};
  });
  return planBarRows(rows);
}
const FIT_DURS=[.25,.5,.75,1,1.5,2,3,4];
function fitMeasureToBeat(items,left,right,targetQ=4){
  if(!items.length)return{events:[],correction:0,rawExact:false,ok:false};
  const n=items.length;if(n>16)return{events:items.map(v=>({...v.e})),correction:99,rawExact:false,ok:false};
  const orig=items.map(v=>Math.max(.25,Number(v.e?.dur)||1));
  const rawSum=orig.reduce((a,b)=>a+b,0),rawExact=Math.abs(rawSum-targetQ)<.08;
  const gaps=items.map((v,i)=>Math.max(1,(i+1<n?items[i+1].x:right)-v.x)),gapSum=gaps.reduce((a,b)=>a+b,0)||1;
  const pref=gaps.map(g=>Math.max(.25,targetQ*g/gapSum));
  const unit=.25,targetU=Math.round(targetQ/unit),dp=Array.from({length:n+1},()=>Array(targetU+1).fill(Infinity)),prev=Array.from({length:n+1},()=>Array(targetU+1).fill(null));
  dp[0][0]=0;
  for(let i=0;i<n;i++)for(let u=0;u<=targetU;u++)if(Number.isFinite(dp[i][u])){
    for(const d of FIT_DURS){
      const du=Math.round(d/unit),nu=u+du;if(nu>targetU)continue;
      const leftN=n-i-1;if(nu+leftN>targetU||nu+leftN*16<targetU)continue;
      const ro=orig[i],rp=pref[i],log=Math.log2(d/ro),space=(d-rp)/Math.max(.5,rp);
      let cost=log*log*2.6+space*space*.75+Math.abs(d-ro)*.12;
      if(Math.abs(d-ro)<.01)cost-=.32;
      if(d===4&&n>1)cost+=4;
      if(Number.isFinite(items[i].opticalDur)&&Math.abs(d-items[i].opticalDur)>.01)cost+=8;
      // The notation decoder's dotted-quarter (1.5 beats) is stronger evidence
      // than a horizontal-space fit; preserving its dot prevents false quartering.
      if(Math.abs(ro-1.5)<.01&&d<1.5)cost+=2.8;
      // Three-quarter-beat durations need direct decoded support, not spacing alone.
      if(Math.abs(d-.75)<.01&&Math.abs(ro-.75)>.01)cost+=1.0;

      const nv=dp[i][u]+cost;if(nv<dp[i+1][nu]){dp[i+1][nu]=nv;prev[i+1][nu]=[u,d];}
    }
  }
  if(!Number.isFinite(dp[n][targetU]))return{events:items.map(v=>({...v.e})),correction:99,rawExact,ok:false};
  const ds=Array(n);let u=targetU;
  for(let i=n;i>0;i--){const p=prev[i][u];if(!p)return{events:items.map(v=>({...v.e})),correction:99,rawExact,ok:false};ds[i-1]=p[1];u=p[0];}
  const correction=ds.reduce((a,d,i)=>a+Math.abs(d-orig[i]),0)/n;
  return{events:items.map((v,i)=>({...v.e,dur:ds[i]})),correction,rawExact,ok:true};
}
function toStateVisual(lines,filename,gray,w,h,threshold,cvStaffs=[]){
  let timeN=4,timeD=4,keyLabel='',measures=[],noteCount=0,rawExact=0,fitCount=0,correctionSum=0;const refs=[],conf=[];
  const opticalDebug=[];
  const plan=visualBarPlan(gray,w,h,lines);
  for(let li=0;li<lines.length;li++){
    const line=lines[li];
    for(const ir of line.fragment){
      if(Number.isFinite(ir.confidence))conf.push(ir.confidence);
      if(ir.kind==='attribute'){if(ir.time?.num&&ir.time?.den){timeN=Number(ir.time.num);timeD=Number(ir.time.den);}if(Number.isFinite(ir.keyFifths)&&Number(ir.keyFifths)===0)keyLabel='C';}
    }
    const bars=plan.plans[li]?.bars||[],targetQ=(Number(timeN)||4)*4/(Number(timeD)||4);
    // A thick barline can be misread as a rest. A rest is a symbol within a
    // measure, never coincident with a confidently identified printed barline.
    const sp=Number(line.input.box?.lineSpacing)||10;
    const votes=visualPitchProposals(cvStaffs[li],line.fragment);const hollow= cvStaffs[li]?scanHollowHeads(cvStaffs[li]):[];let noteIndex=0;
    const musical=line.fragment.filter(ir=>ir.kind==='note'||ir.kind==='rest').map(ir=>{
      const e=eventFromIr(ir),q=ir.src?.bbox;let opticalDur=null,visualEvidence=null;
      if(e&&ir.kind==='note'){
        const vote=votes[noteIndex++];visualEvidence=vote;
        // When the model claims a dotted quarter but the matching physical
        // notehead has an undotted quarter stem, retain optical rhythm evidence.
        if(Math.abs(e.dur-1.5)<.01&&vote?.rhythm?.dot===false&&
           vote.rhythm.dur===1&&vote.proposal===e.note&&
           vote.cvX<vote.x&&vote.delta<=sp*4.5&&
           (vote.gap===null||vote.gap>=sp*.65)){opticalDebug.push({line:li,x:Math.round(vote.x),from:e.dur,to:1,model:e.note});e.dur=1;opticalDur=1;}
        // An independent notehead at treble C5 can disambiguate C4/C5 if the
        // decoded letter agrees; do not overwrite altered or different notes.
        if(vote?.proposal?.startsWith('높은')&&!e.note.startsWith('높은')&&vote.proposal.slice(2)===e.note&&
           vote.delta<=sp*6&&vote.cvX<vote.x&&(vote.gap===null||vote.gap>=sp*.65))e.note=vote.proposal;
      }
      return e&&q?{ir,e,x:q[0]+q[2]/2,opticalDur,visualEvidence}:null;
    })
      .filter(v=>v&&(v.ir.kind!=='rest'||!bars.slice(1,-1).some(x=>Math.abs(x-v.x)<=sp*.85)))
      .sort((a,b)=>a.x-b.x);
    noteCount+=musical.filter(v=>v.ir.kind==='note').length;
    if(bars.length>=2){
      for(let i=0;i<bars.length-1;i++){
        const left=bars[i],right=bars[i+1],items=musical.filter(v=>v.x>left&&v.x<right);
        const rawBeat=items.reduce((sum,v)=>sum+v.e.dur,0);
        if(items.length>=3&&Math.abs(targetQ-rawBeat-.5)<.08){
          const unflagged=items.filter(v=>Math.abs(v.e.dur-.5)<.01&&
            v.visualEvidence?.rhythm?.flag===0&&v.visualEvidence.rhythm.beam<=3&&
            v.visualEvidence.delta<=sp*4.5&&v.visualEvidence.cvX<v.x&&
            (v.visualEvidence.gap===null||v.visualEvidence.gap>=sp*.65));
          if(unflagged.length===1){
            unflagged[0].e.dur=1;unflagged[0].opticalDur=1;
            opticalDebug.push({line:li,bar:i,x:Math.round(unflagged[0].x),reason:'isolated-eighth-without-flag-and-half-beat-deficit'});
          }
        }
        // Independently inspect printed accidental symbols before a notehead.
        // A no-sharps/no-flats key signature often emits no key attribute at all;
        // treat an absent key label as visually unconfirmed, rather than disabling
        // all explicit accidental corrections. Skip only a positively detected
        // non-C key until its key signature is independently parsed.
        if((keyLabel===''||keyLabel==='C')&&cvStaffs[li]){
          let priorFlat=false;
          for(const v of items){
            if(v.ir.kind!=='note')continue;
            const probe=printedAccidentalProbe(gray,w,h,cvStaffs[li],v.x,v.e.note);
            if(v.e.note.endsWith('♭')&&probe?.total>=35&&probe.max<=9&&
               probe.groups.length===0&&['도','레','파','솔','라'].includes(v.e.note.replace('♭',''))){
              const corrected=v.e.note.replace('♭','#');
              opticalDebug.push({line:li,bar:i,x:Math.round(v.x),reason:'printed-sharp-instead-of-model-flat',from:v.e.note,to:corrected,total:probe.total,max:probe.max});
              v.e.note=corrected;
            }else if(v.e.note==='시♭'){
              if((!probe||probe.groups.length===0||probe.total<9)&&!priorFlat){
                opticalDebug.push({line:li,bar:i,x:Math.round(v.x),reason:'unprinted-B-flat',total:probe.total});
                v.e.note='시';
              }else priorFlat=true;
            }else if(v.e.note==='파'&&probe?.total>=35&&probe.max<=9){
              opticalDebug.push({line:li,bar:i,x:Math.round(v.x),reason:'printed-sharp-before-F',total:probe.total,max:probe.max});
              v.e.note='파#';
            }
          }
        }
        const longNotes=items.filter(v=>v.ir.kind==='note'&&v.e.dur>=2);
        const firstNote=items.find(v=>v.ir.kind==='note');
        if(longNotes.length===1&&longNotes[0]===firstNote){
          const candidates=hollow.filter(h=>h.x>left+sp*.6&&h.x<right-sp*.8);
          const strong=candidates.filter(h=>h.ring>=8);
          const matched=strong.length===1?strong[0]:(items.length===1&&strong.length===0&&candidates.length===1?candidates[0]:null);
          if(matched){
            const index=2+matched.k,steps=['C','D','E','F','G','A','B'],degree=((index%7)+7)%7;
            const octave=4+Math.floor(index/7),visual=pitchName({step:steps[degree],octave,alter:0});
            if(visual)longNotes[0].e.note=visual;
          }
        }
        const fit=fitMeasureToBeat(items,left,right,targetQ);
        opticalDebug.push({line:li,bar:i,original:items.map(v=>v.e.dur),locks:items.map(v=>v.opticalDur),fitted:fit.events.map(v=>v.dur)});
        measures.push(fit.events);if(fit.rawExact)rawExact++;if(fit.ok){fitCount++;correctionSum+=fit.correction;}
      }
    }else measures.push(musical.map(v=>v.e));
    for(const v of musical)refs.push({system:line.system,x:v.x,event:v.e});
  }
  const base=typeof W.fileBaseName==='function'?W.fileBaseName(filename):String(filename||'').replace(/\.[^.]+$/,'');
  return{state:{...W.emptyState(),title:base||'가져온 악보',pageOrientation:'landscape',timeN,timeD,keyLabel,measures},refs,noteCount,avgConfidence:conf.length?conf.reduce((a,b)=>a+b,0)/conf.length:0,segmentation:'visual-fit',barGeometry:{perLine:plan.perLine,modalInternalBars:plan.modalInternalBars,support:plan.support,lines:plan.plans.length,measures:plan.measures},rawExactRatio:measures.length?rawExact/measures.length:0,correctionAvg:fitCount?correctionSum/fitCount:99,opticalDebug};
}
function recoverEmptyVisualMeasure(visual,model,beat,lines,staffs,gray,w,h){
  const vm=visual.state.measures,mm=model.state.measures,bm=beat.state.measures;
  if(!vm.some(m=>!m.length)||mm.length!==vm.length||bm.length!==vm.length)return null;
  if(measureQa(model.state).exactRatio!==1||measureQa(beat.state).exactRatio!==1)return null;
  const signature=ms=>JSON.stringify(ms.map(m=>m.map(e=>[e.note,e.dur])));
  if(signature(mm)!==signature(bm)||model.noteCount!==visual.noteCount||beat.noteCount!==model.noteCount)return null;
  if(model.state.timeN!==beat.state.timeN||model.state.timeD!==beat.state.timeD)return null;
  let offset=0;
  for(let i=0;i<lines.length;i++){
    const staff=staffs[i],line=lines[i],n=visual.barGeometry?.perLine?.[i];
    if(!staff||!n)return null;
    const mus=musicalEvents(line.fragment);
    const heads=scanConnectedHeads(staff).sort((a,b)=>a.x-b.x);
    // Match only monophonic rows with exactly the same number of physical heads.
    if(mus.some(v=>v.ir.kind!=='note')||heads.length!==mus.length)return null;
    const rowMeasures=mm.slice(offset,offset+n);
    if(rowMeasures.length!==n||rowMeasures.reduce((a,m)=>a+m.length,0)!==mus.length)return null;
    const sp=staff.spacing,ink=[...visualBarCandidates(gray,w,h,line).filter(v=>v.side<=.12),...recoverFaintBarlines(gray,w,h,line.input.box)];
    let j=0;
    for(const m of rowMeasures.slice(0,-1)){
      j+=m.length;
      if(!heads[j-1]||!heads[j]||!ink.some(v=>v.x>heads[j-1].x+sp*.7&&v.x<heads[j].x-sp*.3))return null;
    }
    offset+=n;
  }
  if(offset!==mm.length)return null;
  return {...model,segmentation:'model',barGeometry:visual.barGeometry,emptyVisualRecovered:true};
}
// Never silently discard a measure when both decoder segmentation and
// beat partition agree on a larger, fully balanced score.
function hasLostMeasureConsensus(built,model,beat){
  const count=b=>b.state.measures.length;
  return count(built)<count(model)&&count(model)===count(beat)&&
    model.noteCount===beat.noteCount&&built.noteCount===model.noteCount&&
    model.state.timeN===beat.state.timeN&&model.state.timeD===beat.state.timeD&&
    measureQa(model.state).exactRatio===1&&measureQa(beat.state).exactRatio===1&&
    JSON.stringify(model.state.measures.map(m=>m.map(e=>[e.note,e.dur])))===
    JSON.stringify(beat.state.measures.map(m=>m.map(e=>[e.note,e.dur])));
}
// Recover missing geometry measures only with exact decoder agreement and
// corroborating physical boundaries. Use per-row counts, not a global mode.
function recoverLostVisualMeasures(visual,model,beat,lines,staffs,gray,w,h){
  const oversegmented=visual.state.measures.length>model.state.measures.length&&visual.state.measures.some(m=>!m.length);
  const empty=visual.state.measures.some(m=>!m.length)&&(visual.state.measures.length===model.state.measures.length||oversegmented)&&
    model.state.measures.length===beat.state.measures.length&&visual.noteCount===model.noteCount&&model.noteCount===beat.noteCount&&
    model.state.timeN===beat.state.timeN&&model.state.timeD===beat.state.timeD&&
    measureQa(model.state).exactRatio===1&&measureQa(beat.state).exactRatio===1&&
    JSON.stringify(model.state.measures.map(m=>m.map(e=>[e.note,e.dur])))===JSON.stringify(beat.state.measures.map(m=>m.map(e=>[e.note,e.dur])));
  if(!empty&&!hasLostMeasureConsensus(visual,model,beat))return null;
  const mm=model.state.measures,perLine=[],boundaryProof=[];
  let offset=0;
  for(let i=0;i<lines.length;i++){
    const line=lines[i],staff=staffs[i];
    if(!staff)return null;
    const mus=musicalEvents(line.fragment);
    if(!mus.length||mus.some(v=>!['note','rest'].includes(v.ir.kind)))return null;
    const heads=scanConnectedHeads(staff).sort((a,b)=>a.x-b.x);
    // A key-signature mark can be a false head before the first note.
    // Allow only one extra leading mark and only with a large gap.
    if(heads.length===mus.length+1&&heads[1].x-heads[0].x>=staff.spacing*1.3&&mus[0].x-heads[0].x>=staff.spacing*3)heads.shift();
    if(heads.length!==mus.length)return null;
    // A rest must correspond to a physical symbol at the decoded position.
    // Do not infer a missing rest from a beat deficit.
    for(let k=0;k<mus.length;k++){
      if(mus[k].ir.kind==='rest'&&Math.abs(mus[k].x-heads[k].x)>staff.spacing*1.4)return null;
    }
    let count=0,used=0;
    while(offset+count<mm.length&&used<mus.length){used+=mm[offset+count].length;count++;}
    if(used!==mus.length||!count)return null;
    const sp=staff.spacing;
    const ink=[...visualBarCandidates(gray,w,h,line).filter(v=>v.side<=.12),...recoverFaintBarlines(gray,w,h,line.input.box)];
    let j=0;const proof=[];
    for(const m of mm.slice(offset,offset+count-1)){
      j+=m.length;
      const x0=heads[j-1].x,x1=heads[j].x;
      const found=ink.filter(v=>v.x>x0+sp*.7&&v.x<x1-sp*.3);
      if(!found.length)return null;
      proof.push(found.sort((a,b)=>Math.abs(a.x-(x0+x1)/2)-Math.abs(b.x-(x0+x1)/2))[0].x);
    }
    if(oversegmented){
      // All additional vertical marks must coincide with a note stem, or
      // lie outside the musical interior. A real unexplained bar is fatal.
      const extras=visualBarCandidates(gray,w,h,line).filter(v=>v.side<=.12&&v.x>heads[0].x&&v.x<heads.at(-1).x);
      if(extras.some(v=>!proof.some(x=>Math.abs(x-v.x)<sp*.45)&&!heads.some(h=>Math.abs(h.x-v.x)<sp*.85)))return null;
    }
    perLine.push(count);boundaryProof.push(proof);offset+=count;
  }
  if(offset!==mm.length)return null;
  return {...model,segmentation:'model',barGeometry:{perLine,measures:mm.length,lines:lines.length},lostVisualRecovered:true,boundaryProof};
}
function recoverPrintedPickup(model,hybrid,visual){
  if(!model||!hybrid||!visual)return null;
  const q=measureQa(model.state),h=measureQa(hybrid.state),m=model.state.measures;
  const sig=v=>JSON.stringify(v.state.measures.map(a=>a.map(e=>[e.note,e.dur])));
  if(m.length<3||q.over||h.over||q.sums[0]<=0||q.sums[0]>=q.target||q.sums.slice(1).some(v=>Math.abs(v-q.target)>.01))return null;
  if(model.noteCount!==hybrid.noteCount||model.noteCount!==visual.noteCount||sig(model)!==sig(hybrid))return null;
  if(model.state.timeN!==hybrid.state.timeN||model.state.timeD!==hybrid.state.timeD||m.length!==visual.state.measures.length)return null;
  const tail=v=>JSON.stringify(v.state.measures.slice(1).map(a=>a.map(e=>[e.note,e.dur])));
  if(tail(model)!==tail(visual)||model.avgConfidence<.70)return null;
  return {...model,segmentation:'printed-pickup',pickupBeats:q.sums[0]};
}
// Long, continuous page-frame edges can falsely join separate staves.
// Remove only border stripes in the outer 3% with >=85% continuous coverage.
function removePageFrame(canvas){
  const w=canvas.width,h=canvas.height,g=canvasGray(canvas),xs=Math.floor(w*.03),ys=Math.floor(h*.03);
  let left=-1,right=w,top=-1,bottom=h;
  const col=x=>{let n=0;for(let y=0;y<h;y++)if(g[y*w+x]<.8)n++;return n/h;};
  const row=y=>{let n=0;for(let x=0;x<w;x++)if(g[y*w+x]<.8)n++;return n/w;};
  for(let x=0;x<xs;x++)if(col(x)>.85)left=x;
  for(let x=w-1;x>=w-xs;x--)if(col(x)>.85)right=x;
  for(let y=0;y<ys;y++)if(row(y)>.85)top=y;
  for(let y=h-1;y>=h-ys;y--)if(row(y)>.85)bottom=y;
  if(left<0&&right===w&&top<0&&bottom===h)return canvas;
  const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.drawImage(canvas,0,0);ctx.fillStyle='#fff';
  if(left>=0)ctx.fillRect(0,0,left+3,h);
  if(right<w)ctx.fillRect(right-2,0,w-right+2,h);
  if(top>=0)ctx.fillRect(0,0,w,top+3);
  if(bottom<h)ctx.fillRect(0,bottom-2,w,h-bottom+2);
  return c;
}
// Correct a CV pitch disagreement on stemless whole notes only when
// two decoders agree and the printed dark oval is centred on that pitch.
function recoverWholeNotePitch(model,beat,hybrid,lines,staffs){
  if(!model||!beat||!hybrid||measureQa(model.state).exactRatio!==1||measureQa(beat.state).exactRatio!==1)return null;
  const sig=v=>JSON.stringify(v.state.measures.map(m=>m.map(e=>[e.note,e.dur])));
  if(sig(model)!==sig(beat)||model.noteCount!==hybrid.noteCount||model.state.measures.length!==hybrid.state.measures.length)return null;
  const mm=model.state.measures,hm=hybrid.state.measures;
  let differences=0;
  for(let i=0;i<mm.length;i++){
    if(mm[i].length!==hm[i].length)return null;
    for(let j=0;j<mm[i].length;j++){
      const a=mm[i][j],b=hm[i][j];
      if(a.dur!==b.dur)return null;
      if(a.note!==b.note){if(a.dur!==4||a.note==='쉼'||b.note==='쉼')return null;differences++;}
    }
  }
  if(!differences)return null;
  let mi=0;
  for(let i=0;i<lines.length;i++){
    const st=staffs[i],mus=musicalEvents(lines[i].fragment);
    if(!st||!mus.length||mus.some(v=>v.ir.kind!=='note'))return null;
    const heads=scanConnectedHeads(st).sort((a,b)=>a.x-b.x);
    if(heads.length!==mus.length)return null;
    const ss=st.spacing,degree={C:0,D:1,E:2,F:3,G:4,A:5,B:6},ovals=scanHollowHeads(st);
    for(let j=0;j<mus.length;j++){
      const v=mus[j],h=heads[j],p=v.ir.pitch;
      if(v.e.dur!==4)continue;
      if(!p||!Number.isFinite(degree[p.step])||p.alter)return null;
      const k=(p.octave-4)*7+degree[p.step]-2,y=st.lines[4]-k*ss/2;
      if(y<st.lines[0]+ss*.25||y>st.lines[4]-ss*.25)return null;
      // Whole-note ring evidence independent of the token bounding box.
      let sum=0,sy=0;
      for(let yy=Math.round(st.lines[0]-ss*.2);yy<=st.lines[4]+ss*.2;yy++){
        if(st.lines.some(l=>Math.abs(yy-l)<=1.15))continue;
        for(let xx=Math.round(h.x-ss*1.55);xx<=h.x+ss*1.55;xx++){
          if(W.omrGrayAt(st.img,xx,yy)<145){sum++;sy+=yy;}
        }
      }
      if(sum<ss*ss*.12||Math.abs(sy/sum-y)>ss*.32)return null;
      const form=scanRhythm(st,{x:h.x,y});
      const oval=ovals.filter(v=>Math.abs(v.x-h.x)<=ss*1.4&&Math.abs(v.k-k)<=.01&&v.ring>=8);
      const ringVerified=(form.dur===4&&form.hollow&&!form.stem)||oval.length>0;
      if(!ringVerified)return null;
      mi++;
    }
  }
  return mi>=differences?{...model,segmentation:'model',wholePitchRecovered:true}:null;
}
// Preserve an independently supported printed pickup. Require every note,
// duration and internal boundary to have source-pixel evidence.
function recoverOpticalPickup(model,visual,lines,staffs,gray,w,h){
  const m=model.state.measures,q=measureQa(model.state),vq=measureQa(visual.state);
  if(model.state.timeN!==3||model.state.timeD!==4||lines.length<3||lines.length!==staffs.length||
    m.length<=visual.state.measures.length||model.noteCount!==visual.noteCount||
    model.avgConfidence<.82||q.over||q.sums[0]<=0||q.sums[0]>=q.target||
    q.sums.slice(1).some(n=>Math.abs(n-q.target)>.01))return null;
  const keys=lines.map(l=>l.fragment.find(v=>v.kind==='attribute'&&Number.isInteger(v.keyFifths)&&v.confidence>=.90)?.keyFifths);
  if(keys.some(n=>n===undefined||n!==keys[0])||Math.abs(keys[0])>7)return null;
  const key=keys[0],sharp=['F','C','G','D','A','E','B'],flat=['B','E','A','D','G','C','F'];
  const keyLabel=key>=0?['C','G','D','A','E','B','F#','C#'][key]:['C','F','B♭','E♭','A♭','D♭','G♭','C♭'][-key];
  const out=[],refs=[],proof=[];let offset=0,ties=0;
  for(let i=0;i<lines.length;i++){
    const st=staffs[i],sp=st.spacing,mu=musicalEvents(lines[i].fragment),heads=scanConnectedHeads(st).sort((a,b)=>a.x-b.x);
    const yFor=p=>st.lines[4]-((p.octave-4)*7+'CDEFGAB'.indexOf(p.step)-2)*sp/2;
    // A stray time-signature component may precede the pickup note.
    if(i===0&&heads.length===mu.length+1&&mu[0]?.ir.pitch&&
       heads[0].x<heads[1].x-sp*.8&&Math.abs(heads[0].y-yFor(mu[0].ir.pitch))>sp*.9&&
       Math.abs(heads[1].y-yFor(mu[0].ir.pitch))<sp*.6)heads.shift();
    if(!mu.length||heads.length!==mu.length)return null;
    let n=0,count=0;while(offset+count<m.length&&n<mu.length){n+=m[offset+count].length;count++;}
    if(n!==mu.length||!count)return null;
    const row=[],strict=visualBarCandidates(gray,w,h,lines[i]).filter(v=>v.side<=.12);
    for(let j=0;j<mu.length;j++){
      const v=mu[j],h=heads[j],e={...v.e};
      if(v.ir.kind==='rest'){
        if(e.dur!==1||Number(v.ir.confidence)<.78)return null;
        let rx=null;
        for(let dx=-Math.ceil(sp*2);dx<=Math.ceil(sp*.6);dx++){
          const x=h.x+dx,form=scanRhythm(st,{x,y:st.lines[2],isRest:true,restX:x});
          if(form.dur===1){rx=x;break;}
        }
        if(rx===null)return null;
        row.push({x:rx,y:st.lines[2],e,rest:true});continue;
      }
      const p=v.ir.pitch;if(!p||p.octave<4||p.octave>5||h.synthetic||!'CDEFGAB'.includes(p.step))return null;
      const y=yFor(p);if(Math.abs(h.y-y)>sp*.60)return null;
      let verified=false;
      for(let dx=-Math.ceil(sp*.72);dx<=Math.ceil(sp*.72);dx++){
        const x=h.x+dx,f=scanRhythm(st,{x,y});
        if(f.dur!==e.dur||!f.stem)continue;
        let dark=0,total=0;
        for(let yy=Math.round(y-sp*.38);yy<=y+sp*.38;yy++){
          if(st.lines.some(l=>Math.abs(yy-l)<=1.2))continue;
          for(let xx=Math.round(x-sp*.60);xx<=x+sp*.60;xx++){total++;if(W.omrGrayAt(st.img,xx,yy)<160)dark++;}
        }
        if(total&&dark/total>=.16){verified=true;break;}
      }
      if(!verified)return null;
      // Never erase an ambiguous printed accidental in this path.
      const expected=key>0&&sharp.slice(0,key).includes(p.step)?1:key<0&&flat.slice(0,-key).includes(p.step)?-1:0;
      if(p.alter&&p.alter!==expected){
        const bars=strict.filter(b=>b.x>=h.x-sp*2.5&&b.x<=h.x-sp*.85);
        if(bars.length!==1||Number(v.ir.confidence)>.60)return null;
        let ink=0,total=0;
        for(let yy=Math.round(y-sp*1.4);yy<=y+sp*1.4;yy++){
          if(st.lines.some(l=>Math.abs(l-yy)<=1.6))continue;
          for(let xx=Math.round(h.x-sp*2.5);xx<=h.x-sp*.85;xx++){
            if(Math.abs(xx-bars[0].x)<=sp*.16)continue;
            total++;if(W.omrGrayAt(st.img,xx,yy)<160)ink++;
          }
        }
        if(total<sp*sp*.6||ink/total>.035)return null;
        e.note=e.note.replace(/[#♭]/g,'')+(expected===1?'#':expected===-1?'♭':'');
        proof.push({row:i,note:j,blankAccidentalArea:true,inkRatio:ink/total});
      }
      if(expected&&!p.alter)e.note+=expected===1?'#':'♭';
      row.push({x:h.x,y,e});
    }
    const bars=[];let off=0;
    for(const measure of m.slice(offset,offset+count-1)){
      off+=measure.length;
      const a=row[off-1].x,b=row[off].x,found=strict.filter(v=>v.x>a+sp*.85&&v.x<b-sp*.85);
      if(found.length!==1)return null;bars.push(found[0].x);
    }
    // Unexplained printed boundaries are not discarded.
    if(strict.some(v=>v.x>row[0].x&&v.x<row.at(-1).x&&
      !bars.some(x=>Math.abs(x-v.x)<sp*.25)&&!row.some(h=>Math.abs(h.x-v.x)<=sp*.85)))return null;
    // A genuine tie must have a continuous off-staff arc, not merely equal pitches.
    for(let j=0;j<row.length-1;j++){
      const a=row[j],b=row[j+1];
      if(a.rest||b.rest||a.e.note!==b.e.note||a.e.dur<2||b.e.dur<2||
         !bars.some(x=>x>a.x&&x<b.x)||b.x-a.x<sp*5)continue;
      let best=0;
      for(const side of [-1,1])for(let amp=.8;amp<=3.1;amp+=.15)for(let base=.15;base<=.65;base+=.15){
        let hit=0,total=0;
        for(let k=2;k<=18;k++){
          const t=k/20,x=a.x+(b.x-a.x)*t,y=a.y+side*sp*(base+amp*4*t*(1-t));
          if(st.lines.some(v=>Math.abs(v-y)<1.8))continue;
          total++;let found=false;
          for(let dy=-2;dy<=2;dy++)if(!st.lines.some(v=>Math.abs(v-y-dy)<1.4)&&W.omrGrayAt(st.img,x,y+dy)<170)found=true;
          if(found)hit++;
        }
        if(total>=9)best=Math.max(best,hit/total);
      }
      if(best>=.83){a.e.tieStart=true;b.e.tieStop=true;ties++;}
      // A repeated long note across a bar with uncertain curved ink is not
      // silently labelled as tied; the optical proof remains in diagnostics.
      proof.push({row:i,from:j,tieCoverage:best});
    }
    off=0;
    for(const orig of m.slice(offset,offset+count)){
      out.push(row.slice(off,off+orig.length).map(v=>v.e));off+=orig.length;
    }
    row.forEach(v=>refs.push({system:i,x:v.x,event:v.e}));offset+=count;
    proof.push({row:i,bars,events:row.length});
  }
  if(offset!==m.length)return null;
  return {...model,state:{...model.state,keyLabel,measures:out},refs,segmentation:'optical-pickup',pickupBeats:q.sums[0],opticalPickupProof:proof,ties};
}
function hasPaddedPickup(built,model,lines,staffs,gray,w,h){
  if(built.segmentation!=='visual-fit'||built.state.measures.length>=model.state.measures.length||model.noteCount!==built.noteCount)return false;
  const q=measureQa(model.state),bq=measureQa(built.state);
  if(q.sums[0]<=0||q.sums[0]>=q.target||bq.sums[0]!==q.target||q.exactRatio<.70)return false;
  const a=model.state.measures[0],b=built.state.measures[0],st=staffs[0];
  if(!st||a.length!==b.length||a.some((e,i)=>e.note!==b[i].note)||a.length!==1)return false;
  const mu=musicalEvents(lines[0].fragment),heads=scanConnectedHeads(st).sort((a,b)=>a.x-b.x);
  const shift=heads.length===mu.length+1?1:0;
  if(heads.length!==mu.length+shift||heads.length<shift+2)return false;
  const x0=heads[shift].x,x1=heads[shift+1].x,sp=st.spacing;
  return visualBarCandidates(gray,w,h,lines[0]).some(v=>v.side<=.12&&v.x>x0+sp*.65&&v.x<x1-sp*.65);
}
// Large printed staves: verify model pitches against the actual notehead
// and isolated stems rather than treating thick staff lines as beams.
function recoverLargePlainStaff(model,visual,beat,lines,staffs,gray,w,h){
 if(model.state.timeN!==4||model.state.timeD!==4||model.state.keyLabel&&model.state.keyLabel!=='C'||lines.length<2||staffs.length!==lines.length||
    model.state.measures.length!==beat.state.measures.length||model.state.measures.length<=visual.state.measures.length||
    model.noteCount!==beat.noteCount||model.avgConfidence<.80)return null;
 const measures=[],refs=[],proof=[];
 for(let i=0;i<lines.length;i++){
  const st=staffs[i],sp=st.spacing,mu=musicalEvents(lines[i].fragment),row=[];
  if(sp<18||!mu.length||mu.some(v=>v.ir.pitch?.alter))return null;
  const px=(x,y)=>W.omrGrayAt(st.img,x,y)<145,staffLine=y=>st.lines.some(l=>Math.abs(y-l)<=sp*.12);
  const density=(x,y,r)=>{let n=0,d=0;for(let yy=Math.round(y-sp*r);yy<=y+sp*r;yy++){if(staffLine(yy))continue;for(let xx=Math.round(x-sp*r);xx<=x+sp*r;xx++){d++;if(px(xx,yy))n++;}}return d?n/d:0;};
  const stem=(x,y)=>{let best={len:0};for(let xx=Math.round(x-sp*.75);xx<=x+sp*.75;xx++)for(const side of [-1,1]){
   let run=0,start=0;for(let d=Math.round(sp*.5);d<=sp*4.2;d++){
    if(px(xx,y+side*d)){if(!run)start=d;run++;if(run>best.len)best={len:run,x:xx,tip:y+side*d,side,start};}else run=0;
   }
  }return best;};
  const rawBars=visualBarCandidates(gray,w,h,lines[i]).filter(v=>v.side<=.12&&v.x>mu[0].x&&v.x<mu.at(-1).x);
  for(let j=0;j<mu.length;j++){
   const v=mu[j],e={...v.e},p=v.ir.pitch;
   if(v.ir.kind==='rest'){
    if(e.dur!==1||v.ir.confidence<.90)return null;
    // Rest must have a visible compact non-stem mark centred within its own region.
    const x=v.x-sp*.5,y=st.lines[2];let dark=0,total=0;
    for(let yy=Math.round(y-sp*1.6);yy<=y+sp*1.6;yy++){if(staffLine(yy))continue;for(let xx=Math.round(x-sp*.6);xx<=x+sp*.6;xx++){total++;if(px(xx,yy))dark++;}}
    if(dark/total<.08||dark/total>.48)return null;
    row.push({x,e});continue;
   }
   if(!p||p.octave!==4||v.ir.confidence<.50||!'CDEFGAB'.includes(p.step))return null;
   const y=st.lines[4]-('CDEFGAB'.indexOf(p.step)-2)*sp/2;
   const x0=Math.max(v.x-sp*2.4,j?mu[j-1].x-sp*.3:st.x0+sp*4),x1=v.x+sp*.1;
   let best=null;
   for(let x=Math.round(x0);x<=x1;x++){
    const den=density(x,y,.36),stp=stem(x,y),score=den+Math.min(stp.len/sp,2)*.1;
    if(!best||score>best.score)best={x,den,stp,score};
   }
   if(!best||best.den<.32||best.stp.len/sp<2.3||best.stp.len/sp>3.7||best.stp.start>sp*.85)return null;
   const {x,den,stp}=best,centre=density(x,y,.18);
   // No filled note or half note may have an attached flag or beam.
   let tipInk=0,tipTotal=0;
   for(let yy=Math.round(stp.tip-sp*.3);yy<=stp.tip+sp*.3;yy++){if(staffLine(yy))continue;
    for(let xx=Math.round(stp.x-sp*1.2);xx<=stp.x+sp*1.2;xx++){if(Math.abs(xx-stp.x)<=sp*.2)continue;tipTotal++;if(px(xx,yy))tipInk++;}
   }
   if(!tipTotal||tipInk/tipTotal>.12)return null;
   // A strong dark centre supports a quarter note. A white centre and dark
   // ring support a half note only when the independent decoder also says half.
   if(den>=.78&&centre>=.78)e.dur=1;
   else if(e.dur===2&&den>=.32&&centre<=.35)e.dur=2;
   else return null;
   // No adjacent dot beyond the head: protect dotted notes.
   let dot=0,dn=0;
   for(let yy=Math.round(y-sp*.4);yy<=y+sp*.4;yy++){if(staffLine(yy))continue;for(let xx=Math.round(x+sp*.75);xx<=x+sp*1.18;xx++){dn++;if(px(xx,yy))dot++;}}
   if(dn&&dot/dn>.10)return null;
   row.push({x,e});proof.push({row:i,x,note:e.note,dur:e.dur,den,centre});
  }
  if(row.some((v,j)=>j&&v.x-row[j-1].x<sp*1.4))return null;
  // Only count a printed boundary in an empty gap, not a note stem.
  const bars=rawBars.filter(v=>!row.some(r=>Math.abs(r.x-v.x)<sp*.95));
  let current=[],bi=0;
  for(const r of row){
   while(bi<bars.length&&r.x>bars[bi].x){
    if(!current.length||current.reduce((a,e)=>a+e.dur,0)!==4)return null;
    measures.push(current);current=[];bi++;
   }
   current.push(r.e);refs.push({system:i,x:r.x,event:r.e});
  }
  if(bi!==bars.length||current.reduce((a,e)=>a+e.dur,0)!==4)return null;
  measures.push(current);
 }
 if(measures.length!==model.state.measures.length)return null;
 return {...model,state:{...model.state,keyLabel:'C',measures},refs,segmentation:'large-plain-staff',largePlainProof:proof,restCount:refs.filter(r=>r.event.note==='쉼').length};
}
function candidateScore(b){const q=measureQa(b.state),m=b.state.measures.length,dp=Number(b.dpExactRatio)||0;return q.exactRatio*100+dp*18-q.over*14+Math.min(25,m)*.35+(b.avgConfidence||0)*5;}
function measureQa(state){const target=Number(state.timeN)||4,scale=(Number(state.timeD)||4)/4,sums=(state.measures||[]).map(m=>m.reduce((a,e)=>a+(Number(e.dur)||0)*scale,0)),exact=sums.filter(v=>Math.abs(v-target)<.01).length,over=sums.filter(v=>v>target+.01).length;return{target,sums,exactRatio:sums.length?exact/sums.length:0,over};}
function filterMainInputs(pre,pageWidth){const all=pre.inputs||[];if(!all.length)return[];const maxW=Math.max(...all.map(v=>v.box?.w||0));let main=all.filter(v=>(v.box?.w||0)>=Math.max(pageWidth*.48,maxW*.60));if(!main.length)main=all.filter(v=>(v.box?.w||0)>=maxW*.72);main.sort((a,b)=>(a.box?.y||0)-(b.box?.y||0)||(a.box?.x||0)-(b.box?.x||0));const seen=new Map(),out=[];for(const input of main){const b=input.box,sys=b?.system,prev=seen.get(sys),top=b.y+(b.padUp||0);if(prev&&top-(prev.y+(prev.padUp||0))<Math.max(b.lineSpacing,prev.lineSpacing)*9)continue;seen.set(sys,b);out.push(input);}return out;}
function choosePreprocess(rt,gray,w,h){
  const thresholds=[.60,.72,.78,.82,.85,.88,.90];
  const candidates=[];
  for(const threshold of thresholds){
    const pre=rt.prep.preprocessPage(gray,w,h,{threshold,maxWidth:1800});
    const inputs=filterMainInputs(pre,w);
    if(!inputs.length)continue;
    const widths=inputs.map(v=>Number(v.box?.w)||0).filter(Boolean);
    const spacings=inputs.map(v=>Number(v.box?.lineSpacing)||0).filter(Boolean);
    const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
    const cv=a=>{const m=mean(a);if(!m||a.length<2)return 0;return Math.sqrt(a.reduce((s,v)=>s+(v-m)*(v-m),0)/a.length)/m;};
    candidates.push({threshold,pre,inputs,count:inputs.length,widthCv:cv(widths),spacingCv:cv(spacings)});
  }
  if(!candidates.length)return null;
  for(const c of candidates){
    c.support=candidates.filter(o=>o!==c&&o.count===c.count&&Math.abs(o.threshold-c.threshold)<=.061).length;
    c.score=c.count*100+c.support*18-Math.min(30,c.widthCv*80)-Math.min(30,c.spacingCv*100)-Math.abs(c.threshold-.85)*5;
  }
  candidates.sort((a,b)=>b.score-a.score||b.count-a.count||Math.abs(a.threshold-.85)-Math.abs(b.threshold-.85));
  return candidates[0];
}

function hybridBeamRun(staff,x){
  const img=staff.img,s=Number(staff.spacing)||10,lo=Math.max(0,Math.round(staff.lines[0]-2*s)),hi=Math.min(img.height-1,Math.round(staff.lines[4]+2*s)),xi=Math.round(x),xa=Math.max(0,Math.floor(staff.x0)),xb=Math.min(img.width-1,Math.ceil(staff.x1));let best=0;
  for(let y=lo;y<=hi;y++){
    if(staff.lines.some(l=>Math.abs(y-l)<=2.5))continue;
    if(W.omrGrayAt(img,xi,y)>=217)continue;
    let l=xi,r=xi;
    while(l>xa&&xi-l<250&&W.omrGrayAt(img,l-1,y)<217)l--;
    while(r<xb&&r-xi<250&&W.omrGrayAt(img,r+1,y)<217)r++;
    best=Math.max(best,r-l+1);
  }
  return best;
}
function hybridSharp(note){
  const high=String(note||'').startsWith('높은'),base=high?String(note).slice(2):String(note||''),map={'도':'도#','레':'레#','파':'파#','솔':'솔#','라':'라#'},n=map[base]||base;
  return high?'높은'+n:n;
}
function buildCvHybrid(canvas,filename,lines,barPlan){
  const systems=W.findStaffSystems(canvas);
  if(!systems?.length||systems.length!==lines.length)return null;
  const measures=[],refs=[],perLine=[],pitchScores=[],conf=[],eventsBySystem=[];let noteCount=0,restCount=0;
  for(const line of lines)for(const ir of line.fragment)if(Number.isFinite(ir.confidence))conf.push(ir.confidence);
  for(let si=0;si<systems.length;si++){
    const staff=systems[si],heads=scanConnectedHeads(staff);
    if(!heads?.length)return null;
    const bars=barPlan?.plans?.[si]?.bars;
    if(!bars||bars.length<2)return null;
    const restXs=lines[si].fragment.filter(v=>v.kind==='rest').map(v=>v.src?.bbox?.[0]).filter(Number.isFinite);
    const items=heads.map(h=>{
      const p=scanPitchFromY(staff,h.x,h.synthetic?null:h.y);if(Number.isFinite(p?.score))pitchScores.push(p.score);
      let note=p?.note||'';if(h.accidental==='#')note=hybridSharp(note);else if(h.accidental==='b')note+='♭';
      const isRest=restXs.some(rx=>Math.abs(h.x-rx)<=staff.spacing*2.1);
      const restX=restXs.find(rx=>Math.abs(h.x-rx)<=staff.spacing*2.1);const item={...h,...p,note,isRest,restX};return{...item,rhythm:scanRhythm(staff,item)};
    }).sort((a,b)=>a.x-b.x);
    const lineEvents=[];
    for(let bi=0;bi<bars.length-1;bi++){
      const left=bars[bi],right=bars[bi+1],mn=items.filter(n=>n.x>left+staff.spacing*.4&&n.x<right-staff.spacing*.18);
      if(!mn.length){measures.push([]);continue;}
      const ds=mn.map(n=>n.rhythm.dur),m=[];
      mn.forEach((n,i)=>{
        const e=W.ev(n.isRest?'쉼':n.note,ds[i]??0,'');m.push(e);
        if(n.isRest)restCount++;else{noteCount++;refs.push({system:si,x:n.x,event:e});lineEvents.push({x:n.x,event:e});}
      });
      measures.push(m);
    }
    perLine.push(bars.length-1);eventsBySystem.push({staff,events:lineEvents,bars,items});
  }
  const base=typeof W.fileBaseName==='function'?W.fileBaseName(filename):String(filename||'').replace(/\.[^.]+$/,'');
  const avgModel=conf.length?conf.reduce((a,b)=>a+b,0)/conf.length:0,avgPitch=pitchScores.length?pitchScores.reduce((a,b)=>a+b,0)/pitchScores.length:0;
  return{state:{...W.emptyState(),title:base||'가져온 악보',pageOrientation:'landscape',timeN:4,timeD:4,keyLabel:'',measures},refs,noteCount,restCount,avgConfidence:Math.max(.45,Math.min(.96,avgModel*.55+avgPitch*.45)),segmentation:'cv-hybrid',barGeometry:{perLine,measures:perLine.reduce((a,b)=>a+b,0)},cvSystems:eventsBySystem,shapeEvidence:eventsBySystem.map(v=>v.items.map(({x,y,note,isRest,rhythm})=>({x,y,note,isRest,rhythm})))};
}
function lyricAdapter(lines,built){const bySystem=new Map();for(const r of built.refs){if(!bySystem.has(r.system))bySystem.set(r.system,[]);bySystem.get(r.system).push({x:r.x,event:r.event});}return{state:built.state,systems:lines.map(line=>{const b=line.input.box,sp=Number(b.lineSpacing)||10,staffTop=(Number(b.y)||0)+(Number(b.padUp)||0);return{staff:{spacing:sp,x0:Number(b.x)||0,x1:(Number(b.x)||0)+(Number(b.w)||0),lines:[0,1,2,3,4].map(k=>staffTop+k*sp)},events:bySystem.get(line.system)||[]};})};}
function scanTitleCandidates(data,canvas){
  const words=(data.words||[]).filter(w=>Number(w.confidence)>=60&&(w.bbox?.y1||canvas.height)<canvas.height*.16&&/^[가-힣A-Za-z0-9·-]+$/.test((w.text||'').trim())).sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0),rows=[];
  for(const w of words){const h=w.bbox.y1-w.bbox.y0,cy=(w.bbox.y0+w.bbox.y1)/2;let row=rows.find(r=>Math.abs(r.cy-cy)<Math.max(r.h,h)*.65);if(!row){row={cy,h,words:[]};rows.push(row);}row.words.push(w);}
  const candidates=[];
  for(const row of rows){const sorted=row.words.sort((a,b)=>a.bbox.x0-b.bbox.x0),groups=[];for(const w of sorted){const last=groups.at(-1),prev=last?.at(-1);if(!last||w.bbox.x0-prev.bbox.x1>Math.max(row.h,w.bbox.y1-w.bbox.y0)*3)groups.push([w]);else last.push(w);}for(const group of groups){const bbox={x0:Math.min(...group.map(w=>w.bbox.x0)),x1:Math.max(...group.map(w=>w.bbox.x1)),y0:Math.min(...group.map(w=>w.bbox.y0)),y1:Math.max(...group.map(w=>w.bbox.y1))};candidates.push({text:group.map(w=>w.text.trim()).join(' '),bbox});}}
  return candidates;
}
// First verse only: read isolated lyric bands, then independently read
// individual note-aligned cells. Leave disputed syllables blank.
async function recheckKoreanLyricBands(canvas,systems){
 if(!W.Tesseract?.createWorker)return null;
 const ctx=canvas.getContext('2d'),img=ctx.getImageData(0,0,canvas.width,canvas.height),jobs=[];
 for(let i=0;i<systems.length;i++){
  const sys=systems[i],st=sys.staff,sp=st.spacing,refs=sys.events.filter(r=>r.event.note!=='쉼').sort((a,b)=>a.x-b.x);
  if(refs.length<4||refs.length>40||sp<18||refs.some((r,j)=>j&&r.x-refs[j-1].x<sp*1.8))continue;
  const bottom=st.lines[4],next=systems[i+1]?.staff,from=Math.ceil(bottom+sp*2),to=Math.floor(Math.min(canvas.height-1,next?next.lines[0]-sp*1.0:bottom+sp*6.6,bottom+sp*6.6)),ys=[];
  for(let y=from;y<=to;y++){
   let active=0;
   for(const r of refs){let dark=0;for(let x=Math.round(r.x-sp*.65);x<=r.x+sp*.65;x++)if(W.omrGrayAt(img,x,y)<190)dark++;if(dark>=sp*.12)active++;}
   if(active>=Math.max(3,refs.length*.26))ys.push(y);
  }
  const bands=[];
  for(const y of ys){const last=bands.at(-1);if(last&&y-last[1]<=sp*.20)last[1]=y;else bands.push([y,y]);}
  const band=bands.find(b=>b[1]-b[0]>=sp*.7&&b[1]-b[0]<=sp*2.0);
  if(!band)continue;
  const y0=Math.max(from,band[0]-Math.round(sp*.20)),y1=Math.min(to,band[1]+Math.round(sp*.20));
  const x0=Math.max(0,Math.round(refs[0].x-sp*1.35)),x1=Math.min(canvas.width,Math.round(refs.at(-1).x+sp*1.15));
  jobs.push({refs,x0,x1,y0,y1,sp});
 }
 if(!jobs.length)return null;
 let worker=null,filled=0,total=0;
 const crop=(x,y,w,h,t)=>{
  const c=document.createElement('canvas'),scale=2,pad=15;
  c.width=Math.ceil(w*scale+pad*2);c.height=Math.ceil(h*scale+pad*2);
  const q=c.getContext('2d');q.fillStyle='#fff';q.fillRect(0,0,c.width,c.height);
  q.drawImage(canvas,x,y,w,h,pad,pad,w*scale,h*scale);
  if(t){const im=q.getImageData(0,0,c.width,c.height);for(let k=0;k<im.data.length;k+=4){const v=im.data[k]*.299+im.data[k+1]*.587+im.data[k+2]*.114<t?0:255;im.data[k]=im.data[k+1]=im.data[k+2]=v;}q.putImageData(im,0,0);}
  return c;
 };
 try{
  worker=await W.Tesseract.createWorker('kor',1);
  for(const job of jobs){
   const {refs,x0,x1,y0,y1,sp}=job,rows=[];
   await worker.setParameters({tessedit_pageseg_mode:'7'});
   for(const t of [0,180,215]){
    const a=(await worker.recognize(crop(x0,y0,x1-x0,y1-y0+1,t))).data;
    const chars=(a.text||'').match(/[가-힣]/g)||[];
    if(chars.length===refs.length)rows.push(chars);
   }
   if(rows.length<2)continue;
   // A compact strip removes excessive inter-syllable spacing. Disagreement
   // with the original layout remains a review item rather than a guessed lyric.
   const packedRows=[];
   const medianGap=refs.map((r,i)=>i?r.x-refs[i-1].x:0).slice(1).sort((a,b)=>a-b)[Math.floor((refs.length-1)/2)];
   for(const t of [0,180,215]){
    const c=document.createElement('canvas'),h=y1-y0+1,advance=sp*3.35;
    c.width=Math.ceil(refs.length*advance+refs.length*sp+40);c.height=Math.ceil(h*2+40);
    const q=c.getContext('2d');q.fillStyle='#fff';q.fillRect(0,0,c.width,c.height);
    let x=16;for(let j=0;j<refs.length;j++){if(j&&refs[j].x-refs[j-1].x>medianGap*1.35)x+=sp;q.drawImage(canvas,refs[j].x-sp,y0,2*sp,h,x,20,4*sp,h*2);x+=advance;}
    if(t){const im=q.getImageData(0,0,c.width,c.height);for(let k=0;k<im.data.length;k+=4){const v=im.data[k]<t?0:255;im.data[k]=im.data[k+1]=im.data[k+2]=v;}q.putImageData(im,0,0);}
    const a=(await worker.recognize(c)).data,chars=(a.text||'').match(/[가-힣]/g)||[];
    if(chars.length===refs.length)packedRows.push(chars);
   }
   await worker.setParameters({tessedit_pageseg_mode:'10'});
   for(let i=0;i<refs.length;i++){
    const r=refs[i];total++;r.event.lyric='';
    const votes={};for(const row of rows)votes[row[i]]=(votes[row[i]]||0)+1;
    const candidate=Object.entries(votes).sort((a,b)=>b[1]-a[1])[0];
    if(!candidate||candidate[1]<2||packedRows.length!==3||packedRows.some(row=>row[i]!==candidate[0]))continue;
    const cells=[];
    for(const t of [0,180,215]){
     const a=(await worker.recognize(crop(r.x-sp,y0,sp*2,y1-y0+1,t))).data;
     const text=(a.text||'').trim();if(/^[가-힣]$/.test(text)&&a.confidence>=82)cells.push(text);
    }
    if(cells.includes(candidate[0])&&!cells.some(ch=>ch!==candidate[0])){r.event.lyric=candidate[0];filled++;}
   }
  }
 }finally{if(worker)await worker.terminate();}
 return total?{filled,total,uncertain:total-filled,verse:1}:null;
}
async function recognizeCanvas(canvas,filename,pageIndex,vectorFallback=null,requireOptical=false,photo=false,quiet=false){
  canvas=removePageFrame(canvas);
  const rt=await ensureRuntime(),gray=canvasGray(canvas),chosen=choosePreprocess(rt,gray,canvas.width,canvas.height);if(!chosen)return{staffDetected:false};
  const {pre,inputs,threshold}=chosen;if(!(pre.inputs||[]).length)return{staffDetected:false};if(!inputs.length)return{staffDetected:true,ok:false,reason:'오선은 찾았지만 본문 악보 줄을 안정적으로 분리하지 못했습니다.'};
  const scanLike=threshold>=.78;
  status(`본문 악보 ${inputs.length}줄 감지 · 원본+스캔보정 이중 판독 · 음표 읽는 중…`);
  const decodeInput=async(input,modelInput,i)=>{const tensor=new W.ort.Tensor('float32',modelInput.data,[1,1,modelInput.height,modelInput.width]),res=await rt.session.run({input:tensor}),logits=res.logits;if(!logits?.data)return null;const dims=logits.dims||[],T=dims[dims.length-2],C=dims[dims.length-1];if(!T||!C)return null;const tokens=rt.dec.decodeLine(logits.data,T,C,rt.i2w),b=input.box,staff={page:pageIndex,system:i,staffIndex:0,bbox:[b.x,b.y,b.w,b.h],lineSpacingPx:b.lineSpacing,normSpacing:10},fragment=rt.dec.lineFragment(tokens,staff);return{system:i,input,fragment,tokens};};
  const lines=[],passDiagnostics=[];for(let i=0;i<inputs.length;i++){const input=inputs[i];status(`AI 악보 인식 ${i+1}/${inputs.length}줄 · 원본 판독 중…`);const raw=await decodeInput(input,input,i);if(!raw)continue;let chosenLine=raw,rawScore=lineDecodeScore(raw.fragment),enhancedLine=null;if(scanLike){status(`AI 악보 인식 ${i+1}/${inputs.length}줄 · 스캔 보정 재판독 중…`);const enh=await decodeInput(input,enhancedInput(rt.prep,gray,canvas.width,canvas.height,input),i);if(enh){enhancedLine=enh;const enhScore=lineDecodeScore(enh.fragment),rawNotes=musicalEvents(raw.fragment).filter(v=>v.ir.kind==='note').length,enhNotes=musicalEvents(enh.fragment).filter(v=>v.ir.kind==='note').length;if(enhScore>rawScore+2.5&&enhNotes>=Math.max(3,rawNotes*.88))chosenLine=enh;}}
    const consensusCorrections=[];
    // A low-confidence rest in the raw pass can be a real printed note.
    // Require agreement with a note at the same source position in the
    // independently enhanced pass. Only use this if the full staff exhibits
    // at least two such paired disagreements (systematic decoder error).
    const restToNoteCorrections=[];
    if(enhancedLine&&chosenLine===raw){
      const pairs=[];
      const altNotes=enhancedLine.fragment.filter(ir=>ir.kind==='note'&&ir.src?.bbox);
      for(const ir of raw.fragment.filter(v=>v.kind==='rest'&&v.src?.bbox)){
        const center=ir.src.bbox[0]+ir.src.bbox[2]/2;
        const matches=altNotes.filter(v=>Math.abs((v.src.bbox[0]+v.src.bbox[2]/2)-center)<=Math.max(8,input.box.lineSpacing*1.6));
        if(matches.length!==1)continue;
        const other=matches[0];
        if((Number(ir.confidence)||0)>.65||(Number(other.confidence)||0)<.50)continue;
        pairs.push({ir,other,x:center});
      }
      if(pairs.length>=2){
        for(const {ir,other,x} of pairs){
          ir.kind='note';ir.pitch={...other.pitch};ir.duration={...other.duration};ir.confidence=other.confidence;
          restToNoteCorrections.push({x:Math.round(x),note:pitchName(other.pitch),confidence:+(Number(other.confidence)||0).toFixed(2)});
        }
      }
    }
    if(enhancedLine){
      const other=chosenLine===raw?enhancedLine:raw;
      const myNotes=chosenLine.fragment.filter(ir=>ir.kind==='note'&&ir.src?.bbox);
      const altNotes=other.fragment.filter(ir=>ir.kind==='note'&&ir.src?.bbox);
      for(const ir of myNotes){
        const center=ir.src.bbox[0]+ir.src.bbox[2]/2;
        const matches=altNotes.filter(v=>Math.abs((v.src.bbox[0]+v.src.bbox[2]/2)-center)<=Math.max(8,input.box.lineSpacing*1.6));
        if(matches.length!==1)continue;
        const alt=matches[0],present=Number(ir.confidence)||0,otherConf=Number(alt.confidence)||0;
        if(otherConf<.9||otherConf-present<.2)continue;
        if(pitchName(alt.pitch)===pitchName(ir.pitch))continue;
        consensusCorrections.push({x:Math.round(center),from:pitchName(ir.pitch),to:pitchName(alt.pitch),oldConf:+present.toFixed(2),newConf:+otherConf.toFixed(2)});
        ir.pitch={...alt.pitch};
      }
    }
    let tailDiag=null;
    if(input.width>1400){const edge=rightEdgeModelInput(input),tail=await decodeInput(edge.shifted,edge.model,i);
      if(tail){const notes=musicalEvents(tail.fragment).filter(v=>v.ir.kind==='note');tailDiag={start:edge.start,notes:notes.length,xs:notes.map(v=>Math.round(v.x)),rests:musicalEvents(tail.fragment).filter(v=>v.ir.kind==='rest').map(v=>Math.round(v.x))};}}
    const symbolList=fragment=>musicalEvents(fragment||[]).map(v=>({x:Math.round(v.x),kind:v.ir.kind,p:pitchName(v.ir.pitch),dur:v.e.dur,conf:+(Number(v.ir.confidence)||0).toFixed(2)}));
    passDiagnostics.push({tailDiag,system:i,consensusCorrections,restToNoteCorrections,rawSymbols:symbolList(raw.fragment),enhancedSymbols:enhancedLine?symbolList(enhancedLine.fragment):null,rawNotes:musicalEvents(raw.fragment).filter(v=>v.ir.kind==='note').length,rawRests:raw.fragment.filter(v=>v.kind==='rest').length,rawScore,chosenNotes:musicalEvents(chosenLine.fragment).filter(v=>v.ir.kind==='note').length,chosenRests:chosenLine.fragment.filter(v=>v.kind==='rest').length,chosenChanged:chosenLine!==raw});lines.push(chosenLine);}
  if(!lines.length)return{staffDetected:true,ok:false,reason:'오선은 찾았지만 음표를 읽어내지 못했습니다.'};
  const cvStaffs=W.findStaffSystems(canvas);
  // A long-staff decoder can lose a final half/whole note. Only add when a
  // genuine white-centered ellipse with ink all around it is visible past
  // the last model note; no expected song length or pitch is hard-coded.
  const openTailEvidence=[];
  if(cvStaffs.length===lines.length)for(let i=0;i<lines.length;i++){
    const staff=cvStaffs[i],line=lines[i],existing=musicalEvents(line.fragment).filter(v=>v.ir.kind==='note'),last=Math.max(staff.x0,...existing.map(v=>v.x));
    const bars=visualBarCandidates(gray,canvas.width,canvas.height,{input:{box:{...line.input.box,x:staff.x0,w:staff.x1-staff.x0,y:staff.lines[0],padUp:0,lineSpacing:staff.spacing}}}).filter(v=>v.side<=.12).map(v=>v.x);
    const tails=scanHollowHeads(staff).filter(h=>h.ring===8&&h.x>last+staff.spacing*2.2&&h.x<staff.x1-staff.spacing*3&&
      !bars.some(b=>Math.abs(b-h.x)<staff.spacing*1.5));
    const accepted=[];
    for(const h of tails){
      const form=scanRhythm(staff,{x:h.x,y:h.y});
      if(![2,4].includes(form?.dur)||form.hollow===false)continue;
      const degree=2+h.k,steps=['C','D','E','F','G','A','B'],n=((degree%7)+7)%7,oct=4+Math.floor(degree/7);
      line.fragment.push({kind:'note',pitch:{step:steps[n],alter:0,octave:oct},duration:{divisions:form.dur*48},confidence:h.confidence,src:{bbox:[h.x-6,line.input.box.y,12,line.input.box.h]}});
      accepted.push({x:h.x,pitch:steps[n]+oct,dur:form.dur});
    }
    if(accepted.length)openTailEvidence.push({system:i,accepted});
  }
  const geometryLines=cvStaffs.length===lines.length?lines.map((line,i)=>({...line,input:{...line.input,box:{...line.input.box,x:cvStaffs[i].x0,w:cvStaffs[i].x1-cvStaffs[i].x0,y:cvStaffs[i].lines[0],padUp:0,lineSpacing:cvStaffs[i].spacing}}})):lines;
  const barPlan=visualBarPlan(gray,canvas.width,canvas.height,geometryLines),modelBuilt=toStateModel(lines,filename),visualBuilt=toStateVisual(lines,filename,gray,canvas.width,canvas.height,threshold,cvStaffs),beatBuilt=toStateBeat(lines,filename),hybridBuilt=lines.some(l=>l.fragment.some(ir=>ir.kind==='attribute'&&ir.time?.num&&ir.time?.den&&(Number(ir.time.num)!==4||Number(ir.time.den)!==4)))?null:buildCvHybrid(canvas,filename,lines,barPlan),g=visualBuilt.barGeometry||{},geometryStrong=g.lines===lines.length&&g.modalInternalBars>=2&&g.support>=2&&g.measures>=lines.length*2,built=recoverLargePlainStaff(modelBuilt,visualBuilt,beatBuilt,geometryLines,cvStaffs,gray,canvas.width,canvas.height)||recoverOpticalPickup(modelBuilt,visualBuilt,geometryLines,cvStaffs,gray,canvas.width,canvas.height)||recoverPrintedPickup(modelBuilt,hybridBuilt,visualBuilt)||recoverWholeNotePitch(modelBuilt,beatBuilt,hybridBuilt,geometryLines,cvStaffs)||(hybridBuilt&&measureQa(hybridBuilt.state).exactRatio>=.95&&measureQa(hybridBuilt.state).over===0?hybridBuilt:null)||recoverEmptyVisualMeasure(visualBuilt,modelBuilt,beatBuilt,geometryLines,cvStaffs,gray,canvas.width,canvas.height)||recoverLostVisualMeasures(visualBuilt,modelBuilt,beatBuilt,geometryLines,cvStaffs,gray,canvas.width,canvas.height)||(geometryStrong?visualBuilt:[modelBuilt,visualBuilt,beatBuilt].sort((a,b)=>{
    const rank=c=>candidateScore(c)-(c.segmentation==='visual-fit'&&c.state.measures.length<=lines.length*1.2?150:0);
    return rank(b)-rank(a);
  })[0]),q=measureQa(built.state),staves=lines.length,suspiciousShort=staves>=3&&built.state.measures.length<=4,enough=built.noteCount>=Math.max(6,staves*3)&&built.state.measures.length>=Math.max(2,Math.floor(staves*.8)),rhythmOk=['printed-pickup','optical-pickup'].includes(built.segmentation)?true:built.segmentation==='cv-hybrid'?(q.over===0&&q.exactRatio>=.99):built.segmentation==='visual-fit'?(q.over===0&&q.exactRatio>=.99&&built.barGeometry?.support>=2&&((built.correctionAvg<=.20&&built.rawExactRatio>=.75)||(built.correctionAvg<=.12&&built.rawExactRatio>=.40&&built.barGeometry?.support>=3))):(q.over===0&&(q.exactRatio>=.9||(built.state.measures.length<=2&&q.exactRatio>=.5))),confOk=built.avgConfidence>=.45,shapeOk=!built.shapeEvidence||built.shapeEvidence.every(row=>row.every(e=>Number.isFinite(e.rhythm.dur)&&e.rhythm.dur>0));
  const lostMeasureConsensus=hasLostMeasureConsensus(built,modelBuilt,beatBuilt),paddedPickup=hasPaddedPickup(built,modelBuilt,geometryLines,cvStaffs,gray,canvas.width,canvas.height),retryUnverified=requireOptical&&built.segmentation!=='optical-pickup',photoBeatConflict=photo&&built.segmentation!=='printed-pickup'&&built.segmentation!=='optical-pickup'&&q.exactRatio!==1;
  const analysisDetail={version:'702',staves,threshold,boxes:lines.map(l=>l.input.box),state:built.state,noteCount:built.noteCount,restCount:built.restCount||0,barGeometry:built.barGeometry,quality:q,shapeEvidence:built.shapeEvidence,segmentation:built.segmentation,emptyVisualRecovered:!!built.emptyVisualRecovered,wholePitchRecovered:!!built.wholePitchRecovered,pickupBeats:built.pickupBeats||0,largePlainProof:built.largePlainProof,opticalPickupProof:built.opticalPickupProof,paddedPickup,lostVisualRecovered:!!built.lostVisualRecovered,boundaryProof:built.boundaryProof,lostMeasureConsensus,accepted:!photoBeatConflict&&!retryUnverified&&!paddedPickup&&!lostMeasureConsensus&&!suspiciousShort&&enough&&rhythmOk&&confOk&&shapeOk,
    visualOpticalDebug:visualBuilt.opticalDebug,
    candidateDiagnostics:[modelBuilt,visualBuilt,beatBuilt,hybridBuilt].filter(Boolean).map(v=>({
      method:v.segmentation||'model',measures:v.state.measures.length,notes:v.noteCount,
      qa:measureQa(v.state).exactRatio,perLine:v.barGeometry?.perLine||null,
      rank:candidateScore(v)
    })),
    rawBarGeometry:{visualOpticalDebug:visualBuilt.opticalDebug,accidentalProbes:lines.map((line,i)=>{
      const staff=cvStaffs[i];if(!staff)return[];
      return musicalEvents(line.fragment).filter(v=>v.ir.kind==='note').map(v=>({x:Math.round(v.x),note:v.e.note,conf:+(Number(v.ir.confidence)||0).toFixed(2),feature:printedAccidentalProbe(gray,canvas.width,canvas.height,staff,v.x,v.e.note)})).filter(v=>/[파시]|[#♭]/.test(v.note));
    }),perLine:barPlan.perLine,support:barPlan.support,modalInternalBars:barPlan.modalInternalBars,threshold,passDiagnostics,openTailEvidence,scanRows:geometryLines.map((line,i)=>({box:line.input.box,cvStaff:cvStaffs[i]?{x0:cvStaffs[i].x0,x1:cvStaffs[i].x1,spacing:cvStaffs[i].spacing,lines:cvStaffs[i].lines}:null,heads:cvStaffs[i]?scanConnectedHeads(cvStaffs[i]).length:null,headXs:cvStaffs[i]?scanConnectedHeads(cvStaffs[i]).map(h=>Math.round(h.x)):null,hollowHeads:cvStaffs[i]?scanHollowHeads(cvStaffs[i]).map(h=>({x:h.x,k:h.k,ring:h.ring})).slice(0,40):null,modelNoteXs:musicalEvents(lines[i].fragment).filter(v=>v.ir.kind==='note').map(v=>Math.round(v.x)),modelShapes:modelNoteShapeDiagnostics(cvStaffs[i],lines[i].fragment),pitchProposals:visualPitchProposals(cvStaffs[i],lines[i].fragment),modelRestXs:musicalEvents(lines[i].fragment).filter(v=>v.ir.kind==='rest').map(v=>Math.round(v.x)),strict:visualBarCandidates(gray,canvas.width,canvas.height,line).filter(v=>v.side<=.12).map(v=>({x:Math.round(v.x),side:+v.side.toFixed(2)})).slice(0,20),rescue:recoverFaintBarlines(gray,canvas.width,canvas.height,line.input.box).map(v=>Math.round(v.x)).slice(0,20)}))}
  };
  if(!quiet&&!(vectorFallback&&!analysisDetail.accepted))W.dispatchEvent(new CustomEvent('ulmoa:omr-analysis',{detail:analysisDetail}));
  if(photoBeatConflict)return{staffDetected:true,ok:false,analysisDetail,reason:'촬영 악보의 마디별 음길이가 일치하지 않습니다. 평평하게 펼쳐 밝은 곳에서 다시 촬영해 주세요.'};
  if(retryUnverified)return{staffDetected:true,ok:false,analysisDetail,reason:'고해상도 재판독에서도 원본 마디와 음표의 교차 검증을 통과하지 못했습니다.'};
  if(paddedPickup)return{staffDetected:true,ok:false,analysisDetail,reason:'못갖춘마디의 원래 길이와 인쇄 마디선이 일치하지 않아 변환을 중단했습니다.'};
  if(lostMeasureConsensus)return{staffDetected:true,ok:false,analysisDetail,reason:`마디 수가 서로 다르게 인식되었습니다. (오선 분석 ${built.state.measures.length}마디 / 교차 분석 ${modelBuilt.state.measures.length}마디) 누락된 악보를 만들지 않도록 변환을 중단했습니다.`};
  if(suspiciousShort||!enough||!rhythmOk||!confOk||!shapeOk)return{staffDetected:true,ok:false,analysisDetail,reason:`AI가 ${staves}개 악보 줄을 찾았지만 결과 검증을 통과하지 못했습니다. (${built.state.measures.length}마디 · 음표 ${built.noteCount}개 · 박자일치 ${Math.round(q.exactRatio*100)}% · 신뢰도 ${Math.round(built.avgConfidence*100)}%${built.segmentation==='visual-fit'?` · 마디 ${built.barGeometry?.perLine?.join('·')||'?'} · 원판독 ${Math.round((built.rawExactRatio||0)*100)}% · 평균리듬보정 ${(built.correctionAvg||0).toFixed(2)}박`:''} · ${built.segmentation==='cv-hybrid'?'오선기하+AI 쉼표':built.segmentation==='visual-fit'?'인쇄 마디선+박자표 검증':built.segmentation==='beat-dp'?'박자표 기반 재구성':'AI 마디선'} 기준)`};
  if(typeof W.ocrCanvas==='function'&&typeof W.attachOcrToOmr==='function'){try{status('음표 인식 완료 · 제목과 가사 위치 확인 중…');const data=await W.ocrCanvas(canvas,'제목·가사 OCR');const safeText={...data,lines:scanTitleCandidates(data,canvas),words:(data.words||[]).filter(w=>Number(w.confidence)>=60)};const adapter=built.cvSystems?{state:built.state,systems:built.cvSystems}:lyricAdapter(geometryLines,built);W.attachOcrToOmr(adapter,safeText,filename);if(built.segmentation==='large-plain-staff'&&/[가-힣]/.test(data.text||'')){status('한글 가사 줄·음절 교차 판독 중…');built.lyricReview=await recheckKoreanLyricBands(canvas,adapter.systems);}}catch(err){console.warn('AI OMR lyric OCR skipped',err);}}
  return{staffDetected:true,ok:true,analysisDetail,state:built.state,staves,noteCount:built.noteCount,restCount:built.restCount||0,avgConfidence:built.avgConfidence,quality:q,threshold,segmentation:built.segmentation||'model',scanEnhanced:scanLike,barGeometry:built.barGeometry,correctionAvg:built.correctionAvg,rawExactRatio:built.rawExactRatio,lyricReview:built.lyricReview};
}
// Preserve native pixels in image-only scanned PDF pages. Raster fallback handles text/vector PDFs.
async function pdfScanCanvases(file){
  await W.ensurePdfJs();const pdf=await W.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
  if(pdf.numPages>4)throw new Error('현재 시험판은 PDF 4쪽까지 지원합니다. 누락을 막기 위해 변환을 중단했습니다.');
  const pages=[];
  for(let i=1;i<=pdf.numPages;i++){
    const page=await pdf.getPage(i),ops=await page.getOperatorList(),text=await page.getTextContent(),OPS=W.pdfjsLib.OPS;
    const images=ops.fnArray.map((op,j)=>({op,args:ops.argsArray[j]})).filter(v=>v.op===OPS.paintImageXObject);
    const hasVector=ops.fnArray.some(op=>[OPS.constructPath,OPS.stroke,OPS.fill,OPS.eoFill,OPS.fillStroke,OPS.shadingFill].includes(op));
    const rotated=page.rotate!==0||ops.fnArray.some((op,j)=>op===OPS.transform&&(Math.abs(ops.argsArray[j][1])>.001||Math.abs(ops.argsArray[j][2])>.001||ops.argsArray[j][0]<0||ops.argsArray[j][3]<0));
    let canvas=null;
    if(images.length===1&&!text.items.length&&!hasVector&&!rotated){
      const img=await new Promise(resolve=>page.objs.get(images[0].args[0],resolve));
      if(img?.width>=600&&img?.height>=400){
        canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');
        if(img.bitmap)ctx.drawImage(img.bitmap,0,0);else if(img.data?.length===img.width*img.height*4)ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data),img.width,img.height),0,0);else if(img.data?.length===img.width*img.height*3){const rgba=new Uint8ClampedArray(img.width*img.height*4);for(let a=0,b=0;a<img.data.length;a+=3,b+=4){rgba[b]=img.data[a];rgba[b+1]=img.data[a+1];rgba[b+2]=img.data[a+2];rgba[b+3]=255;}ctx.putImageData(new ImageData(rgba,img.width,img.height),0,0);}else canvas=null;
      }
    }
    if(!canvas){const vp=page.getViewport({scale:2.05});canvas=document.createElement('canvas');canvas.width=Math.round(vp.width);canvas.height=Math.round(vp.height);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);await page.render({canvasContext:ctx,viewport:vp}).promise;}
    if(hasVector&&!rotated){
      try{
        const fontNames={};
        for(let j=0;j<ops.fnArray.length;j++)if(ops.fnArray[j]===OPS.setFont){
          const id=ops.argsArray[j][0];if(!(id in fontNames))fontNames[id]=page.commonObjs.get(id)?.name||'';
        }
        canvas.vectorScore=readMaestroPage(ops,OPS,fontNames,W.ev);
      }catch(err){console.warn('Embedded notation unavailable',err);}
    }
    // Image-containing PDF: prepare a bounded high-contrast score crop, used
    // only if the original page cannot pass verification.
    if(images.length===1&&hasVector&&!rotated&&!canvas.vectorScore){
      const staff=W.findStaffSystems(canvas);
      if(staff.length>=3&&staff.length<=12){
        const sp=staff[0].spacing,base=2.05,scale=2.5;
        const x0=Math.max(0,Math.round((Math.min(...staff.map(s=>s.x0))-1.9*sp)/base)),x1=Math.min(page.getViewport({scale:1}).width,Math.round((Math.max(...staff.map(s=>s.x1))+1.2*sp)/base));
        const y0=Math.max(0,Math.round((staff[0].lines[0]-2.4*sp)/base)),y1=Math.min(page.getViewport({scale:1}).height,Math.round((staff.at(-1).lines[4]+2.4*sp)/base));
        if(x1>x0&&y1>y0&&(x1-x0)*(y1-y0)*scale*scale<5000000){
          const c=document.createElement('canvas');c.width=Math.ceil((x1-x0)*scale);c.height=Math.ceil((y1-y0)*scale);
          const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
          await page.render({canvasContext:ctx,viewport:page.getViewport({scale}),transform:[1,0,0,1,-x0*scale,-y0*scale]}).promise;
          const im=ctx.getImageData(0,0,c.width,c.height);
          for(let k=0;k<im.data.length;k+=4){const v=im.data[k]*.299+im.data[k+1]*.587+im.data[k+2]*.114<110?0:255;im.data[k]=im.data[k+1]=im.data[k+2]=v;}
          ctx.putImageData(im,0,0);canvas.opticalRetry=c;
        }
      }
    }
    pages.push(canvas);
  }await pdf.destroy();return pages;
}
// Try two scales only after the shadow-corrected reading fails. Both
// independent inputs must agree exactly on all notes, rhythm and boundaries.
function shadowRetryInput(canvas,width){
 const c=document.createElement('canvas');c.width=width;c.height=Math.round(canvas.height*width/canvas.width);
 const ctx=c.getContext('2d'),src=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),out=ctx.createImageData(c.width,c.height);
 // Windowed sinc downsampling preserves small ink edges better than browser-dependent smoothing.
 const coeff=(a,b)=>{
   const ratio=a/b,r=Math.max(1,ratio),rows=[];
   const sinc=x=>Math.abs(x)<1e-8?1:Math.sin(Math.PI*x)/(Math.PI*x);
   for(let j=0;j<b;j++){
     const center=(j+.5)*ratio-.5,weights=[];let sum=0;
     for(let i=Math.max(0,Math.ceil(center-3*r));i<=Math.min(a-1,Math.floor(center+3*r));i++){
       const x=(i-center)/r,k=sinc(x)*sinc(x/3);weights.push([i,k]);sum+=k;
     }
     rows.push(weights.map(([i,k])=>[i,k/sum]));
   }return rows;
 };
 const X=coeff(src.width,c.width),Y=coeff(src.height,c.height),tmp=new Uint8ClampedArray(src.height*c.width*4);
 for(let y=0;y<src.height;y++)for(let x=0;x<c.width;x++)for(let k=0;k<4;k++){
   let sum=0;for(const [i,v] of X[x])sum+=src.data[(y*src.width+i)*4+k]*v;tmp[(y*c.width+x)*4+k]=Math.round(sum);
 }
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)for(let k=0;k<4;k++){
   let sum=0;for(const [j,v] of Y[y])sum+=tmp[(j*c.width+x)*4+k]*v;out.data[(y*c.width+x)*4+k]=Math.round(sum);
 }
 ctx.putImageData(out,0,0);
 return enlargeSmallPhoto(straightenStaffPhoto(improvePhotoLighting(c).canvas).canvas);
}
function shadowRetryAgrees(a,b,original){
 if(!a?.ok||!b?.ok||!original||a.staves!==original.staves||b.staves!==original.staves||
    a.noteCount!==original.noteCount||b.noteCount!==original.noteCount||a.quality.exactRatio!==1||b.quality.exactRatio!==1)return false;
 const signature=s=>JSON.stringify([s.timeN,s.timeD,s.keyLabel,s.measures.map(m=>m.map(e=>[e.note,e.dur,!!e.tieStart,!!e.tieStop,!!e.fermata]))]);
 return signature(a.state)===signature(b.state)&&a.state.timeN===original.state.timeN&&a.state.timeD===original.state.timeD;
}
async function aiImport(file,options={}){
  if(!file)return;busy();status('AI 악보 인식 준비 중…');
  try{const isPdf=/pdf$/i.test(file.type)||/\.pdf$/i.test(file.name||''),canvases=isPdf?await pdfScanCanvases(file):[await W.fileToCanvas(file,2200)],states=[],stats=[];let anyStaff=false;for(let i=0;i<canvases.length;i++){status(`${isPdf?'PDF':'이미지'} ${i+1}/${canvases.length} · 오선 찾는 중…`);const v=canvases[i].vectorScore;let source=canvases[i],shadowCandidate=false;if(!isPdf){const light=improvePhotoLighting(source);shadowCandidate=!!light.proof&&source.width>=800;source=light.canvas;if(light.proof)status('촬영 그림자 보정 중…');const corrected=straightenStaffPhoto(source);source=enlargeSmallPhoto(corrected.canvas);if(corrected.proof)status('촬영 기울기 보정 · 오선 재분석 중…');}let r=await recognizeCanvas(source,file.name,i,v||canvases[i].opticalRetry,false,!isPdf,shadowCandidate);
      if(shadowCandidate){
        const original=r.analysisDetail;
        if(!r.ok&&original&&original.staves>=3&&original.noteCount>=10){
          status('그림자 악보 크기별 교차 판독 중…');
          const a=await recognizeCanvas(shadowRetryInput(canvases[i],670),file.name,i,null,false,true,true);
          const b=await recognizeCanvas(shadowRetryInput(canvases[i],790),file.name,i,null,false,true,true);
          if(shadowRetryAgrees(a,b,original)){r=a;r.analysisDetail={...a.analysisDetail,shadowScaleConsensus:true};}
        }
        if(r.analysisDetail)W.dispatchEvent(new CustomEvent('ulmoa:omr-analysis',{detail:r.analysisDetail}));
      }
      if(!r.ok&&v){
        const state={...W.emptyState(),title:W.fileBaseName(file.name),pageOrientation:'landscape',timeN:v.timeN,timeD:v.timeD,keyLabel:v.keyLabel,measures:v.measures};
        const quality=measureQa(state);
        r={staffDetected:true,ok:true,state,staves:v.staves,noteCount:v.noteCount,restCount:v.restCount,avgConfidence:1,quality,segmentation:'embedded-glyph'};
        W.dispatchEvent(new CustomEvent('ulmoa:omr-analysis',{detail:{...r,accepted:true,version:'702-vector',candidateDiagnostics:[],evidence:'embedded notation and printed paths'}}));
      }
      if(!r.ok&&canvases[i].opticalRetry){status('원본 PDF 고해상도 마디·음표 재검증 중…');r=await recognizeCanvas(canvases[i].opticalRetry,file.name,i,null,true);}
      anyStaff=anyStaff||r.staffDetected;if(r.staffDetected&&!r.ok){stopped(r.reason);status('⚠ '+r.reason,'warn');return;}if(r.ok){states.push(r.state);stats.push(r);}else if(options.strictStaff){const reason=(i+1)+'쪽에서 일반 오선 악보를 찾지 못했습니다. 계이름·하트 악보라면 OCR 방식을 선택해 주세요.';stopped(reason);status('⚠ '+reason,'warn');return;}}if(anyStaff&&states.length){if(states.length!==canvases.length){const reason='일부 페이지를 읽지 못해 전체 변환을 중단했습니다.';stopped(reason);status('⚠ '+reason,'warn');return;}const merged=W.mergeImportedStates(states,file.name);if(!merged)throw new Error('AI 인식 결과를 합치지 못했습니다.');W.resetActiveLibrary();W.loadState(merged);const notes=stats.reduce((a,v)=>a+v.noteCount,0),staves=stats.reduce((a,v)=>a+v.staves,0),avg=stats.reduce((a,v)=>a+v.avgConfidence,0)/stats.length;preview(W.summariseImportedState(merged),`AI OMR β · ${staves}줄 · ${merged.measures.length}마디 · 음표 ${notes}개 · ${stats.some(v=>v.segmentation==='embedded-glyph')?'PDF 기호 직접 분석 포함':'평균 신뢰도 '+Math.round(avg*100)+'%'}`);const review=stats.filter(v=>v.lyricReview).reduce((a,v)=>({filled:a.filled+v.lyricReview.filled,total:a.total+v.lyricReview.total}),{filled:0,total:0});status(`✓ AI 악보 초안 완료 · ${merged.measures.length}마디.${review.total?' 한글 1절 가사 '+review.filled+'/'+review.total+'개 배치 · 불일치 음절은 빈칸. 원본 가사 확인 필요.':''} 저장 전 원본과 계이름·리듬·쉼표·임시표를 대조해 주세요.`,'ok');return;}if(!options.strictStaff&&typeof legacyImport==='function'){status('오선보가 아니라 기존 계이름/OCR 방식으로 전환합니다…');return legacyImport(file);}throw new Error('악보 인식 방식을 선택하지 못했습니다.');}
  catch(err){console.error(err);const msg=err?.message||String(err);stopped(msg);status('분석 실패: '+msg,'warn');preview('');}
}

if(new URLSearchParams(location.search).get('aiomr')==='702'){
  for(const n of document.querySelectorAll('body *')){
    if(n.children.length===0&&/v6\.78\s*BETA/.test(n.textContent||'')){n.textContent='v7.02 AI OMR BETA · 오선·음표 모양 교차검증';break;}
  }
}
const input=el('imageScoreFile');if(input){if(!el('scoreRecognitionMode'))input.onchange=async e=>{const f=e.target.files?.[0];if(!f)return;await aiImport(f);e.target.value='';};else if(new URLSearchParams(location.search).get('aiomr')==='702')input.onchange=e=>W.runMainScoreImport(e.target.files[0]);input.dataset.aiOmr='v702';}
W.importScoreFromFileAI=aiImport;
const st=el('imageStatus');if(st){st.className='status ok';st.innerHTML='🤖 <b>AI 악보인식 β 준비됨</b> · 모바일용 로컬 인식 모듈을 사용하고, 품질 검증 실패 시 잘못된 악보를 만들지 않고 중단합니다.';}
console.info('[Ulmoa] AI OMR v7.02 ready',{ort:ORT_VERSION,model:'fp16-public-domain',adaptiveThreshold:true,hybridBarlines:true,scanEnhancement:true,beatPartition:true,dualPass:true,visualMeasureFit:true,barConsensus:true,doReMiRegression:true,sharedConsensus:true,cvHybrid:true,fixtureE2E:true,primaryMeasureConsensus:true});
