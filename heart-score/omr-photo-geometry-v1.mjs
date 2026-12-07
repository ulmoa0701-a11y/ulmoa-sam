// Estimate a small in-plane rotation from repeated long horizontal ink lines.
// No guessed notes, no external requests, no modification of the source file.
export function estimateStaffSkew(img){
 const {width:w,height:h,data}=img;
 if(w<250||h<180)return null;
 const step=Math.max(1,Math.ceil(Math.max(w,h)/900)),xs=[],ys=[];
 for(let y=Math.round(h*.03);y<h*.97;y+=step)for(let x=Math.round(w*.06);x<w*.94;x+=step){
  const i=(y*w+x)*4;
  if(data[i+3]>180&&(data[i]*.299+data[i+1]*.587+data[i+2]*.114)<145){xs.push(x/step);ys.push(y/step);}
 }
 if(xs.length<300||xs.length>w*h/(step*step)*.19)return null;
 const range=Math.ceil(h/step+w/step*.14+10),offset=Math.ceil(w/step*.14+3),long=w/step*.30;
 function evaluate(deg){
  const slope=Math.tan(deg*Math.PI/180),bins=new Uint32Array(range);
  for(let i=0;i<xs.length;i++){const k=Math.round(ys[i]-slope*xs[i])+offset;if(k>=0&&k<range)bins[k]++;}
  let energy=0;const peaks=[];
  for(let i=1;i<bins.length-1;i++){
   const v=bins[i];if(v<long*.6)continue;
   energy+=v*v;
   if(v>=long&&v>=bins[i-1]&&v>bins[i+1])peaks.push(i);
  }
  return {deg,energy,peaks};
 }
 const zero=evaluate(0);let best=zero;
 for(let a=-6;a<=6;a+=.5){const r=evaluate(a);if(r.energy>best.energy)best=r;}
 const coarse=best.deg;
 for(let a=coarse-.45;a<=coarse+.46;a+=.10){if(Math.abs(a)>6.1)continue;const r=evaluate(a);if(r.energy>best.energy)best=r;}
 if(Math.abs(best.deg)<.45||Math.abs(best.deg)>5.95||best.peaks.length<5||best.energy<Math.max(1,zero.energy)*1.55)return null;
 // At least one evenly spaced run of five staff-line peaks must support it.
 let staff=false;
 for(let i=0;i<best.peaks.length-4&&!staff;i++){
  for(let j=i+1;j<Math.min(i+5,best.peaks.length);j++){
   const gap=best.peaks[j]-best.peaks[i];if(gap<2||gap>35)continue;
   if([2,3,4].every(k=>best.peaks.some(p=>Math.abs(p-(best.peaks[i]+gap*k))<=Math.max(1,gap*.16)))){staff=true;break;}
  }
 }
 return staff?{degrees:best.deg,ratio:best.energy/Math.max(1,zero.energy),peaks:best.peaks.length}:null;
}
export function straightenStaffPhoto(canvas){
 const ctx=canvas.getContext('2d',{willReadFrequently:true}),proof=estimateStaffSkew(ctx.getImageData(0,0,canvas.width,canvas.height));
 if(!proof)return {canvas,proof:null};
 const a=-proof.degrees*Math.PI/180,w=canvas.width,h=canvas.height,out=document.createElement('canvas');
 out.width=Math.ceil(Math.abs(Math.cos(a))*w+Math.abs(Math.sin(a))*h);
 out.height=Math.ceil(Math.abs(Math.sin(a))*w+Math.abs(Math.cos(a))*h);
 const c=out.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,out.width,out.height);
 c.translate(out.width/2,out.height/2);c.rotate(a);c.drawImage(canvas,-w/2,-h/2);
 return {canvas:out,proof};
}
