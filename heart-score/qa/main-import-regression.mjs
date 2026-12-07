// Host merge + strict recognition routing regression: no model accuracy claim.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const host=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const ai=fs.readFileSync(new URL('../omr-ai-v702.js',import.meta.url),'utf8');
const merge=host.match(/function mergeImportedStates\([^\n]+/)[0];
const f=new Function('emptyState','fileBaseName',merge+';return mergeImportedStates')(()=>({timeN:4,timeD:4}),x=>x);
const x={title:'Test',timeN:3,timeD:4,keyLabel:'G',pageOrientation:'landscape',measures:[[{note:'솔',dur:3}]]};
assert.equal(f([x,x]).timeN,3);assert.equal(f([x,x]).keyLabel,'G');assert.equal(f([x,x]).measures.length,2);assert.equal(f([x,null]),null);assert.throws(()=>f([x,{...x,timeN:4}]),/박자표/);
assert.match(host,/await import\('\.\/omr-ai-v702\.js\?v=20261207-main'\)/);assert.match(host,/strictStaff:true/);assert.match(ai,/states.length!==canvases.length/);assert.match(host,/pdf.numPages>maxPages/);assert.match(ai,/\?null:buildCvHybrid/);
console.log('PASS: merge metadata, page omission rejection, mixed meter rejection, default AI route, PDF page limit, non-4/4 hybrid guard');
