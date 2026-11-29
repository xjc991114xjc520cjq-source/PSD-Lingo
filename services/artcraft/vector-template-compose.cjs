'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {prepareDeletion,retainedBoards,verifyThreads}=require('./vector-template-delete.cjs');
const {hashFile}=require('../../photoshop-file-io.cjs'),{vectorNativeMetadata}=require('./vector-artboards.cjs'),{snapshot,assertSnapshot}=require('./snapshot.cjs'),{nativeNodes}=require('./artwork.cjs'),{locate,subtree,preserved,canonical}=require('./vector-template-edit.cjs');
function createVectorTemplateComposer({workflow}){
 const w=()=>typeof workflow==='function'?workflow():workflow;
 return async({source,plan,directory,signal,previewBoardIds,onProgress=()=>{}})=>{
  const p=plan.productTemplate;if(plan.operation!=='edit'||!p?.requests?.length||!['auto','AI'].includes(plan.outputFormat))throw Error('Vector模板需要已批准的AI原位计划');
  const doc=await w().document('vectorcraft',source.path);let reopened;
  const check=d=>{signal?.throwIfAborted();if(d.warnings.length)throw Error('Vector模板存在格式差异：'+d.warnings.join('；'));};
  try{
   const scope=require('./template-preview-scope.cjs').previewScope(plan,previewBoardIds);
   const before=vectorNativeMetadata(await doc.open(source.path));if(doc.sourceHash!==source.fingerprint)throw Error('Vector模板原稿已变化');check(doc);require('../../photoshop-artboard-plan.cjs').validateArtboardPlan(plan,{...before,layers:[]});
   const deletion=prepareDeletion(before,plan,plan.deleteBoardIds?.length?await doc.session.execute('guide.list',{}):[]),pixels=async file=>w().nativeImage.createFromBuffer(await fs.readFile(file)).toBitmap();
   let originals=await doc.exportBoards(doc.directory+'/original',{format:'png'});const cleanup=await require('./template-cleanup.cjs').apply(doc,before,scope.cleanupRequests,{signal});if(cleanup.boards.size){const images=await doc.exportBoards(doc.directory+'/cleaned',{format:'png'});await require('./template-cleanup.cjs').verifyPixels(w(),originals,images,scope.cleanupRequests,before,cleanup.boards);originals=images;}const removed=new Set(deletion.removed),inserted=new Set(),jobs=scope.requests.map(r=>{const board=before.artboards.find(b=>b.id===r.boardId);if(!board)throw Error('Vector模板画板身份无效');return {request:r,board,remove:r.oldObjects.map(o=>{const n=locate(before,o);if(o.boardId!==board.id||!require('../../board-identity.cjs').contains(board.box,o.box))throw Error('旧模板不在批准画板');return n.id;})};});
   if(deletion.indices.length){
    check(doc);if(deletion.ids.length)await doc.session.execute('layer.delete',{ids:deletion.ids});await doc.session.execute('artboard.delete',{indices:deletion.indices});
    const cut=await doc.inspect(),mapped=retainedBoards(before,cut,deletion.deletedIds);preserved(cleanup.metadata,cut,deletion.removed,new Set());verifyThreads(before,cut,deletion.removed);
    // Prove deletion itself leaves every retained board unchanged, including
    // boards that will receive a different footer in the following step.
    const proof=await doc.exportBoards(doc.directory+'/deletion-proof',{format:'png'});
    for(const [sourceId,board]of mapped){const original=originals.find(b=>b.id===sourceId),actual=proof.find(b=>b.id===board.id);if(!original||!actual||!(await pixels(original.path)).equals(await pixels(actual.path)))throw Error('Vector删除画板改变了保留画板的实际像素');}
   }
   for(const job of jobs){
    check(doc);const r=job.request,entry=p.templates?.find(t=>t.scanId===r.scanId&&t.templateFileId===r.templateFileId)||(!p.templates?{template:p.template}:null);if(!entry?.template||await hashFile(entry.template.path)!==entry.template.fingerprint)throw Error('Vector模板附件或路由已变化');
    onProgress({label:'在VectorCraft副本中制作模板 '+(p.requests.indexOf(r)+1)+'/'+jobs.length,indeterminate:true});
    const template=await w().document('vectorcraft',entry.template.path);
    try{
     await template.open(entry.template.path);check(template);const catalog=await require('./vector-template-inventory.cjs').inventory(template),edited=await require('./vector-template-edit.cjs').apply(template,{root:r.root,catalog,actions:r.actions,signal,onProgress});
     const staged=template.directory+'/prepared.ai';await template.save(staged);await template.verifySource();check(template);const portable=doc.directory+'/template-'+crypto.randomUUID()+'.ai';await fs.copyFile(staged,portable);
     const openedTemplate=await doc.session.execute('document.open',{path:portable});doc.addWarnings(openedTemplate);if(!Number.isInteger(openedTemplate.index)||!Number.isInteger(doc.nativeDocumentIndex)||openedTemplate.index===doc.nativeDocumentIndex)throw Error('Vector模板文档会话身份缺失');
     try{
      const imported=await doc.inspect();assertSnapshot(snapshot(edited.metadata),snapshot(imported),'Vector模板保存重开');const roots=edited.ids.map(id=>nativeNodes(imported.nativeVectorRoots).get(id));
      await doc.session.execute('document.activate',{index:doc.nativeDocumentIndex});if((await doc.session.inspect()).uid!==before.raw.uid)throw Error('Vector目标文档原生会话身份失效');const result=await doc.session.execute('edit.dropSelection',{sourceDocument:imported.raw.uid,ids:edited.ids,preserveLayers:roots.every(n=>n.kind.type==='layer'),grab:[0,0],at:[0,0]});if(result.ids?.length!==roots.length)throw Error('Vector模板跨文档复制遗漏根对象');
      const copied=await doc.inspect(),nodes=nativeNodes(copied.nativeVectorRoots);for(let i=0;i<roots.length;i++)assertSnapshot(canonical(roots[i]),canonical(nodes.get(result.ids[i])),'Vector模板跨文档完整原生结构');
      const scale=r.placement[2]/r.frame[2];await doc.session.execute('object.transform',{ids:result.ids,matrix:[scale,0,0,scale,r.placement[0]-scale*r.frame[0],r.placement[1]-scale*r.frame[1]]});
      const positioned=await doc.inspect();for(const id of subtree(positioned,result.ids))inserted.add(id);for(const id of subtree(before,job.remove))removed.add(id);if(job.remove.length)await doc.session.execute('layer.delete',{ids:job.remove});
     }finally{await doc.session.execute('file.close',{index:openedTemplate.index});await doc.session.execute('document.activate',{index:doc.nativeDocumentIndex});}
     await template.verifySource();if(await hashFile(entry.template.path)!==entry.template.fingerprint)throw Error('Vector模板在执行期间变化');
    }finally{template.close();}
   }
   const expected=await doc.inspect();check(doc);try{preserved(cleanup.metadata,expected,removed,inserted);}catch(e){await fs.writeFile(doc.directory+'/snapshot-fail.json',JSON.stringify({before:before.nativeVectorRoots,after:expected.nativeVectorRoots,removed:[...removed],inserted:[...inserted]},null,2));throw e;}const stationary=await doc.exportBoards(doc.directory+'/composed',{format:'png'}),staged=doc.directory+'/edited.ai';await doc.save(staged);check(doc);
   reopened=await w().document('vectorcraft',staged);const after=await reopened.open(staged);check(reopened);assertSnapshot(snapshot(expected),snapshot(after));const final=await reopened.exportBoards(reopened.directory+'/reopened',{format:'png'}),mapped=retainedBoards(before,after,deletion.deletedIds);
   for(const b of deletion.retained){const output=mapped.get(b.id),a=stationary.find(x=>x.id===output.id),f=final.find(x=>x.id===output.id);if(!a||!f)throw Error('Vector模板保留画板图片身份缺失');if(!(await pixels(a.path)).equals(await pixels(f.path)))throw Error('Vector模板保存重开整板像素变化');if(!jobs.some(j=>j.board.id===b.id)&&!(await pixels(originals.find(x=>x.id===b.id).path)).equals(await pixels(f.path)))throw Error('Vector模板跳过画板像素变化');}
   require('./raster-warnings.cjs').assertRasterWarnings([...doc.exportWarnings,...reopened.exportWarnings],'png');check(doc);await fs.mkdir(directory,{recursive:true});const stem='SKU-VectorCraft-'+crypto.randomUUID(),selection=scope.boards.map(b=>{const board=mapped.get(b.templateId);if(!board)throw Error('Vector模板交付缺少保留源画板');return {name:board.name,boardId:board.id,boardKey:'id:'+board.id,crop:board.box,index:after.artboards.indexOf(board)};}),delivery=await require('./delivery.cjs').exportDelivery(reopened,after,selection,{nativeImage:w().nativeImage,destination:directory,stem});
   delivery.boards.forEach((b,i)=>Object.assign(b,{image:b.path,box:b.crop,sourceBox:b.crop,sourceBoardId:scope.boards[i].templateId,planIndex:plan.boards.indexOf(scope.boards[i])}));const output=path.join(directory,stem+'.ai');await fs.copyFile(staged,output,require('node:fs').constants.COPYFILE_EXCL);await require('../../photoshop-delivery.cjs').verifyDelivery({output,delivery},{nativeImage:w().nativeImage,expectedBoards:selection});await doc.verifySource();await reopened.verifySource();
   const fingerprint=await hashFile(output);return {output,format:'AI',reopened:true,engine:'vectorcraft',deletedSourceBoardIds:[...deletion.deletedIds],metadata:after,boards:delivery.boards,delivery,sourceFingerprint:source.fingerprint,fingerprint,...require('./template-preview-scope.cjs').receipt(source,plan,scope,output,fingerprint),artifactFingerprints:await Promise.all(delivery.boards.map(async b=>({path:b.path,hash:await hashFile(b.path)}))),skippedBoardCleanup:{verified:true,mode:'hide',boards:[...cleanup.boards.keys()],requests:scope.cleanupRequests||[]},visualAcceptance:'pending'};
  }finally{reopened?.close();doc.close();}
 };
}
module.exports={createVectorTemplateComposer};
