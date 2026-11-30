function compareUnchangedPixels(before,after,size,excluded,{tolerance=8,radius=1}={}){
 const[w,h]=size;if(before.length!==w*h*4||after.length!==before.length)throw Error('外观对比图尺寸不一致');let compared=0,mismatched=0,maxDelta=0;const samples=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(excluded.some(b=>x>=b[0]-2&&y>=b[1]-2&&x<=b[0]+b[2]+2&&y<=b[1]+b[3]+2))continue;
  compared++;let best=255;for(let yy=Math.max(0,y-radius);yy<=Math.min(h-1,y+radius);yy++)for(let xx=Math.max(0,x-radius);xx<=Math.min(w-1,x+radius);xx++){
   const i=(y*w+x)*4,j=(yy*w+xx)*4;let delta=0;for(let k=0;k<4;k++)delta=Math.max(delta,Math.abs(before[i+k]-after[j+k]));best=Math.min(best,delta);
  }
  maxDelta=Math.max(maxDelta,best);if(best>tolerance){
   // Fractional document translation can change isolated edge coverage. A
   // local area comparison distinguishes that from a changed fill or mask.
   const mean=(bytes,cx,cy,k)=>{let sum=0,n=0;for(let yy=Math.max(0,cy-1);yy<=Math.min(h-1,cy+1);yy++)for(let xx=Math.max(0,cx-1);xx<=Math.min(w-1,cx+1);xx++){sum+=bytes[(yy*w+xx)*4+k];n++;}return sum/n;};
   const reference=[0,1,2,3].map(k=>mean(before,x,y,k));let areaBest=255;
   for(let yy=Math.max(0,y-radius);yy<=Math.min(h-1,y+radius);yy++)for(let xx=Math.max(0,x-radius);xx<=Math.min(w-1,x+radius);xx++){let delta=0;for(let k=0;k<4;k++)delta=Math.max(delta,Math.abs(reference[k]-mean(after,xx,yy,k)));areaBest=Math.min(areaBest,delta);}
   if(areaBest<=tolerance)continue;mismatched++;if(samples.length<50)samples.push({x,y,delta:best});}
 }
 return {compared,mismatched,maxDelta,tolerance,radius,samples};
}
module.exports={compareUnchangedPixels};
