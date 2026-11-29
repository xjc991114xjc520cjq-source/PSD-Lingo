'use strict';
const {hashFile}=require('../../photoshop-file-io.cjs');
const union=boxes=>{const x=Math.min(...boxes.map(b=>b[0])),y=Math.min(...boxes.map(b=>b[1]));return [x,y,Math.max(...boxes.map(b=>b[0]+b[2]))-x,Math.max(...boxes.map(b=>b[1]+b[3]))-y];};
function contains(cell,b){return b[0]>=cell[0]-.5&&b[1]>=cell[1]-.5&&b[0]+b[2]<=cell[0]+cell[2]+.5&&b[1]+b[3]<=cell[1]+cell[3]+.5;}
async function apply(doc,p,{measure,move,position,into,duplicate,group,scale,place,signal,onProgress,compact,remove=async id=>doc.session.execute('layer.delete',{layer:id}),runs=async id=>(await doc.text(id)).runs,above=async(id,target)=>doc.addWarnings(await doc.session.execute('layer.moveTo',{layer:id,target,position:'above'})),rename=async(id,name)=>doc.addWarnings(await doc.session.execute('layer.setProps',{layer:id,name})),engineName='PhotoCraft',fontName=r=>r.style.postscript_name||r.style.font_family}){
 const a=p.action;if(p.slots.length!==a.gifts.length)throw Error('赠品槽位和批准赠品数量不符');
 const replacements=[],notes=[];
 for(const [i,slot]of p.slots.entries()){
  signal?.throwIfAborted();const gift=a.gifts[i];onProgress({label:'在 '+engineName+' 副本中原位替换赠品 '+(i+1)+'/'+a.gifts.length,indeterminate:true});signal?.throwIfAborted();
  const box=await measure(slot.image),image=await place(gift,slot.parent);let b=await measure(image);await scale(image,Math.min(box[2]/b[2],box[3]/b[3]));b=await measure(image);await position(image,box[0]+(box[2]-b[2])/2,box[1]+(box[3]-b[3])/2);
  for(const id of slot.dependants)await remove(id);
  await above(image,slot.image);await remove(slot.image);
  for(const item of slot.texts){const before=await measure(item.id),ch=item.change;for(const run of await runs(item.id))await doc.resolveFont(fontName(run));await doc.replace(item.id,{original:ch.original,target:ch.spans.map(s=>s.text).join(''),spans:ch.spans,anchor:'left'});await position(item.id,before[0],before[1]);await rename(item.id,item.name);}
  replacements.push({image,slot,gift});
  if(await hashFile(gift.asset.path)!==gift.asset.fingerprint)throw Error('赠品PNG制作期间变化');
 }
 for(const [giftIndex,{image,slot,gift}]of replacements.entries()){
  signal?.throwIfAborted();let unit=image;
  if(gift.note){

   const copy=union(await Promise.all(slot.texts.map(t=>measure(t.id)))),cell=slot.cell,centerY=copy[1]+copy[3]/2,gap=Math.min(cell[3]*.12,Math.max(copy[3]*.24,cell[3]*.04)),width=cell[2]-copy[2]-gap,height=2*Math.min(centerY-cell[1],cell[1]+cell[3]-centerY);
   unit=await group(p.container,'Gift artwork and note');await into(image,unit);const note=await require('./template-note.cjs').createNote(doc,p,unit,gift,{duplicate,into,engineName});notes.push(note);
   const nb=await measure(note),ib=await measure(image);if(nb[2]>width+.5||nb[3]+p.noteGap>=height)throw Error('赠品槽位容纳不了说明，不缩小文字');await scale(image,Math.min(1,width/ib[2],(height-nb[3]-p.noteGap)/ib[3]));const b=await measure(image);await position(note,b[0]+(b[2]-nb[2])/2,b[1]+b[3]+p.noteGap);
   const ub=await measure(unit),layout=compact(cell,copy,ub);if(layout.scale<1)throw Error('赠品槽位容纳不了说明组合，不缩小文字');for(const text of slot.texts)await move(text.id,layout.text[0]-copy[0],0);await position(unit,layout.image[0],centerY-ub[3]/2);
  }
  const offset=a.readingOffset||[0,0],cell=[slot.cell[0]+offset[0],slot.cell[1]+offset[1],slot.cell[2],slot.cell[3]];await move(unit,...offset);for(const text of slot.texts)await move(text.id,...offset);
  for(const id of [unit,...slot.texts.map(t=>t.id)]){const actual=await measure(id);if(!contains(cell,actual))throw require('./template-note.cjs').geometryError('赠品内容越出批准槽位',p,id,actual,cell,{kind:'gift-slot',role:'gift-content',giftIndex});}
 }
 for(const id of p.noteRemoval)await remove(id);
 await require('./template-note.cjs').validateNotes(doc,p,notes);
 signal?.throwIfAborted();for(const gift of a.gifts)if(await hashFile(gift.asset.path)!==gift.asset.fingerprint)throw Error('赠品PNG制作期间变化');
}
module.exports={apply,union,contains};
