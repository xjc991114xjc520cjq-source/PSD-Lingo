'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs'),{flatten,byteOffset}=require('./document.cjs');
const {nativeNodes}=require('./artwork.cjs');
const box=b=>Array.isArray(b)?b:[b.x,b.y,b.width,b.height];
function prepare(metadata,action){
 const native=nativeNodes(metadata.nativeVectorRoots);
 const view=nodes=>nodes.map(n=>({...n,bounds:box(n.bounds),kind:native.get(n.id)?.kind.type==='image'?'Pixel':n.kind,children:view(n.children||[])}));
 // Vector clipping is carried by its enclosing native group; Photo clipping-layer
 // deletion closure must never be applied to an unrelated Vector sibling.
 return require('./template-gifts.cjs').prepare({...metadata,raw:{...metadata.raw,layers:view(metadata.raw.layers)}},action,{removalClosure:(_,ids)=>[...ids]});
}
function operations(doc){
 const run=async(command,args)=>{const r=await doc.session.execute(command,args);doc.addWarnings(r);return r;};
 const measure=async id=>{const n=flatten((await doc.session.inspect()).layers).find(n=>n.id===id),b=n&&box(n.bounds);if(!b||!b.every(Number.isFinite)||b[2]<=0||b[3]<=0)throw Error('赠品对象没有实际可见内容');return b;};
 const rename=async(id,name)=>run('layer.setProps',{id,name}),remove=async id=>run('layer.delete',{ids:[id]});
 const into=async(id,parent)=>run('layer.move',{ids:[id],target:parent,place:'inside'});
 const group=async(parent,name)=>{
  // The native Group command wraps existing artwork. A temporary native path
  // provides that first member and is removed before any measurement or export.
  const seed=await run('shape.rectangle',{x:0,y:0,width:1,height:1});
  const r=await run('object.group',{ids:[seed.id]});await into(r.id,parent);await rename(r.id,name);await remove(seed.id);return r.id;
 };
 const duplicate=async(id,parent,name)=>{const r=await run('layer.duplicate',{ids:[id]});if(r.ids?.length!==1)throw Error('赠品复制未返回唯一原生身份');await into(r.ids[0],parent);await rename(r.ids[0],name);return r.ids[0];};
 const move=async(id,dx,dy)=>{if(dx||dy)await run('object.move',{ids:[id],dx,dy});};
 const scale=async(id,factor)=>{if(factor!==1){const b=await measure(id);await run('object.transform',{ids:[id],matrix:[factor,0,0,factor,b[0]*(1-factor),b[1]*(1-factor)]});}};
 const place=async(gift,parent)=>{
  if(await hashFile(gift.asset.path)!==gift.asset.fingerprint)throw Error('赠品PNG已变化');
  const staged=path.join(doc.directory,'gift-'+crypto.randomUUID()+'.png');await fs.copyFile(gift.asset.path,staged,require('node:fs').constants.COPYFILE_EXCL);
  if(await hashFile(staged)!==gift.asset.fingerprint||await hashFile(gift.asset.path)!==gift.asset.fingerprint)throw Error('赠品PNG复制期间变化');
  const r=await run('file.place',{path:staged,link:false});if(r.ids?.length!==1)throw Error('赠品图片未返回唯一原生身份');
  const id=r.ids[0],n=await doc.session.execute('document.node',{id});if(n.kind?.type!=='image'||n.kind.link)throw Error('赠品必须作为内嵌图片写入');
  await into(id,parent);await rename(id,gift.asset.name);return id;
 };
 const runs=async id=>require('./text-runs.cjs').vectorRuns((await doc.text(id)).runs);
 const leading=async(id,r)=>{const text=(await doc.text(id)).text,start=[...text].slice(0,r.start).join('').length,end=[...text].slice(0,r.end).join('').length;await run('text.setRangeStyle',{id,start:byteOffset(text,start),end:byteOffset(text,end),leading:r.style.size*1.15});};
 return {engineName:'VectorCraft',fontName:r=>r.style.font_family+' · '+r.style.font_style,measure,move,into,group,duplicate,remove,rename,scale,place,runs,leading,above:async(id,target)=>run('layer.move',{ids:[id],target,place:'above'})};
}
async function apply(doc,prepared,options={}){return require('./template-gifts.cjs').apply(doc,prepared,{...options,ops:operations(doc)});}
module.exports={prepare,operations,apply};
