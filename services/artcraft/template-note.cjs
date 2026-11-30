'use strict';
const {flatten,normalizeText}=require('./document.cjs');
const {contains}=require('../../board-identity.cjs');
function geometryError(message,p,id,actualBox,approvedBox,context={}){
 const issue={kind:'gift-note',role:'image-note',objectId:p.action.objectId,layerId:id,coordinateSpace:'template-object-document',...context,actualBox:[...actualBox],approvedBox:[...approvedBox]};
 return Object.assign(Error(message),{code:'GEOMETRY_BOUNDS',geometryIssues:[issue],recovery:{...issue,kind:'adjust-layout',tool:'configure_product_template',retryable:true}});
}
function creationStyle(value){
 if(!value||typeof value.font!=='string'||!value.font||!Number.isFinite(value.size)||value.size<=0||!/^#[0-9a-f]{6}$/i.test(value.color)||value.alignment!=='center'||!Number.isFinite(value.leading)||value.leading<=0||!Number.isFinite(value.tracking)||!Array.isArray(value.box)||value.box.length!==4||!value.box.every(Number.isFinite)||value.box[2]<=0||value.box[3]<=0)throw Error('新增赠品说明的字体、字号、颜色、居中、行距、字距或局部区域不完整');
 return value;
}
async function createNote(doc,p,parent,gift,{duplicate,into,engineName='Craft'}={}){
 const a=p.action,text=normalizeText(gift.note?.value??'');
 if(!gift.note?.value)throw Error('新增说明只能使用本产品已批准说明');
 if(!a.imageNote?.create){
  if(p.note==null)throw Error('赠品说明缺少原生原型或显式新增样式');
  const note=await duplicate(p.note,parent,'Gift note');
  await doc.replace(note,{original:a.imageNote.original,target:gift.note.value,spans:[{text:text,sourceStart:0}],anchor:'left'});
  return note;
 }
 const style=creationStyle(a.imageNote.create),face=await doc.resolveFont(style.font),metadata=await doc.inspect(),prior=new Set(flatten(metadata.raw.layers).map(n=>n.id)),photo=doc.kind==='photocraft';
 const r=await doc.session.execute(photo?'type.create':'text.create',{text:text,x:style.box[0],y:style.box[1],...doc.fontParams(face),size:photo?style.size/(metadata.resolution/72):style.size,color:style.color,...(photo?{align:'center',name:'Gift note'}:{justify:'center'})});doc.addWarnings(r);
 const id=r.layer??r.id;if(!Number.isInteger(id)||id<=0||prior.has(id))throw Error(engineName+' 新增说明没有唯一原生身份');
 await into(id,parent);
 await doc.applyPreview(id,{text:text,box:[...style.box],font:face.name,size:style.size,leading:style.leading,tracking:style.tracking,weight:'original',stretchX:100,stretchY:100});
 await doc.verifyFont(id,face);
 const actual=(await doc.inspect()).layers.find(l=>l.id===id),rgb='rgb('+style.color.slice(1).match(/../g).map(v=>parseInt(v,16)).join(',')+')';
 if(!actual||actual.original!==text||actual.alignment!=='center'||actual.color!==rgb||actual.previewIssues?.length||Math.abs(actual.size-style.size)>.05||Math.abs(actual.leading-style.leading)>.05||Math.abs(actual.tracking-style.tracking)>.05||!actual.enginePath.slice(0,-1).includes(parent))throw Error(engineName+' 新增说明的文案、原生归属或实际字体样式核验失败');
 const glyph=await doc.inkBounds(id);if(glyph[2]>style.box[2]+.5||glyph[3]>style.box[3]+.5)throw geometryError('新增赠品说明放不下批准区域，不能缩字或截断',p,id,glyph,style.box);
 return id;
}
async function validateNotes(doc,p,notes){
 if(!p.action.imageNote?.create)return;
 const sourceBox=creationStyle(p.action.imageNote.create).box,offset=p.action.readingOffset||[0,0],box=[sourceBox[0]+offset[0],sourceBox[1]+offset[1],sourceBox[2],sourceBox[3]];
 // The approved reading-group translation moves the content frame and its
 // approved note subregion together; it never increases the available area.
 for(const id of notes){const glyph=await doc.inkBounds(id);if(!contains(box,glyph))throw geometryError('新增赠品说明实际字形越出批准局部区域',p,id,glyph,box);}
}
module.exports={creationStyle,createNote,validateNotes,geometryError};
