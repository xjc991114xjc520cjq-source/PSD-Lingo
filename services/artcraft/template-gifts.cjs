'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs');
function prepare(metadata,a,{removalClosure=require('./template-compose.cjs').removalClosure}={}){
 const at=route=>{let list=metadata.raw.layers,n;for(const i of route){n=list?.[i];list=n?.children;}if(!n)throw Error('赠品原生对象路径失效');return n.id;};
 const container=at(a.steps.at(-1).path),node=require('./document.cjs').flatten(metadata.raw.layers).find(n=>n.id===container);
 const old=a.contentPaths?a.contentPaths.map(at):node.children.map(n=>n.id),all=require('./document.cjs').flatten(metadata.raw.layers),images=all.filter(n=>old.includes(n.id)&&['Pixel','Smart Object'].includes(n.kind)&&n.bounds?.[2]>0&&n.bounds?.[3]>0),note=a.imageNote?.path?at(a.imageNote.path):null;
 let noteGap=a.imageNote?.gap;
 if(note!==null&&noteGap===undefined){const nb=all.find(n=>n.id===note).bounds,nearest=images.toSorted((a,b)=>Math.abs(nb[0]+nb[2]/2-a.bounds[0]-a.bounds[2]/2)-Math.abs(nb[0]+nb[2]/2-b.bounds[0]-b.bounds[2]/2))[0];if(!nearest)throw Error('赠品说明原型缺少同组图片参照');noteGap=Math.max(0,nb[1]-nearest.bounds[1]-nearest.bounds[3]);}
 const centers=images.map(n=>n.bounds[1]+n.bounds[3]/2).sort((a,b)=>a-b);
 const slots=a.templateSlots?.map(s=>{const image=at(s.imagePath),n=all.find(n=>n.id===image);return {image,parent:n.ancestors.at(-1)?.id,dependants:removalClosure(metadata,[image]).filter(id=>id!==image),texts:s.texts.map(t=>{const id=at(t.path);return {id,name:all.find(n=>n.id===id).name,change:t};}),cell:s.cell||a.frame};});
 return {action:a,container,prototype:at(a.prototypePath),old:removalClosure(metadata,old),supporting:(a.supportingPaths||[]).map(at).sort((a,b)=>all.find(n=>n.id===a).bounds[1]-all.find(n=>n.id===b).bounds[1]),reading:(a.readingPaths||[]).map(at),alignment:a.alignmentReferencePath?at(a.alignmentReferencePath):null,alignmentCenter:centers.length?centers[Math.floor(centers.length/2)]:null,note,noteGap,slots,noteRemoval:note===null||a.imageNote?.createFrom?[]:removalClosure(metadata,[note])};
}
function compact(cell,text,image){const gap=Math.min(cell[3]*.12,Math.max(text[3]*.24,cell[3]*.04)),available=cell[2]-text[2]-gap;if(available<=0||text[3]>cell[3]+.5)throw Error('赠品图文放不下，不能缩字或遗漏说明');const scale=Math.min(1,available/image[2],cell[3]/image[3]);if(!(scale>0))throw Error('赠品图片没有可见内容');const x=cell[0]+(cell[2]-text[2]-gap-image[2]*scale)/2;return {scale,text:[x,cell[1]+(cell[3]-text[3])/2],image:[x+text[2]+gap,cell[1]+(cell[3]-image[3]*scale)/2]};}
async function apply(doc,p,{signal,onProgress=()=>{},ops={}}={}){
 const a=p.action;
 const measure=ops.measure||(async id=>{const b=(await doc.session.execute('layer.list',{flat:true})).layers.find(n=>n.id===id)?.bounds;if(!b||b[2]<=0||b[3]<=0)throw Error('赠品对象没有实际可见内容');return b;});
 const move=ops.move||(async(id,dx,dy)=>{if(dx||dy)doc.addWarnings(await doc.session.execute('edit.transform',{layer:id,matrix:[1,0,0,1,dx,dy]}));});
 const position=ops.position||(async(id,x,y)=>{const b=await measure(id);await move(id,x-b[0],y-b[1]);});
 const into=ops.into||(async(id,parent)=>doc.addWarnings(await doc.session.execute('layer.moveTo',{layer:id,target:parent,position:'into'})));
 const duplicate=ops.duplicate||(async(id,parent,name)=>{const r=await doc.session.execute('layer.duplicate',{layer:id,inPlace:true,name});await into(r.layer,parent);return r.layer;});
 const group=ops.group||(async(parent,name)=>{const r=await doc.session.execute('layer.new.group',{name});await into(r.layer,parent);return r.layer;});
 const scale=ops.scale||(async(id,factor)=>{if(factor!==1){const b=await measure(id);doc.addWarnings(await doc.session.execute('edit.transform',{layer:id,matrix:[factor,0,0,factor,b[0]*(1-factor),b[1]*(1-factor)]}));}});
 const place=ops.place||(async(gift,parent)=>{
  if(await hashFile(gift.asset.path)!==gift.asset.fingerprint)throw Error('赠品PNG已变化');const staged=path.join(doc.directory,'gift-'+crypto.randomUUID()+'.png');await fs.copyFile(gift.asset.path,staged,require('node:fs').constants.COPYFILE_EXCL);if(await hashFile(staged)!==gift.asset.fingerprint)throw Error('赠品PNG复制期间变化');
  const imported=await doc.session.request('doc.place',{path:staged,fit:false,scale:100,smartObject:true,frame:false});doc.addWarnings(imported);const image=imported.layer;if(!Number.isInteger(image))throw Error('赠品图片未返回原生层身份');await into(image,parent);doc.addWarnings(await doc.session.execute('layer.setProps',{layer:image,name:gift.asset.name}));return image;
 });
 const remove=ops.remove||(async id=>doc.session.execute('layer.delete',{layer:id})),runs=ops.runs||(async id=>(await doc.text(id)).runs),leading=ops.leading||(async(id,run)=>doc.addWarnings(await doc.session.execute('type.setStyle',{layer:id,range:[run.start,run.end],leading:run.style.size_pt*1.15})));
 const offset=a.readingOffset||[0,0];for(const id of p.reading)await move(id,...offset);
 if(p.slots)return require('./template-gift-slots.cjs').apply(doc,p,{...ops,measure,move,position,into,duplicate,group,scale,place,remove,runs,signal,onProgress,compact});
 if(!a.gifts.length){if(a.contentPaths)for(const id of p.old)await remove(id);else await remove(p.container);return;}
 const units=[],notes=[];let alignment=p.alignment?await measure(p.alignment):p.alignmentCenter===null?null:[0,p.alignmentCenter+offset[1],0,0];
 for(const [i,gift]of a.gifts.entries()){
  signal?.throwIfAborted();onProgress({label:'在 '+(ops.engineName||'PhotoCraft')+' 副本中制作赠品 '+(i+1)+'/'+a.gifts.length,indeterminate:true});
  signal?.throwIfAborted();
  const cell=[a.frame[0]+offset[0],a.frame[1]+offset[1],a.frame[2],a.frame[3]],count=a.gifts.length;
  if(count===1&&alignment){const center=alignment[1]+alignment[3]/2;if(center>cell[1]&&center<cell[1]+cell[3]){const half=Math.min(center-cell[1],cell[1]+cell[3]-center);cell[1]=center-half;cell[3]=half*2;}}
  const axis=a.axis==='vertical'?1:0;cell[axis]+=i*cell[axis+2]/count;cell[axis+2]/=count;
  const unit=await group(p.container,'Gift '+(i+1)+' '+gift.name);
  const image=await place(gift,unit);
  const ib=await measure(image),imageFrame=[cell[0]+a.imageFrame[0]*cell[2],cell[1]+a.imageFrame[1]*cell[3],a.imageFrame[2]*cell[2],a.imageFrame[3]*cell[3]];await scale(image,Math.min(imageFrame[2]/ib[2],imageFrame[3]/ib[3]));let b=await measure(image);await position(image,imageFrame[0]+(imageFrame[2]-b[2])/2,imageFrame[1]+(imageFrame[3]-b[3])/2);
  const text=await duplicate(p.prototype,unit,gift.name+' value '+gift.value),target=gift.spans.map(s=>s.text).join('');for(const run of await runs(text))await doc.resolveFont((ops.fontName?ops.fontName(run):run.style.postscript_name||run.style.font_family));await doc.replace(text,{original:a.original,target,spans:gift.spans,anchor:'left'});
  if(count===1)for(const run of await runs(text))await leading(text,run);
  const tb=count===1?cell:[cell[0]+a.textFrame[0]*cell[2],cell[1]+a.textFrame[1]*cell[3],a.textFrame[2]*cell[2],a.textFrame[3]*cell[3]],textBox=await measure(text),anchor={left:0,center:.5,right:1}[a.textAnchor];if(textBox[2]>tb[2]+.5||textBox[3]>tb[3]+.5)throw Error('赠品名称/价值放不下，不缩字或截断');await position(text,tb[0]+(tb[2]-textBox[2])*anchor,tb[1]+(tb[3]-textBox[3])/2);
  let textUnit=text;if(p.supporting.length){textUnit=await group(unit,'Gift copy');await into(text,textUnit);for(const id of p.supporting){const s=await duplicate(id,textUnit,'Gift supporting copy'),base=await measure(textUnit),sb=await measure(s);await position(s,base[0]+(base[2]-sb[2])/2,base[1]+base[3]+Math.min(cell[3]*.04,sb[3]*.25));}}
  let imageUnit=image;if(gift.note){imageUnit=await group(unit,'Gift artwork and note');await into(image,imageUnit);const note=await require('./template-note.cjs').createNote(doc,p,imageUnit,gift,{duplicate,into,engineName:ops.engineName});notes.push(note);const nb=await measure(note),ib=await measure(image),copy=await measure(textUnit),gap=Math.min(cell[3]*.12,Math.max(copy[3]*.24,cell[3]*.04)),width=cell[2]-copy[2]-gap,noteGap=p.noteGap;if(nb[2]>width+.5||nb[3]+noteGap>=cell[3])throw Error('赠品图片说明放不下，不缩小文字');await scale(image,Math.min(1,width/ib[2],(cell[3]-nb[3]-noteGap)/ib[3]));b=await measure(image);await position(note,b[0]+(b[2]-nb[2])/2,b[1]+b[3]+noteGap);}
  if(count===1||a.imageFrame[0]>=a.textFrame[0]+a.textFrame[2]){const t=await measure(textUnit),im=await measure(imageUnit),layout=compact(cell,t,im);if(layout.scale<1){if(gift.note)throw Error('赠品说明组合放不下，不能连同文字缩小');await scale(image,layout.scale);}await position(textUnit,...layout.text);await position(imageUnit,...layout.image);}
  b=await measure(unit);if(a.unitAlignment!=='slots')await position(unit,cell[0]+(cell[2]-b[2])/2,cell[1]+(cell[3]-b[3])/2);b=await measure(unit);if(b[0]<cell[0]-.5||b[1]<cell[1]-.5||b[0]+b[2]>cell[0]+cell[2]+.5||b[1]+b[3]>cell[1]+cell[3]+.5)throw require('./template-note.cjs').geometryError('赠品图文越出单元区域',p,unit,b,cell,{kind:'gift-unit',role:'gift-content',giftIndex:i});units.push(unit);
  if(await hashFile(gift.asset.path)!==gift.asset.fingerprint)throw Error('赠品PNG制作期间变化');
 }
 const axis=a.axis==='vertical'?1:0,size=axis+2,boxes=await Promise.all(units.map(measure)),total=boxes.reduce((s,b)=>s+b[size],0),gap=Math.min(a.frame[3]*.22,a.frame[2]*.025,units.length>1?Math.max(0,(a.frame[size]-total)/(units.length-1)):Infinity);let at=a.frame[axis]+offset[axis];for(const [i,id]of units.entries()){await move(id,axis===0?at-boxes[i][axis]:0,axis===1?at-boxes[i][axis]:0);at+=boxes[i][size]+gap;}
 for(const id of p.old)await remove(id);
 await require('./template-note.cjs').validateNotes(doc,p,notes);
}
module.exports={prepare,compact,apply};
