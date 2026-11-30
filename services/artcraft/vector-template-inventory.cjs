'use strict';
const fs=require('node:fs/promises'),crypto=require('node:crypto');
const {vectorNativeMetadata}=require('./vector-artboards.cjs'),{nativeNodes}=require('./artwork.cjs'),{contains}=require('../../board-identity.cjs');
async function inventory(doc,{boardIds,signal}={}){
 const metadata=vectorNativeMetadata(await doc.inspect()),full=nativeNodes(metadata.nativeVectorRoots),text=new Map(metadata.layers.map(l=>[l.id,l])),objects=[],issues=[];
 if(boardIds!==undefined&&(!Array.isArray(boardIds)||new Set(boardIds).size!==boardIds.length||boardIds.some(id=>!metadata.artboards.some(b=>b.id===id))))throw Error('Vector模板扫描画板身份无效');
 function walk(nodes,route=[],visible=true,locked=false){for(const [index,n]of nodes.entries()){
  signal?.throwIfAborted();if(objects.length>=15000)throw Error('Vector模板对象超过15000');
  const node=full.get(n.id);if(!node)throw Error('Vector模板原生目录缺失对象');
  const nativePath=[...route,index],id=nativePath.join('.'),b=n.bounds,box=Array.isArray(b)?[...b]:[b?.x,b?.y,b?.width,b?.height];
  if(box.length!==4||!box.every(Number.isFinite)||box[2]<0||box[3]<0)throw Error('Vector模板对象缺少实际范围：'+n.name);
  const owners=metadata.artboards.filter(board=>contains(board.box,box)),board=owners.length===1?owners[0]:null;
  const kind=['layer','group','compound'].includes(node.kind.type)?'group':node.kind.type==='text'?'text':'pixel',l=text.get(n.id);
  const value={id,steps:[{path:nativePath,name:n.name}],name:n.name,kind,nativeKind:node.kind.type,nativeRuntimeId:n.id,persistentLayerId:n.id,nativePath,visible:visible&&n.visible!==false,locked:locked||!!n.locked,box,localBox:[...box],boardId:board?.id??null,nativeCanvas:[metadata.width,metadata.height],engine:'vectorcraft',shape:node.kind.type==='path'||node.kind.type==='compound',clipped:!!node.kind.clip,sourceIdentity:crypto.createHash('sha256').update(JSON.stringify(node)).digest('hex')};
  if(l)Object.assign(value,{original:l.original,engineRuns:structuredClone(l.engineRuns),fonts:[...new Set(l.engineRuns.map(r=>r.style.font_family+' · '+r.style.font_style))],styles:{textStyleRange:l.engineRuns.map(r=>({from:r.start,to:r.end,textStyle:{engineStyle:structuredClone(r.style),fontName:r.style.font_family,fontStyleName:r.style.font_style,size:r.style.size_pt,tracking:r.style.tracking,syntheticItalic:r.style.faux_italic,syntheticBold:r.style.faux_bold}}))}});
  objects.push(value);walk(n.children||[],nativePath,value.visible,value.locked);
 }}
 walk(metadata.raw.layers);if(doc.warnings.length)throw Error('Vector模板读取存在格式差异：'+doc.warnings.join('；'));
 return {objects:boardIds===undefined?objects:objects.filter(o=>boardIds.includes(o.boardId)),issues,width:metadata.width,height:metadata.height,backend:'artcraft',engine:'vectorcraft'};
}
function createVectorInventoryReader({workflow}){
 return async(file,options={})=>{const w=typeof workflow==='function'?workflow():workflow,doc=await w.document('vectorcraft',file);
  try{await doc.open(file);const result=await inventory(doc,options);if(options.image){const image=(await require('./overview.cjs').exportOverview(doc,await doc.inspect(),w.nativeImage)).image;if(!image?.startsWith('data:image/'))throw Error('Vector模板总览未返回图像');await fs.writeFile(options.image,w.nativeImage.createFromDataURL(image).toJPEG(92));}await doc.verifySource();return result;}finally{doc.close();}
 };
}
module.exports={inventory,createVectorInventoryReader};
