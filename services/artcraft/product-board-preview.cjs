'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
function boardIdentity(metadata,sourceBoards,id){
 if(metadata.engine==='vectorcraft'){
  const native=require('./vector-artboards.cjs').vectorNativeMetadata(metadata).artboards;
  if(native.length!==sourceBoards.length||sourceBoards.some(b=>!native.some(n=>n.id===b.id&&n.name===b.name&&JSON.stringify(n.box)===JSON.stringify(b.box))))throw Error('Vector产品完整画板身份与批准不一致');
  const source=sourceBoards.find(b=>String(b.id)===String(id));if(!source)throw Error('当前记录中没有这个Vector画板');return {source,native:native.find(b=>b.id===source.id)};
 }
 const nodes=[];const visit=list=>{for(const n of list||[]){nodes.push(n);visit(n.children);}};visit(metadata.raw.layers);
 if(metadata.engine!=='photocraft'||metadata.artboards.length!==sourceBoards.length)throw Error('产品画板目录与原稿不一致');
 const pairs=sourceBoards.map(source=>{
  const matches=nodes.filter(n=>n.artboard&&n.psdId===source.id);
  if(matches.length!==1)throw Error('PhotoCraft 缺少唯一产品画板持久身份，请使用已验证源码引擎');
  const native=metadata.artboards.find(b=>b.id===matches[0].id);
  if(!native||native.name!==source.name||JSON.stringify(native.box)!==JSON.stringify(source.box))throw Error('产品画板名称或完整范围已变化');
  return {source,native};
 });
 if(new Set(pairs.map(p=>p.native.id)).size!==pairs.length)throw Error('产品画板持久身份冲突');
 const match=pairs.find(p=>String(p.source.id)===String(id));if(!match)throw Error('当前记录中没有这个画板');return match;
}
function createProductBoardPreview({directory,readMapping,workflow,nativeImage,isBusy=()=>false,reserve=()=>()=>{}}){
 const pending=new Map();
 const invalid=message=>Object.assign(Error(message),{code:'ARTCRAFT_PREVIEW_CACHE_INVALID'});
 const decode=(bytes,board)=>{if(bytes[0]!==255||bytes[1]!==216)throw invalid('产品画板预览不是JPEG');const image=nativeImage.createFromBuffer(bytes),size=image.getSize();if(image.isEmpty()||size.width!==board.box[2]||size.height!==board.box[3])throw invalid('产品完整画板实际尺寸不符');};
 return async function preview({id,boardId}){
  const mapping=await readMapping(id),board=mapping.source.boards.find(b=>String(b.id)===String(boardId));if(!board)throw Error('当前记录中没有这个画板，请重新打开核对页');
  const vector=/\.ai$/i.test(mapping.source.path);if(vector&&mapping.source.indexProvider?.engine!=='vectorcraft'||!vector&&!/\.(psd|psb)$/i.test(mapping.source.path))throw Error('产品对应原稿缺少当前引擎的可信索引');
  const key=digest(JSON.stringify([mapping.source.path,mapping.source.structureDigest,mapping.source.snapshot,board])),base=typeof directory==='function'?directory():directory;
  if(pending.has(key))return pending.get(key);
  const run=(async()=>{
   const folder=path.join(base,key),image=path.join(folder,'board.jpg'),record=path.join(folder,'receipt.json');let bytes;
   try{const receipt=JSON.parse(await fs.readFile(record,'utf8'));bytes=await fs.readFile(image);if(receipt.key!==key||receipt.sha256!==digest(bytes))throw invalid('产品画板缓存已变化，请重新生成');decode(bytes,board);}catch(e){if(e.code!=='ENOENT'&&e.code!=='ARTCRAFT_PREVIEW_CACHE_INVALID'&&!(e instanceof SyntaxError))throw e;bytes=undefined;if(e.code!=='ENOENT'){await fs.rm(record,{force:true});await fs.rm(image,{force:true});}}
   if(!bytes){
    if(isBusy())throw Error('软件正在处理文件，请等当前步骤结束后再查看画板');
    const release=reserve();let doc;
    try{
     await fs.mkdir(folder,{recursive:true});const w=typeof workflow==='function'?workflow():workflow;doc=await w.document(vector?'vectorcraft':'photocraft',mapping.source.path);const metadata=await doc.open(mapping.source.path),match=boardIdentity(metadata,mapping.source.boards,board.id);
     if(doc.warnings.length)throw Error('产品画板原稿存在格式差异：'+doc.warnings.join('；'));
     const exportDirectory=path.join(doc.directory,'product-preview');await fs.mkdir(exportDirectory,{recursive:true});
     const exports=vector?await doc.exportBoards(exportDirectory,{format:'jpg'}):undefined;
     const output=vector?{files:exports.filter(b=>b.id===match.native.id).map(b=>b.path),warnings:doc.exportWarnings}:await doc.session.request('doc.exportArtboards',{dir:exportDirectory,format:'jpg',artboards:[match.native.id]});
     require('./raster-warnings.cjs').assertRasterWarnings(output.warnings,'jpg');
     if(output.files?.length!==1||path.dirname(path.resolve(output.files[0]))!==path.resolve(exportDirectory))throw Error('产品画板导出身份或路径无效');
     bytes=await fs.readFile(output.files[0]);decode(bytes,board);await doc.verifySource();await readMapping(id);
     await fs.writeFile(image,bytes);await fs.writeFile(record,JSON.stringify({key,sha256:digest(bytes),sourceHash:doc.sourceHash,boardId:board.id,nativeBoardId:match.native.id}));
    }finally{doc?.close();release();}
   }
   await readMapping(id);
   return {boardId:board.id,boardName:board.name,width:board.box[2],height:board.box[3],origin:'source-board',dataURL:'data:image/jpeg;base64,'+bytes.toString('base64')};
  })();pending.set(key,run);try{return await run;}finally{pending.delete(key);}
 };
}
module.exports={boardIdentity,createProductBoardPreview};
