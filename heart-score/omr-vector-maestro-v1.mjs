// Read embedded Maestro glyphs and printed paths, never infer a song from its name.
// Restricted to straight, single-treble-staff notation with supported symbols.
export function readMaestroPage(ops,OPS,fontNames,makeEvent){
 const glyphs=[],paths=[],curves=[],stack=[];let f='',size=1,m=null,x=0,y=0,scale=1,tx=0,ty=0;
 const known=id=>/(?:^|\+)Maestro$/i.test(fontNames[id]||'');
 for(let i=0;i<ops.fnArray.length;i++){
  const op=ops.fnArray[i],a=ops.argsArray[i]||[];
  if(op===OPS.save)stack.push([scale,tx,ty]);
  if(op===OPS.restore){if(!stack.length)return null;[scale,tx,ty]=stack.pop();}
  if(op===OPS.transform){if(a[1]||a[2]||a[0]<=0||Math.abs(a[0]-a[3])>.001)return null;tx+=a[4]*scale;ty+=a[5]*scale;scale*=a[0];}
  if(op===OPS.setFont){f=a[0];size=a[1];}
  if(op===OPS.beginText){m=[1,0,0,1,0,0];x=0;y=0;}
  if(op===OPS.setTextMatrix){m=a;x=0;y=0;}
  if(op===OPS.moveText||op===OPS.setLeadingMoveText){x+=a[0];y+=a[1];}
  if(op===OPS.showText&&known(f)){
   if(!m||m[1]||m[2]||m[0]<=0||m[3]<=0||Math.abs(m[0]-m[3])>.001)return null;
   let advance=0;
   for(const g of a[0]){
    if(typeof g==='number'){advance-=g*size/1000;continue;}
    const c=g.unicode?.codePointAt(0);if(!c||g.unicode.length!==1)return null;
    if(!g.isSpace)glyphs.push({c:c>=0xf000?c-0xf000:c,x:tx+scale*(m[4]+(x+advance)*m[0]),y:ty+scale*(m[5]+y*m[3]),w:scale*g.width*size*m[0]/1000,s:scale*m[0]*size/4});
    advance+=g.width*size/1000;
   }
  }
  if(op===OPS.constructPath&&a[0]?.length===2&&a[0][0]===OPS.moveTo&&a[0][1]===OPS.lineTo&&a[1]?.length===4)paths.push(a[1].map((v,j)=>v*scale+(j%2?ty:tx)));
  if(op===OPS.constructPath&&a[0]?.length===5&&a[0][0]===OPS.moveTo&&a[0][1]===OPS.curveTo&&a[0][2]===OPS.lineTo&&a[0][3]===OPS.curveTo&&a[1]?.length===18)curves.push(a[1].map((v,j)=>v*scale+(j%2?ty:tx)));
 }
 if(!glyphs.length)return null;
 const supported=new Set([0x26,0x23,0x63,0x33,0x34,0xcf,0xfa,0x77,0xce,0x2e,0x55,0x6a,0x4a]);
 if(glyphs.some(g=>!supported.has(g.c)))return null;
 const clefs=glyphs.filter(g=>g.c===0x26).sort((a,b)=>b.y-a.y);
 if(!clefs.length||clefs.length>40)return null;
 const allEvents=glyphs.filter(g=>[0xcf,0xfa,0x77,0xce].includes(g.c));
 if(!allEvents.length)return null;
 const cluster=(arr,t)=>{const out=[];for(const v of arr.sort((a,b)=>a-b)){const last=out.at(-1);if(last&&v-last.at(-1)<=t)last.push(v);else out.push([v]);}return out.map(a=>a.reduce((s,v)=>s+v,0)/a.length);};
 const rows=[],used=new Set(),curveEvents=[];let meter=null,key=null;
 const names=['도','레','미','파','솔','라','시'];
 for(const clef of clefs){
  const s=clef.s,bot=clef.y-s,top=bot+4*s;
  const h=paths.filter(([x1,y1,x2,y2])=>Math.abs(y1-y2)<.08&&Math.abs(x2-x1)>s*22&&Math.abs(y1-(bot+2*s))<s*2.2);
  const ys=cluster(h.map(a=>a[1]),s*.2);
  if(ys.length!==5||ys.some((y,i)=>Math.abs(y-(bot+i*s))>s*.14))return null;
  const left=Math.min(...h.map(a=>Math.min(a[0],a[2]))),right=Math.max(...h.map(a=>Math.max(a[0],a[2])));
  const local=glyphs.filter(g=>Math.abs(g.y-clef.y)<s*7&&g.x>=left&&g.x<=right+s);
  if(local.filter(g=>g.c===0x26).length!==1)return null;
  const evs=local.filter(g=>[0xcf,0xfa,0x77,0xce].includes(g.c)).sort((a,b)=>a.x-b.x);
  if(!evs.length||evs.some(g=>used.has(g)))return null;
  evs.forEach(g=>used.add(g));
  const before=local.filter(g=>g.x<evs[0].x);
  const sharps=before.filter(g=>g.c===0x23).length;
  if(sharps>7||local.filter(g=>g.c===0x23).length!==sharps)return null;
  if(key===null)key=sharps;else if(key!==sharps)return null;
  let newMeter=null;
  if(before.some(g=>g.c===0x63))newMeter=4;
  else if(before.some(g=>g.c===0x33)&&before.some(g=>g.c===0x34))newMeter=3;
  if(newMeter){if(meter&&meter!==newMeter)return null;meter=newMeter;}
  if(!meter)return null;
  const bars=cluster(paths.filter(([x1,y1,x2,y2])=>Math.abs(x1-x2)<.08&&Math.abs(Math.min(y1,y2)-bot)<s*.15&&Math.abs(Math.max(y1,y2)-top)<s*.15&&x1>evs[0].x&&x1<=right+s*.2).map(a=>a[0]),s*.85);
  if(!bars.length||Math.abs(bars.at(-1)-right)>s)return null;
  const dots=local.filter(g=>g.c===0x2e),fermata=local.filter(g=>g.c===0x55),flags=local.filter(g=>g.c===0x6a||g.c===0x4a),usedDots=new Set(),usedFermata=new Set(),usedFlags=new Set();
  const result=[];let events=[],bi=0;
  for(const g of evs){
   while(bi<bars.length&&g.x>bars[bi]){if(!events.length)return null;result.push(events);events=[];bi++;}
   if(bi>=bars.length)return null;
   const k=Math.round((g.y-bot)/(s/2)),degree=2+k,oct=4+Math.floor(degree/7),pc=((degree%7)+7)%7;
   if(g.c!==0xce&&(Math.abs(g.y-bot-k*s/2)>s*.13||oct<3||oct>5))return null;
   let dur=({207:1,250:2,119:4,206:1})[g.c];
   // Beam evidence from actual printed stem and horizontal beam strokes.
   if(g.c===0xcf){
    const stems=paths.filter(([x1,y1,x2,y2])=>Math.abs(x1-x2)<.08&&Math.min(Math.abs(x1-g.x),Math.abs(x1-(g.x+g.w)))<s*.25&&Math.min(Math.abs(y1-g.y),Math.abs(y2-g.y))<s*.35&&Math.abs(y1-y2)>s*2.3&&Math.abs(y1-y2)<s*5.5);
    if(!stems.length)return null;
    const stem=stems[0],tip=Math.abs(stem[1]-g.y)>Math.abs(stem[3]-g.y)?stem[1]:stem[3],sx=stem[0];
    const strokes=paths.filter(([x1,y1,x2,y2])=>Math.abs(y1-y2)<.08&&Math.abs(x2-x1)>s*.7&&Math.abs(x2-x1)<(right-left)*.4&&sx>=Math.min(x1,x2)-s*.18&&sx<=Math.max(x1,x2)+s*.18&&Math.abs(y1-tip)<s*1.55);
    const bands=[];for(const v of strokes.map(a=>a[1]).sort((a,b)=>a-b)){const last=bands.at(-1);if(last&&v-last.at(-1)<=s*.14)last.push(v);else bands.push([v]);}const groups=bands.filter(b=>b.at(-1)-b[0]>=s*.20);
    if(groups.length>2)return null;
    const flag=flags.filter(v=>Math.abs(v.x-sx)<s*.25&&Math.abs(v.y-tip)<s*1.45);
    if(flag.length>1||flag.length&&groups.length)return null;
    if(flag.length){if(usedFlags.has(flag[0]))return null;usedFlags.add(flag[0]);}
    dur=1/2**(groups.length+flag.length);
   }
   const dot=dots.filter(d=>d.x>g.x+g.w*.75&&d.x<g.x+g.w+s*1.1&&Math.abs(d.y-g.y)<s*.7);
   if(dot.length>1)return null;
   if(dot.length){if(usedDots.has(dot[0]))return null;usedDots.add(dot[0]);dur*=1.5;}
   const sharpOrder=[3,0,4,1,5,2,6];
   const note=g.c===0xce?'쉼':(oct===3?'낮은':oct===5?'높은':'')+names[pc]+(sharpOrder.slice(0,key).includes(pc)?'#':'');
   const e=makeEvent(note,dur,'');
   const ff=fermata.filter(d=>Math.abs((d.x+d.w/2)-(g.x+g.w/2))<s*.85&&d.y>=g.y+s*.8&&d.y<g.y+s*7);
   if(ff.length>1)return null;if(ff.length){usedFermata.add(ff[0]);e.fermata=true;}
   events.push(e);if(g.c!==0xce)curveEvents.push({e,x:g.x+g.w/2,y:g.y,s,row:rows.length});
  }
  if(!events.length||bi!==bars.length-1||usedDots.size!==dots.length||usedFermata.size!==fermata.length||usedFlags.size!==flags.length)return null;
  result.push(events);rows.push(result);
 }
 if(used.size!==allEvents.length)return null;
 // Preserve curved notation only when both printed endpoints map uniquely
 // to successive notes of the same staff. Different pitches are slurs.
 for(const c of curves){
   const find=(x,y)=>curveEvents.filter(v=>Math.abs(v.x-x)<v.s*.95&&Math.abs(v.y-y)<v.s*3.2).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x));
   const start=find(c[0],c[1]),end=find(c[6],c[7]);
   if(!start.length||!end.length)return null;
   const a=start[0],b=end[0],i=curveEvents.indexOf(a);
   if(curveEvents[i+1]!==b||a.row!==b.row)return null;
   if(a.e.note===b.e.note){a.e.tieStart=true;b.e.tieStop=true;}
   else{a.e.slurStart=true;b.e.slurStop=true;}
 }
 const measures=rows.flat(),sums=measures.map(m=>m.reduce((a,e)=>a+e.dur,0));
 if(sums.some(n=>n<=0||n>meter+.001))return null;
 const short=sums.map((v,i)=>v<meter-.001?i:-1).filter(i=>i>=0);
 if(short.length&&(short[0]!==0||short.length>2||short.length===2&&Math.abs(sums[short[0]]+sums[short[1]]-meter)>.001))return null;
 return {timeN:meter,timeD:4,keyLabel:['C','G','D','A','E','B','F#','C#'][key],measures,staves:rows.length,noteCount:allEvents.filter(g=>g.c!==0xce).length,restCount:allEvents.filter(g=>g.c===0xce).length};
}
