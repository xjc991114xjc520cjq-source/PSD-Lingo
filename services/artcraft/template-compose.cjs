'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs');
const {flatten}=require('./document.cjs'),{persistent}=require('./native-text.cjs');
const {snapshot,assertSnapshot}=require('./snapshot.cjs');
const check=doc=>{if(doc.warnings.length)throw Error('PhotoCraft 模板制作格式差异：'+doc.warnings.join('；'));};
function locate(metadata,object){
 if(object.steps?.length!==1)throw Error('嵌套模板制作尚未接通验收');
 let nodes=metadata.raw.layers,node;for(const index of object.steps[0].path){node=nodes?.[index];nodes=node?.children;}
 if(!node||node.name!==object.name||persistent(metadata).get(node.id)!==object.persistentLayerId)throw Error('模板对象的原生路径或持久身份已变化');
 return node;
}
function removalClosure(metadata,selected){
 const out=new Set(),parents=new Map();function walk(list){for(const [i,n]of list.entries()){parents.set(n.id,{list,i});walk(n.children||[]);}}walk(metadata.raw.layers);
 for(const id of selected){const p=parents.get(id);if(!p)throw Error('删除对象不在原生目录');out.add(id);for(let i=p.i-1;i>=0&&p.list[i].clipped;i--)out.add(p.list[i].id);}
 return [...out];
}
function subtreeIds(metadata,roots){return new Set(flatten(metadata.raw.layers).filter(n=>roots.includes(n.id)||n.ancestors.some(a=>roots.includes(a.id))).map(n=>n.id));}
function sourcePreserved(before,after,removed,inserted){
 const clean=(m,excluded)=>{const s=snapshot(m),all=flatten(s.tree),counts=new Map();for(const n of all)if(n.smartContents)counts.set(n.smartContents.id,(counts.get(n.smartContents.id)||0)+1);
  for(const n of all)if(n.smartContents&&n.smartContents.instances!==counts.get(n.smartContents.id))throw Error('替换区域外原生对象保留：智能对象实例目录不一致');
  const tree=list=>list.filter(n=>!excluded.has(n.id)).map(({selected,...n})=>({...n,children:tree(n.children)})),retained=tree(s.tree),retainedCounts=new Map();for(const n of flatten(retained))if(n.smartContents)retainedCounts.set(n.smartContents.id,(retainedCounts.get(n.smartContents.id)||0)+1);
  const scoped=list=>list.map(n=>({...n,...(n.smartContents?{smartContents:{...n.smartContents,instances:retainedCounts.get(n.smartContents.id)}}:{}),children:scoped(n.children)}));
  return {...s,boards:s.boards.filter(b=>!excluded.has(b.id)),tree:scoped(retained),layers:s.layers.filter(l=>!excluded.has(l.id)),nativePhotoShapes:s.nativePhotoShapes?.filter(s=>!excluded.has(s.layer))};};
 assertSnapshot(clean(before,removed),clean(after,inserted),'替换区域外原生对象保留');
}
function createTemplateComposer({workflow}){
 const w=()=>typeof workflow==='function'?workflow():workflow;
 return async({source,plan,directory,signal,previewBoardIds,onProgress=()=>{}})=>{
  const p=plan.productTemplate;
  const scope=require('./template-preview-scope.cjs').previewScope(plan,previewBoardIds),requests=scope.requests;
  if(plan.operation!=='edit'||!p?.requests?.length)throw Error('需要已校验的原位模板计划');
  for(const r of requests)if(r.actions.some(a=>!['text','layout','remove','appearance','price-reflow','gift-replace'].includes(a.mode)||!a.steps?.length||a.steps.length>7)||!['group','smart'].includes(r.root.kind)||r.root.steps?.length!==1)throw Error('当前模板原生制作尚未接通该嵌套操作');
  const doc=await w().document('photocraft',source.path);let reopened;
  try{
   signal?.throwIfAborted();const before=await require('./embedded-identity.cjs').capture(doc,await doc.open(source.path),{requireAll:true});if(doc.sourceHash!==source.fingerprint)throw Error('模板原稿已变化');check(doc);
   const ids=persistent(before),boards=before.artboards.map(b=>({...b,id:ids.get(b.id),nativePath:[before.raw.layers.findIndex(n=>n.id===b.id)]}));
   require('../../photoshop-artboard-plan.cjs').validateArtboardPlan(plan,{...before,layers:[],artboards:boards});
   for(const l of before.layers.filter(l=>l.visible))for(const r of l.engineRuns)await doc.resolveFont(r.style.postscript_name||r.style.font_family);
   let originals=await doc.exportBoards(doc.directory+'/original-boards',{format:'png'});const removed=new Set(),inserted=new Set(),written=[];
   const cleanup=await require('./template-cleanup.cjs').apply(doc,before,scope.cleanupRequests,{signal});
   if(cleanup.boards.size){const images=await doc.exportBoards(doc.directory+'/cleaned-boards',{format:'png'});await require('./template-cleanup.cjs').verifyPixels(w(),originals,images,scope.cleanupRequests,before,cleanup.boards);originals=images;}
   const deleted=(p.deletedBoards||[]).map(b=>{const native=before.raw.layers[b.nativePath?.[0]];if(!native?.artboard||ids.get(native.id)!==b.boardId||native.name!==b.name||JSON.stringify(native.artboard.rect)!==JSON.stringify(b.box))throw Error('删除画板的完整原生身份失效');return native.id;});
   // Resolve every source reference before mutations can change a path index.
   const jobs=requests.map(r=>{const b=before.raw.layers.find(n=>n.artboard&&ids.get(n.id)===r.boardId);if(!b)throw Error('模板目标不是原生顶层画板');const selected=r.oldObjects.map(o=>{const n=locate(before,o);if(!flatten(b.children).some(x=>x.id===n.id))throw Error('旧模板不在批准画板');return n.id;});return {request:r,board:b.id,remove:removalClosure(before,selected)};});
   for(const job of jobs){
    signal?.throwIfAborted();const r=job.request,entry=p.templates?.find(t=>t.scanId===r.scanId&&t.templateFileId===r.templateFileId)||(!p.templates?{template:p.template}:null);if(!entry?.template)throw Error('模板路由失效');
    if(await hashFile(entry.template.path)!==entry.template.fingerprint)throw Error('模板附件已变化');
    onProgress({label:'在 PhotoCraft 副本中制作模板 '+(written.length+1)+'/'+jobs.length,indeterminate:true});
    const template=await w().document('photocraft',entry.template.path);
    try{
     const tm=await require('./embedded-identity.cjs').capture(template,await template.open(entry.template.path),{requireAll:true});check(template);
     if(tm.resolution!==before.resolution)throw Error('模板与原稿分辨率不同，字号换算尚未接通验收');
     const originalRoot=r.root.document?null:locate(tm,r.root),catalog=await require('./template-inventory.cjs').inventory(template,{deep:true,signal}),root={...originalRoot,id:await require('./template-edit.cjs').applyTemplateActions(template,{workflow:w(),root:r.root,catalog,actions:r.actions,signal,onProgress})};
     const templateExt=tm.format.toLowerCase();check(template);const edited=await require('./embedded-identity.cjs').capture(template,await template.inspect(),{requireAll:true});await template.save(template.directory+'/prepared.'+templateExt);check(template);await template.verifySource();
     const staged=path.join(doc.directory,'template-'+written.length+'.'+templateExt);await fs.copyFile(template.directory+'/prepared.'+templateExt,staged,require('node:fs').constants.COPYFILE_EXCL);
     doc.addWarnings(await doc.session.request('doc.open',{path:staged}));
     try{
      const imported=await require('./embedded-identity.cjs').capture(doc,await doc.inspect(),{requireAll:true}),identity=require('./roundtrip-identity.cjs').verifyRoundtripIdentity(edited,imported),rootId=identity.actualId(root.id);
      const result=await doc.session.execute('layer.copyToDocument',{source:1,document:0,layers:[rootId],offset:[0,0]});if(result.layers?.length!==1)throw Error('模板跨文档复制未返回唯一根组');
      const copy=result.layers[0],copied=await require('./embedded-identity.cjs').capture(doc,await doc.inspect(),{requireAll:true}),node=flatten(copied.raw.layers).find(n=>n.id===copy);
      const canonical=n=>{const {id,psdId,selected,ancestors,...rest}=n;return {...rest,children:(n.children||[]).map(canonical)};};
      const importedRoot=flatten(imported.raw.layers).find(n=>n.id===rootId),copyExpected=structuredClone(importedRoot);
      // Cross-document copying creates fresh sources and retains sharing within the selected
      // batch. References in unselected template roots do not travel with this root.
      const counts=root=>{const result=new Map();for(const n of flatten([root]))if(n.smartContents)result.set(n.smartContents.id,(result.get(n.smartContents.id)||0)+1);return result;},selectedCounts=counts(importedRoot),copiedCounts=counts(node);
      const scopeCounts=nodes=>{for(const n of nodes){if(n.smartContents)n.smartContents.instances=selectedCounts.get(n.smartContents.id);scopeCounts(n.children||[]);}};scopeCounts([copyExpected]);
      for(const n of flatten([node]))if(n.smartContents&&n.smartContents.instances!==copiedCounts.get(n.smartContents.id))throw Error('跨文档模板智能对象意外关联到未复制对象');
      assertSnapshot(canonical(require('./embedded-identity.cjs').canonicalTree([copyExpected])[0]),canonical(require('./embedded-identity.cjs').canonicalTree([node])[0]),'跨文档模板完整保留');
      const copiedIds=new Map();function pair(a,b){copiedIds.set(a.id,b.id);for(let i=0;i<(a.children||[]).length;i++)pair(a.children[i],b.children[i]);}pair(importedRoot,node);
      const beforeCopy=snapshot(imported),afterCopy=snapshot(copied);
      for(const row of beforeCopy.layers.filter(l=>copiedIds.has(l.id)))assertSnapshot({...row,id:copiedIds.get(row.id)},afterCopy.layers.find(l=>l.id===copiedIds.get(row.id)),'跨文档全部文字样式');
      for(const shape of beforeCopy.nativePhotoShapes.filter(s=>copiedIds.has(s.layer)))assertSnapshot({...shape,layer:copiedIds.get(shape.layer)},afterCopy.nativePhotoShapes.find(s=>s.layer===copiedIds.get(shape.layer)),'跨文档原生图形');
      const rootBounds=async()=>{const b=(await doc.session.execute('layer.list',{flat:true})).layers.find(n=>n.id===copy)?.bounds;if(!b)throw Error('模板根组没有实际原生范围');return b;};
      const priorBounds=await rootBounds();
      doc.addWarnings(await doc.session.execute('layer.moveTo',{layer:copy,target:job.board,position:'into'}));
      const movedBounds=await rootBounds();if(movedBounds[2]!==priorBounds[2]||movedBounds[3]!==priorBounds[3])throw Error('模板归入目标画板时内容尺寸变化');
      // Native reparenting can already translate a subtree between artboards.
      // Measure that move before applying the approved document-space placement.
      const dx=movedBounds[0]-priorBounds[0],dy=movedBounds[1]-priorBounds[1],scale=r.placement[2]/r.frame[2];doc.addWarnings(await doc.session.execute('edit.transform',{layer:copy,matrix:[scale,0,0,scale,r.placement[0]-scale*(r.frame[0]+dx),r.placement[1]-scale*(r.frame[1]+dy)]}));
      const current=await doc.inspect();for(const id of subtreeIds(current,[copy]))inserted.add(id);
      for(const id of subtreeIds(before,job.remove))removed.add(id);
      for(const id of job.remove)await doc.session.execute('layer.delete',{layer:id});
      written.push({board:job.board,root:copy,request:r});
     }finally{await doc.session.request('doc.close',{index:1});await doc.session.request('doc.select',{index:0});}
     await template.verifySource();if(await hashFile(entry.template.path)!==entry.template.fingerprint)throw Error('模板在制作期间变化');
    }finally{template.close();}
   }
   for(const id of subtreeIds(before,deleted))removed.add(id);for(const id of deleted)await doc.session.execute('layer.delete',{layer:id});
   signal?.throwIfAborted();const expected=await require('./embedded-identity.cjs').capture(doc,await doc.inspect(),{requireAll:true});check(doc);sourcePreserved(cleanup.metadata,expected,removed,inserted);
   const stationary=await doc.exportBoards(doc.directory+'/composed-png',{format:'png'}),format=plan.outputFormat==='auto'?before.format:plan.outputFormat;if(!['PSD','PSB'].includes(format))throw Error('PhotoCraft 模板输出格式无效');
   await doc.save(doc.directory+'/edited.'+format.toLowerCase());check(doc);
   reopened=await w().document('photocraft',doc.directory+'/edited.'+format.toLowerCase());const after=await require('./embedded-identity.cjs').capture(reopened,await reopened.open(doc.directory+'/edited.'+format.toLowerCase()),{requireAll:true}),identity=require('./roundtrip-identity.cjs').verifyRoundtripIdentity(expected,after);check(reopened);
   const opened=await reopened.exportBoards(reopened.directory+'/reopened-png',{format:'png'});
   require('./raster-warnings.cjs').assertRasterWarnings([...doc.exportWarnings,...reopened.exportWarnings],'png');
   const pixels=async file=>w().nativeImage.createFromBuffer(await fs.readFile(file)).toBitmap();
   for(const b of before.artboards.filter(b=>!deleted.includes(b.id))){const saved=stationary.find(x=>x.id===b.id),actual=opened.find(x=>x.id===identity.actualId(b.id));if(!saved||!actual||!(await pixels(saved.path)).equals(await pixels(actual.path)))throw Error('模板保存重开后整板像素变化');if(!written.some(j=>j.board===b.id)&&!(await pixels(originals.find(x=>x.id===b.id).path)).equals(await pixels(actual.path)))throw Error('跳过画板的整板像素变化');}
   signal?.throwIfAborted();await fs.mkdir(directory,{recursive:true});const stem='SKU-PhotoCraft-'+crypto.randomUUID(),selection=scope.boards.map(b=>{const original=before.artboards.find(x=>ids.get(x.id)===b.templateId),actual=after.artboards.find(x=>x.id===identity.actualId(original.id));return {name:actual.name,boardId:actual.id,boardKey:'id:'+actual.id,crop:actual.box,index:after.artboards.indexOf(actual)};});
   const delivery=await require('./delivery.cjs').exportDelivery(reopened,after,selection,{nativeImage:w().nativeImage,destination:directory,stem});
   delivery.boards.forEach((b,i)=>Object.assign(b,{image:b.path,box:b.crop,sourceBox:b.crop,sourceBoardId:scope.boards[i].templateId,planIndex:plan.boards.indexOf(scope.boards[i])}));
   const output=path.join(directory,stem+'.'+format.toLowerCase());await fs.copyFile(doc.directory+'/edited.'+format.toLowerCase(),output,require('node:fs').constants.COPYFILE_EXCL);await require('../../photoshop-delivery.cjs').verifyDelivery({output,delivery},{nativeImage:w().nativeImage,expectedBoards:selection});
   await doc.verifySource();await reopened.verifySource();const fingerprint=await hashFile(output);return {output,format,reopened:true,engine:'photocraft',metadata:after,boards:delivery.boards,delivery,sourceFingerprint:source.fingerprint,fingerprint,...require('./template-preview-scope.cjs').receipt(source,plan,scope,output,fingerprint),artifactFingerprints:await Promise.all(delivery.boards.map(async b=>({path:b.path,hash:await hashFile(b.path)}))),skippedBoardCleanup:{verified:true,mode:'hide',boards:[...cleanup.boards.keys()],requests:scope.cleanupRequests||[]},visualAcceptance:'pending'};
  }finally{reopened?.close();doc.close();}
 };
}
module.exports={createTemplateComposer,removalClosure,sourcePreserved,locate};
