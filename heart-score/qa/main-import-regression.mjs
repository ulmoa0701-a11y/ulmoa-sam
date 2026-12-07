// Host merge + strict recognition routing regression: no model accuracy claim.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const ai=fs.readFileSync(new URL('../omr-ai-v702.js',import.meta.url),'utf8');
const merge=host.match(/function mergeImportedStates\([^\n]+/)[0];
const f=new Function('emptyState','fileBaseName',merge+';return mergeImportedStates')(()=>({timeN:4,timeD:4}),x=>x);
const x={title:'Test',timeN:3,timeD:4,keyLabel:'G',pageOrientation:'landscape',measures:[[{note:'솔',dur:3}]]};
assert.equal(f([x,x]).timeN,3);assert.equal(f([x,x]).keyLabel,'G');assert.equal(f([x,x]).measures.length,2);assert.equal(f([x,null]),null);assert.throws(()=>f([x,{...x,timeN:4}]),/박자표/);
assert.match(host,/await import\('\.\/omr-ai-v702\.js\?v=20261208-korean-staff'\)/);assert.match(host,/strictStaff:true/);assert.match(ai,/states.length!==canvases.length/);assert.match(host,/pdf.numPages>maxPages/);assert.match(ai,/\?null:buildCvHybrid/);
console.log('PASS: merge metadata, page omission rejection, mixed meter rejection, default AI route, PDF page limit, non-4/4 hybrid guard');

// Empty visual measure recovery: only exact independent boundaries and ink.
const recoverSource=ai.slice(ai.indexOf('function recoverEmptyVisualMeasure('),ai.indexOf('function hasLostMeasureConsensus('));
const recovery=new Function('measureQa','musicalEvents','scanConnectedHeads','visualBarCandidates','recoverFaintBarlines',recoverSource+';return recoverEmptyVisualMeasure')(
  x=>({exactRatio:x.measures.every(m=>m.reduce((s,e)=>s+e.dur,0)===4)?1:0}),
  x=>x,staff=>staff.heads,(_g,_w,_h,line)=>line.ink,()=>[]);
const n={note:'do',dur:4}, k={note:'re',dur:4}, state=measures=>({state:{timeN:4,timeD:4,measures},noteCount:2});
const visual={...state([[],[n,k]]),barGeometry:{perLine:[2]}},model=state([[n],[k]]),beat=state([[n],[k]]);
const line={fragment:[{ir:{kind:'note'}},{ir:{kind:'note'}}],input:{box:{}},ink:[{x:50,side:0}]};
const staff={spacing:10,heads:[{x:20},{x:80}]};
const run=(v=visual,m=model,b=beat,l=line,st=staff)=>recovery(v,m,b,[l],[st],null,100,100);
assert.equal(run()?.emptyVisualRecovered,true);
assert.equal(run(visual,model,state([[k],[n]])),null);
assert.equal(run(visual,model,beat,{...line,ink:[{x:20,side:0}]}),null);
assert.equal(run(visual,model,beat,line,{...staff,heads:[{x:20}]}),null);
assert.equal(run({...visual,state:model.state}),null);
assert.equal(run(visual,model,state([[{...n,dur:2}],[k]])),null);
console.log('PASS: empty visual measure recovery, exact agreement, ink boundary, head count, fail closed');

const lostSource=ai.slice(ai.indexOf('function hasLostMeasureConsensus('),ai.indexOf('function recoverLostVisualMeasures('));
const lost=new Function('measureQa',lostSource+';return hasLostMeasureConsensus')(x=>({exactRatio:x.measures.every(m=>m.reduce((s,e)=>s+e.dur,0)===4)?1:0}));
assert.equal(lost(state([[n,k]]),model,beat),true);
assert.equal(lost(model,model,beat),false);
assert.equal(lost(state([[n,k]]),model,state([[k],[n]])),false);
assert.equal(lost(state([[n,k]]),model,state([[{...n,dur:2}],[k]])),false);
console.log('PASS: conflicting exact measure count rejects incomplete import');

const recovery2Source=ai.slice(ai.indexOf('function recoverLostVisualMeasures('),ai.indexOf('function recoverPrintedPickup('));
const recovery2=new Function('hasLostMeasureConsensus','measureQa','musicalEvents','scanConnectedHeads','visualBarCandidates','recoverFaintBarlines',recovery2Source+';return recoverLostVisualMeasures')(lost,x=>({exactRatio:x.measures.every(m=>m.reduce((s,e)=>s+e.dur,0)===4)?1:0}),x=>x,staff=>staff.heads,(_g,_w,_h,line)=>line.ink,()=>[]);
const v2=state([[n,k]]);
const run2=(v=v2,m=model,b=beat,l=line,st=staff)=>recovery2(v,m,b,[l],[st],null,100,100);
assert.equal(run2()?.lostVisualRecovered,true);
assert.deepEqual(run2()?.barGeometry.perLine,[2]);
assert.equal(run2(v2,model,beat,{...line,ink:[]}),null);
assert.equal(run2(v2,model,state([[k],[n]])),null);
assert.equal(run2(v2,model,beat,line,{...staff,heads:[{x:20}]}),null);
console.log('PASS: per-row recovery requires physical boundaries and exact agreement');

const rest={note:'rest',dur:4};
const rmodel=state([[n],[rest]]);
const rempty={...state([[],[n,rest]]),barGeometry:{perLine:[2]}};
const rline={...line,fragment:[{ir:{kind:'note'},x:20},{ir:{kind:'rest'},x:80}]};
assert.equal(run2(rempty,rmodel,rmodel,rline)?.lostVisualRecovered,true);
assert.equal(run2(rempty,rmodel,rmodel,{...rline,fragment:[rline.fragment[0],{ir:{kind:'rest'},x:45}]}),null);
console.log('PASS: rest recovery requires visible symbol at decoded position');

const pickupSource=ai.slice(ai.indexOf('function recoverPrintedPickup('),ai.indexOf('function removePageFrame('));
const pickup=new Function('measureQa',pickupSource+';return recoverPrintedPickup')(s=>({target:s.timeN,sums:s.measures.map(m=>m.reduce((a,e)=>a+e.dur,0)),over:s.measures.filter(m=>m.reduce((a,e)=>a+e.dur,0)>s.timeN).length}));
const pnote={note:'do',dur:1},pmodel={...state([[pnote],[n],[k]]),noteCount:3,avgConfidence:.95};
const pvisual={...pmodel,state:{...pmodel.state,measures:[[{...pnote,dur:4}],[n],[k]]}};
assert.equal(pickup(pmodel,pmodel,pvisual)?.pickupBeats,1);
assert.equal(pickup(pmodel,{...pmodel,state:{...pmodel.state,measures:[[{...pnote,dur:2}],[n],[k]]}},pvisual),null);
assert.equal(pickup(pmodel,pmodel,{...pvisual,state:{...pvisual.state,measures:[pvisual.state.measures[0],[k],[n]]}}),null);
console.log('PASS: verified first-measure pickup is preserved; no beat padding');

const wholeSource=ai.slice(ai.indexOf('function recoverWholeNotePitch('),ai.indexOf('function candidateScore('));
const wholeModel={...state([[{note:'B',dur:4}]]),noteCount:1};
const wholeHybrid={...state([[{note:'wrong',dur:4}]]),noteCount:1};
const wholeStaff={spacing:10,lines:[20,30,40,50,60],img:{},heads:[{x:50,y:40}]};
const wholeLine={fragment:[{ir:{kind:'note',pitch:{step:'B',octave:4,alter:0}},e:{note:'B',dur:4}}]};
const wholeRecover=(ink,form,ovals=[])=>new Function('measureQa','musicalEvents','scanConnectedHeads','scanHollowHeads','scanRhythm','W',wholeSource+';return recoverWholeNotePitch')(
  ()=>({exactRatio:1}),x=>x,s=>s.heads,()=>ovals,()=>form,{omrGrayAt:ink});
const goodInk=(im,x,y)=>Math.abs(x-50)<=6&&Math.abs(y-40)<=4?0:255;
const wrongInk=(im,x,y)=>Math.abs(x-50)<=6&&Math.abs(y-30)<=4?0:255;
assert.equal(wholeRecover(goodInk,{dur:4,hollow:true,stem:null})(wholeModel,wholeModel,wholeHybrid,[wholeLine],[wholeStaff])?.wholePitchRecovered,true);
assert.equal(wholeRecover(wrongInk,{dur:4,hollow:true,stem:null})(wholeModel,wholeModel,wholeHybrid,[wholeLine],[wholeStaff]),null);
assert.equal(wholeRecover(goodInk,{dur:1,hollow:false})(wholeModel,wholeModel,wholeHybrid,[wholeLine],[wholeStaff]),null);
console.log('PASS: whole-note pitch recovery requires printed ink at the same staff height');

const {readMaestroPage}=await import('../omr-vector-maestro-v1.mjs');
const OP=Object.fromEntries(['beginText','setFont','setTextMatrix','showText','endText','constructPath','moveTo','lineTo','save','restore','transform','moveText','setLeadingMoveText','curveTo'].map((k,i)=>[k,i+1]));
const ops={fnArray:[],argsArray:[]};
const put=(n,a)=>{ops.fnArray.push(OP[n]);ops.argsArray.push(a);};
const glyph=(code,x,y)=>{put('beginText',[]);put('setFont',['music',1]);put('setTextMatrix',[40,0,0,40,x,y]);put('showText',[[{unicode:String.fromCodePoint(0xf000+code),width:319}]]);put('endText',[]);};
const lineV=(x1,y1,x2,y2)=>put('constructPath',[[OP.moveTo,OP.lineTo],[x1,y1,x2,y2]]);
for(let i=0;i<5;i++)lineV(0,100+i*10,500,100+i*10);
lineV(250,100,250,140);lineV(500,100,500,140);
glyph(0x26,10,110);glyph(0x23,35,140);glyph(0x33,48,130);glyph(0x34,48,110);
glyph(0xce,90,120);glyph(0xce,145,120);glyph(0xcf,190,75);lineV(202.76,75,202.76,110);
glyph(0xcf,280,105);lineV(292.76,105,292.76,140);
glyph(0xcf,350,110);lineV(362.76,110,362.76,145);
glyph(0xcf,420,125);lineV(432.76,125,432.76,160);
const ev=(note,dur,lyric)=>({note,dur,lyric});
const v=readMaestroPage(ops,OP,{music:'TEST+Maestro'},ev);
assert.equal(v?.keyLabel,'G');assert.equal(v?.timeN,3);
assert.deepEqual(v?.measures.map(m=>m.map(e=>[e.note,e.dur])),[[['쉼',1],['쉼',1],['낮은솔',1]],[['파#',1],['솔',1],['높은도',1]]]);
assert.equal(readMaestroPage(ops,OP,{music:'OtherFont'},ev),null);
const malformed={fnArray:ops.fnArray.slice(0,-1),argsArray:ops.argsArray.slice(0,-1)};
assert.equal(readMaestroPage(malformed,OP,{music:'TEST+Maestro'},ev),null);
console.log('PASS: embedded glyphs preserve 3/4, key signature, lower octave, rests; wrong font and missing stem rejected');

const {estimateStaffSkew}=await import('../omr-photo-geometry-v1.mjs');
function staffImage(angle){
 const w=600,h=480,data=new Uint8ClampedArray(w*h*4).fill(255),slope=Math.tan(angle*Math.PI/180);
 for(const start of [90,250])for(let k=0;k<5;k++)for(let x=45;x<555;x++){
  const y=Math.round(start+k*12+(x-300)*slope);
  for(let dy=0;dy<2;dy++){const i=((y+dy)*w+x)*4;data[i]=data[i+1]=data[i+2]=0;}
 }
 return {width:w,height:h,data};
}
assert.equal(estimateStaffSkew(staffImage(0)),null);
for(const a of [-10,-7,-3,2,5,7,10])assert.ok(Math.abs(estimateStaffSkew(staffImage(a))?.degrees-a)<.3);
const filterCode=ai.slice(ai.indexOf('function filterMainInputs('),ai.indexOf('function choosePreprocess('));
const filter=new Function(filterCode+';return filterMainInputs')();
const input=(y,system=0)=>({box:{x:30,y,w:500,h:120,padUp:20,lineSpacing:10,system}});
assert.equal(filter({inputs:[input(0),input(140)]},600).length,2);
assert.equal(filter({inputs:[input(0),input(65)]},600).length,1);
console.log('PASS: tilt correction and widely separated staff rows; close stacked voices remain excluded');
const lyricCode=host.slice(host.indexOf('function attachOcrToOmr('),host.indexOf('async function importScoreFromFile('));
const attach=new Function('extractTitleFromOcr','omrOcrWords','isHangulWord',lyricCode+';return attachOcrToOmr')(()=>'',d=>d.words,s=>/[가-힣]/.test(s));
const evs=Array.from({length:4},(_,i)=>({x:50+i*30,event:{note:'도',lyric:''}}));
const lyricWord=(text,x,cy)=>({text,conf:98,cx:x,cy,x0:x-5,x1:x+5,y0:cy-5,y1:cy+5});
attach({state:{},systems:[{staff:{spacing:10,x0:0,x1:200,lines:[0,10,20,30,40]},events:evs}]},{words:[...['도','미','라','도'].map((t,i)=>lyricWord(t,50+i*30,58)),...['가','나','다','라'].map((t,i)=>lyricWord(t,50+i*30,75))]},'');
assert.deepEqual(evs.map(e=>e.event.lyric),['도','미','라','도']);
console.log('PASS: Korean note-like syllables are retained; separate verses are not merged');

const paddedCode=ai.slice(ai.indexOf('function hasPaddedPickup('),ai.indexOf('function candidateScore('));
const mkQa=s=>({target:3,sums:s.measures.map(m=>m.reduce((a,e)=>a+e.dur,0)),exactRatio:s.measures.filter(m=>m.reduce((a,e)=>a+e.dur,0)===3).length/s.measures.length});
const rawPickup={noteCount:4,state:{measures:[[{note:'D',dur:1}],[{note:'G',dur:3}],[{note:'B',dur:3}],[{note:'A',dur:3}]]}};
const padded={noteCount:4,segmentation:'visual-fit',state:{measures:[[{note:'D',dur:3}],[{note:'G',dur:1},{note:'B',dur:2}],[{note:'A',dur:3}]]}};
const rows=[{fragment:[1,2,3,4]}],staffs=[{spacing:10,heads:[{x:50},{x:100},{x:160},{x:220}]}];
const guard=bars=>new Function('measureQa','musicalEvents','scanConnectedHeads','visualBarCandidates',paddedCode+';return hasPaddedPickup')(mkQa,x=>x,s=>s.heads,()=>bars);
assert.equal(guard([{x:75,side:0}])(padded,rawPickup,rows,staffs,null,250,200),true);
assert.equal(guard([{x:105,side:0}])(padded,rawPickup,rows,staffs,null,250,200),false);
assert.equal(guard([{x:75,side:0}])({...padded,segmentation:'optical-pickup'},rawPickup,rows,staffs,null,250,200),false);
console.log('PASS: printed pickup bar prevents false success from padded first measure');

const {normalizePaperLighting}=await import('../omr-photo-geometry-v1.mjs');
const uniform=staffImage(0);
assert.equal(normalizePaperLighting(uniform),null);
const shaded=staffImage(0);
for(let y=0;y<shaded.height;y++)for(let x=0;x<shaded.width;x++){
 const i=(y*shaded.width+x)*4,g=.57+.43*x/(shaded.width-1);
 for(let c=0;c<3;c++)shaded.data[i+c]=Math.round(shaded.data[i+c]*g);
}
const correctedLight=normalizePaperLighting(shaded);
assert.ok(correctedLight);
assert.ok(correctedLight.data[4*(20*shaded.width+20)]>230);
assert.equal(correctedLight.data[4*(90*shaded.width+300)],0);
assert.match(ai,/photoBeatConflict=photo&&built.segmentation/);
assert.match(ai,/accepted:!photoBeatConflict/);
console.log('PASS: paper lighting correction preserves printed ink; photo rhythm conflicts fail closed');

const shadowCode=ai.slice(ai.indexOf('function shadowRetryAgrees('),ai.indexOf('async function aiImport('));
const shadowAgree=new Function(shadowCode+';return shadowRetryAgrees')();
const ss={timeN:4,timeD:4,keyLabel:'C',measures:[[{note:'C',dur:1},{note:'D',dur:1},{note:'E',dur:2}]]};
const sr={ok:true,staves:3,noteCount:3,state:ss,quality:{exactRatio:1}};
assert.equal(shadowAgree(sr,sr,sr),true);
assert.equal(shadowAgree(sr,{...sr,noteCount:2},sr),false);
assert.equal(shadowAgree(sr,{...sr,staves:2},sr),false);
assert.equal(shadowAgree(sr,{...sr,state:{...ss,measures:[[{note:'D',dur:1},{note:'C',dur:1},{note:'E',dur:2}]]}},sr),false);
assert.equal(shadowAgree(sr,{...sr,quality:{exactRatio:.9}},sr),false);
assert.match(ai,/packedRows.length!==3/);
assert.match(ai,/large-plain-staff/);
console.log('PASS: shadow retry requires two exact musical signatures, equal staff and note counts; disputed lyric cells remain blank');
