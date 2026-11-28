'use strict';
const fs=require('node:fs/promises'),crypto=require('node:crypto');
const {sameSnapshot}=require('../../photoshop-file-io.cjs');
const {vectorNativeMetadata}=require('./vector-artboards.cjs');
function createVectorBoardIndex({workflow}){
 return async function readBoardIndex(file,{signal}={}){
  if(typeof file!=='string'||! /\.ai$/i.test(file))throw Error('VectorCraft产品对应需要AI原稿');
  signal?.throwIfAborted();
  const before=await fs.stat(file);if(!before.isFile())throw Error('AI原稿不是普通文件');
  const w=typeof workflow==='function'?workflow():workflow,doc=await w.document('vectorcraft',file);
  try{
   const metadata=vectorNativeMetadata(await doc.open(file));signal?.throwIfAborted();
   if(doc.warnings.length)throw Error('VectorCraft画板目录存在格式差异：'+doc.warnings.join('；'));
   const boards=metadata.artboards.map(b=>({id:b.id,name:b.name,box:[...b.box],hidden:false}));
   const structureDigest=crypto.createHash('sha256').update(JSON.stringify({provider:'vectorcraft-board-index-v1',boards,width:metadata.width,height:metadata.height,nodes:metadata.nativeVectorRoots,threads:metadata.nativeVectorThreads})).digest('hex');
   await doc.verifySource();const after=await fs.stat(file);signal?.throwIfAborted();
   if(!sameSnapshot(before,after))throw Error('读取画板期间AI原稿已变化');
   return {version:1,format:'AI',backend:'artcraft',engine:'vectorcraft',width:metadata.width,height:metadata.height,boards,structureDigest,fingerprint:doc.sourceHash,snapshot:{size:before.size,mtimeMs:before.mtimeMs,ctimeMs:before.ctimeMs,ino:before.ino,dev:before.dev},bytesRead:before.size,pixelDataRead:true};
  }finally{doc.close();}
 };
}
module.exports={createVectorBoardIndex};
