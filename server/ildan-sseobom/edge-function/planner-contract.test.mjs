import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateRows,validateDay,dateOK,validateWeekdays} from './planner-contract.mjs';
import {practicePlanner} from './practice-planner.ts';
const sample=[{id:'p1',time:'11:00',name:'공부',optional:false},{id:'p2',time:'16:00',name:'운동',optional:false}];
test('date and plan validation, invalid time and duplicate row IDs rejected',()=>{assert(dateOK('2026-12-25'));assert(!dateOK('2026-02-31'));assert.throws(()=>validateRows([...sample,{...sample[0]}]));assert.throws(()=>validateRows([{...sample[0],time:'25:00'}]));});
test('original plan kept separately from time and activity changes',()=>{let d=validateDay({rows:sample,records:{p1:{status:'moved',actualTime:'14:00',actualName:'공부'},p2:{status:'changed',actualTime:'17:00',actualName:'산책'}},extras:[{id:'x1',actualTime:'19:00',actualName:'독서'}]});assert.equal(d.rows[0].time,'11:00');assert.equal(d.records.p1.actualTime,'14:00');assert.equal(d.rows[1].name,'운동');assert.equal(d.records.p2.actualName,'산책');assert.equal(d.extras.length,1);assert.throws(()=>validateDay({...d,records:{x:{status:'done',actualTime:'11:00',actualName:'공부'}}}));});
const tables=new Map(),store=k=>{if(!tables.has(k))tables.set(k,[]);return tables.get(k)};
function db(){return {from(table){let filters=[],op='select',payload=null;const xs=store(table);const q={select(){return q},eq(k,v){filters.push(x=>x[k]===v);return q},gte(k,v){filters.push(x=>x[k]>=v);return q},lte(k,v){filters.push(x=>x[k]<=v);return q},order(){return q},update(p){op='update';payload=p;return q},insert(p){op='insert';payload=p;return q},maybeSingle(){return Promise.resolve(query(true))},then(ok,err){return Promise.resolve(query(false)).then(ok,err)}};function query(single){let found=xs.filter(x=>filters.every(f=>f(x)));if(op==='insert'){const r={revision:1,...payload};if(xs.some(x=>x.student_id===r.student_id&&(table.endsWith('settings')||x.day===r.day)))return {data:null,error:'duplicate'};xs.push(r);found=[r]}if(op==='update')found.forEach(x=>Object.assign(x,payload));return {data:single?(found[0]||null):found,error:null}}return q}}}
const admin=db(),seal=async v=>({nonce:'mock',ciphertext:JSON.stringify(v)}),open=async(n,c)=>JSON.parse(c);
const call=(role,uid,path,b,assigned='t1')=>practicePlanner({apiName:path.split('?')[0],request:new Request('https://test.invalid/'+path,{method:b?'POST':'GET'}),admin,uid,member:{role,therapist_id:assigned},send:(payload,status=200)=>({status,...payload}),body:async()=>b,seal,open,checkStudent:async (db,s,t)=>s==='s1'&&t==='t1'});
const query='practice-planner?from=2026-12-21&to=2026-12-27';
test('access, activation, private records, explicit sharing, revocation, revision conflict',async()=>{assert.equal((await call('parent','p1',query)).status,403);assert.equal((await call('therapist','t2',query+'&studentId=s1')).status,403);assert.equal((await call('student','s1',query)).enabled,false);assert.equal((await call('therapist','t1','practice-planner-enable',{studentId:'s1',enabled:true,rows:sample})).enabled,true);assert.equal((await call('student','s1',query)).rows.length,2);const data={rows:sample,records:{p1:{status:'moved',actualTime:'14:00',actualName:'공부'}},extras:[]};const first=await call('student','s1','practice-planner-day',{day:'2026-12-25',revision:0,shared:false,data});assert.equal(first.revision,1);assert.equal((await call('therapist','t1',query+'&studentId=s1')).days.length,0);assert.equal((await call('student','s1',query)).days[0].records.p1.actualTime,'14:00');const second=await call('student','s1','practice-planner-day',{day:'2026-12-25',revision:1,shared:true,data});assert.equal(second.revision,2);assert.equal((await call('therapist','t1',query+'&studentId=s1')).days.length,1);assert.equal((await call('student','s1','practice-planner-day',{day:'2026-12-25',revision:1,shared:true,data})).status,409);await call('student','s1','practice-planner-day',{day:'2026-12-25',revision:2,shared:false,data});assert.equal((await call('therapist','t1',query+'&studentId=s1')).days.length,0);assert.equal((await call('therapist','t1','practice-planner-day',{studentId:'s1',day:'2026-12-25',revision:3,shared:true,data})).status,403);});
test('optional review, unknown time, bounded choices',()=>{
 const raw={rows:sample,records:{p1:{status:'unknown',actualTime:'',actualName:'코딩'}},extras:[{id:'extra',actualTime:'',actualName:'독서'}],review:{focusId:'p1',reason:'changed',strategy:'small',feeling:'mixed'}};
 const d=validateDay(raw);assert.equal(d.records.p1.actualTime,'');assert.equal(d.extras[0].actualTime,'');assert.equal(d.review.strategy,'small');
 assert.throws(()=>validateDay({...raw,review:{strategy:'invalid'}}));assert.throws(()=>validateDay({...raw,review:{focusId:'not-a-plan'}}));assert.throws(()=>validateDay({...raw,review:{privateText:'no'}}));
 assert(!Object.hasOwn(validateDay({rows:sample,records:{},extras:[]}),'review'));
});
test('review is private, shared only explicitly, and retained by a legacy save',async()=>{
 const data={rows:sample,records:{p1:{status:'unknown',actualTime:'',actualName:'코딩'}},extras:[],review:{focusId:'p1',strategy:'small'}};
 const day='2026-12-26';assert.equal((await call('student','s1','practice-planner-day',{day,revision:0,shared:false,data})).revision,1);
 assert(!(await call('therapist','t1',query+'&studentId=s1')).days.some(d=>d.day===day));
 const {review,...legacy}=data;assert.equal((await call('student','s1','practice-planner-day',{day,revision:1,shared:true,data:legacy})).revision,2);
 assert.equal((await call('therapist','t1',query+'&studentId=s1')).days.find(d=>d.day===day).review.strategy,'small');
 assert.equal((await call('student','s1','practice-planner-day',{day,revision:2,shared:false,data:{...legacy,review:{}}})).revision,3);
 assert(!(await call('therapist','t1',query+'&studentId=s1')).days.some(d=>d.day===day));
 assert.equal((await call('student','s1',query)).days.find(d=>d.day===day).review.strategy,'');
});

test('weekday templates and day focus are bounded and compatible with legacy clients',async()=>{
 const override=[{id:'p3',time:'10:30',name:'코딩',optional:false}];
 assert.throws(()=>validateWeekdays({'7':override}));assert.throws(()=>validateWeekdays([]));
 assert.throws(()=>validateDay({rows:sample,records:{},extras:[],focusIds:['p1','p1']}));
 assert.throws(()=>validateDay({rows:sample,records:{},extras:[],focusIds:['missing']}));
 assert.deepEqual(validateDay({rows:sample,records:{},extras:[],focusIds:['p1']}).focusIds,['p1']);
 const before=await call('student','s1',query);
 const saved=await call('student','s1','practice-planner-template',{rows:sample,weekdays:{'2':override},revision:before.templateRevision});
 assert.equal(saved.status,200);
 assert.deepEqual((await call('student','s1',query)).weekdays['2'],override);
 assert.deepEqual((await call('therapist','t1',query+'&studentId=s1')).weekdays,{});
 const legacy=await call('student','s1','practice-planner-template',{rows:sample,revision:saved.revision});
 assert.equal(legacy.status,200);assert.deepEqual((await call('student','s1',query)).weekdays['2'],override);
 const day='2026-12-27',data={rows:sample,records:{},extras:[],focusIds:['p2'],review:{strategy:'small'}};
 assert.equal((await call('student','s1','practice-planner-day',{day,revision:0,shared:false,data})).status,200);
 assert(!(await call('therapist','t1',query+'&studentId=s1')).days.some(d=>d.day===day));
 assert.equal((await call('student','s1','practice-planner-day',{day,revision:1,shared:true,data:{rows:sample,records:{},extras:[]}})).status,200);
 const shared=(await call('therapist','t1',query+'&studentId=s1')).days.find(d=>d.day===day);
 assert.deepEqual(shared.focusIds,['p2']);assert.equal(shared.review.strategy,'small');
});
