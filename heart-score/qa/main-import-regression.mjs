// Host merge + strict recognition routing regression: no model accuracy claim.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const ai=fs.readFileSync(new URL('../omr-ai-v702.js',import.meta.url),'utf8');
const merge=host.match(/function mergeImportedStates\([^\n]+/)[0];
const f=new Function('emptyState','fileBaseName',merge+';return mergeImportedStates')(()=>({timeN:4,timeD:4}),x=>x);
const x={title:'Test',timeN:3,timeD:4,keyLabel:'G',pageOrientation:'landscape',measures:[[{note:'솔',dur:3}]]};
assert.equal(f([x,x]).timeN,3);assert.equal(f([x,x]).keyLabel,'G');assert.equal(f([x,x]).measures.length,2);assert.equal(f([x,null]),null);assert.throws(()=>f([x,{...x,timeN:4}]),/박자표/);
assert.match(host,/await import\('\.\/omr-ai-v702\.js\?v=20261207-pickup-frame'\)/);assert.match(host,/strictStaff:true/);assert.match(ai,/states.length!==canvases.length/);assert.match(host,/pdf.numPages>maxPages/);assert.match(ai,/\?null:buildCvHybrid/);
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
