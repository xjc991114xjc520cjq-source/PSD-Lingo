'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {ArtcraftDocument}=require('./document.cjs');
const {hashFile}=require('../../photoshop-file-io.cjs');
function selectedEngine(file,selection='adobe'){
 if(!['adobe','artcraft'].includes(selection))throw Error('未知制作后端：'+selection);
 return selection==='adobe'?null:/\.ai$/i.test(file)?'vectorcraft':'photocraft';
}
class ArtcraftWorkflow{
 constructor({directory,executables={},nativeImage,scratchRoots=()=>[]}){this.directory=directory;this.executables=executables;this.nativeImage=nativeImage;this.scratchRoots=scratchRoots;this.fontCatalog=new(require('./fonts.cjs').FontCatalog)({createSession:async kind=>(await this.document(kind,path.join(this.directory,'font-catalog'))).session});}
 fonts(kind,options){return this.fontCatalog.get(kind,options);}
 async document(kind,file,{approvedScratchRoots=[]}={}){
  const directory=path.join(this.directory,crypto.randomUUID());await fs.mkdir(directory,{recursive:true});
  const executable=require('./executables.cjs').executableFor(kind,{executables:this.executables});
  const memoryLaunch=kind==='photocraft'?await require('./memory-launch.cjs').preparePhotoLaunch({executable,workRoot:this.directory,approvedRoots:[...await this.scratchRoots(),...approvedScratchRoots]}):undefined;
  try{return new ArtcraftDocument({kind,directory,readRoots:[path.dirname(file)],executable,memoryLaunch});}catch(e){await memoryLaunch?.cleanup?.();throw e;}
 }
 async read(file,{preview=true,kind=selectedEngine(file,'artcraft')}={}){
  const doc=await this.document(kind,file);
  try{
   const metadata=await doc.open(file);
   if(metadata.bitsPerChannel!==8||metadata.colorMode!==3)throw Error('ArtCraft 当前导入流程只接受实际 8 位 RGB 文档');
   const overview=metadata.artboards.length>1||metadata.artboards.some(b=>b.box[0]!==0||b.box[1]!==0);
   let image;
   if(overview){
    const geometry=require('./overview.cjs').overviewGeometry(metadata);Object.assign(metadata,geometry);
    if(preview)image=(await require('./overview.cjs').exportOverview(doc,metadata,this.nativeImage,{readOnlyImport:true})).image;
   }else if(preview){const output=path.join(doc.directory,'preview.png');await doc.exportImage(output);image='data:image/png;base64,'+(await fs.readFile(output)).toString('base64');}
   await doc.verifySource();return {path:file,name:path.basename(file),fingerprint:doc.sourceHash,format:metadata.format,metadata,preview:image};
  }finally{doc.close();}
 }
 assertSupported(file){
  if((file.jobs||[]).some(job=>Object.hasOwn(job,'spans')))throw Error('普通改字计划不能携带混合样式分段，请使用 mixedTextEdits');
  if(file.extractedContainers?.length&&(file.engine||selectedEngine(file.path,'artcraft'))!=='photocraft')throw Error('VectorCraft extractedContainers 尚未接通验收，已停止制作');
  for(const job of file.jobs||[])if((job.position||job.smart||job.manual)&&!job.previewLayout)throw Error('ArtCraft 排版参数缺少对应预览合同');
 }
 async applyActions(doc,actions=[],metadata,jobs=[]){
  require('../../native-text-objects.cjs').validateTextActions(actions,{layers:metadata.layers,jobs});
  for(const a of actions)await doc.session.execute(a.mode==='clear'?'layer.delete':'layer.setProps',doc.kind==='photocraft'?{layer:a.layerId,...(a.mode==='hidden'?{visible:false}:{})}:{id:a.layerId,...(a.mode==='hidden'?{visible:false}:{})});
 }
 async preflightEdits(doc,file,before){
    this.assertSupported(file);
    before=require('./extraction.cjs').prepare(before,file.extractedContainers,doc.sourceHash,{textActions:file.textActions});
    require('./containers.cjs').validate(file.containerEdits,before,file.jobs.map(j=>j.layerId),{artworkHides:file.artworkHides,creations:file.jobs.filter(j=>j.nativeCreation)});
    require('../../artwork-visibility.cjs').validateArtworkHides(file.artworkHides,{objects:before.artworkObjects,format:before.format,jobs:[...(file.jobs||[]),...(file.mixedTextEdits||[]),...(file.typographyEdits||[])],textActions:file.textActions});
    require('../../native-text-objects.cjs').validateTextActions(file.textActions,{layers:before.layers,jobs:file.jobs});
    await require('./mixed-text.cjs').preflight(doc,file.mixedTextEdits,before,{jobs:file.jobs,textActions:file.textActions});
    for(const job of [...file.jobs,...(file.mixedTextEdits||[])]){
     if(job.nativeCreation){require('./creation.cjs').creationBoard(job,before);await doc.resolveFont(job.previewLayout.font);continue;}
     const l=before.layers.find(l=>l.id===job.layerId);
     const mixed=(file.mixedTextEdits||[]).includes(job);
     if(!l||!l.supported&&!mixed||l.original!==job.original)throw Error('原始文字或可编辑状态已变化：'+job.layerId);
     if(!mixed&&(l.font!==job.font||l.size!==job.size||JSON.stringify(l.box)!==JSON.stringify(job.box)))throw Error('文字层元数据校验失败：'+job.layerId);
    }
    require('../typography.cjs').validateTypographyEdits(file.typographyEdits);
    for(const edit of file.typographyEdits||[]){require('./typography-source.cjs').assertSource(before,edit);await doc.resolveFont(edit.typography.font);}
 }
 async applyEdits(doc,file,before){
  await this.preflightEdits(doc,file,before);const createdLayers=[];
    for(const job of [...file.jobs,...(file.mixedTextEdits||[])]){
     if(job.nativeCreation){createdLayers.push(await doc.createText(job));continue;}
     await doc.replace(job.layerId,{...job,target:job.previewLayout?.text??job.target});if(job.previewLayout)await doc.applyPreview(job.layerId,job.previewLayout);
    }
    const writtenJobs=file.jobs.map(job=>{const created=createdLayers.find(l=>l.workspaceLayerId===job.layerId);if(!created)return job;const {nativeCreation,...written}=job;return {...written,layerId:created.layerId};});
    require('../typography.cjs').validateTypographyEdits(file.typographyEdits);
    for(const edit of file.typographyEdits||[]){require('./typography-source.cjs').assertSource(before,edit);await doc.applyTypography(edit.layerId,edit.typography);}
    await this.applyActions(doc,file.textActions,before,file.jobs);
    await this.applyArtwork(doc,file.artworkHides);
    const prepared=require('./extraction.cjs').prepare(before,file.extractedContainers,doc.sourceHash,{textActions:file.textActions}),writtenContainerEdits=await require('./extraction.cjs').materialize(doc,file.extractedContainers,file.containerEdits,prepared);
    await require('./containers.cjs').apply(doc,writtenContainerEdits);
  return {createdLayers,writtenJobs,writtenContainerEdits};
 }
 async applyArtwork(doc,edits=[]){for(const e of edits)await doc.session.execute('layer.setProps',{id:Number(e.objectId.slice(2)),visible:false});}
 async inspectArtwork(file,{fingerprint,objectId}){
  if(!this.nativeImage)throw Error('ArtCraft 对象局部对照需要实际图片解码支持');
  const doc=await this.document('vectorcraft',file);
  try{
   const metadata=await doc.open(file);if(doc.sourceHash!==fingerprint)throw Error('AI 原稿已变化');
   const object=metadata.artworkObjects.find(o=>o.objectId===objectId);if(!object)throw Error('对象不存在或不受支持');
   const b=object.box,bb=object.boardBox,pad=Math.max(16,b[3]*.5),x=Math.max(bb[0],Math.floor(b[0]-pad)),y=Math.max(bb[1],Math.floor(b[1]-pad)),right=Math.min(bb[0]+bb[2],Math.ceil(b[0]+b[2]+pad)),bottom=Math.min(bb[1]+bb[3],Math.ceil(b[1]+b[3]+pad)),crop=[x,y,right-x,bottom-y];
   const images=[];
   for(let i=0;i<2;i++){
    if(i)await this.applyArtwork(doc,[{objectId}]);
    let image;if(metadata.artboards.length>1||metadata.artboards.some(b=>b.box[0]!==0||b.box[1]!==0))image=(await require('./overview.cjs').exportOverview(doc,metadata,this.nativeImage)).image;
    else{const output=path.join(doc.directory,'artwork-'+i+'.png');await doc.exportImage(output);image='data:image/png;base64,'+(await fs.readFile(output)).toString('base64');}
    require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'png');
    const native=this.nativeImage.createFromDataURL(image),size=native.getSize();
    if(native.isEmpty()||!crop.every(Number.isInteger)||x<0||y<0||crop[2]<=0||crop[3]<=0||right>size.width||bottom>size.height)throw Error('ArtCraft 对象局部对照范围或图片无效');
    images.push(native.crop({x,y,width:crop[2],height:crop[3]}).toDataURL());
   }
   await doc.verifySource();return {object,crop,evidence:[{stage:'object-before',crop},{stage:'object-hidden-candidate',crop}],images};
  }finally{doc.close();}
 }
 async background(file,ids,options={}){
  this.assertSupported({...options,path:file,jobs:[]});
  const doc=await this.document(selectedEngine(file,'artcraft'),file);
  try{
   const metadata=require('./extraction.cjs').prepare(await doc.open(file),options.extractedContainers,doc.sourceHash,{textActions:options.textActions});
   if(options.fingerprint&&doc.sourceHash!==options.fingerprint)throw Error('原稿已变化');
   const backgroundJobs=ids.map(layerId=>({layerId})),mixed=require('./mixed-text.cjs');
   await mixed.preflight(doc,options.mixedTextEdits,metadata,{jobs:backgroundJobs,textActions:options.textActions});
   for(const edit of options.mixedTextEdits||[])await doc.replace(edit.layerId,edit);
   require('../typography.cjs').validateTypographyEdits(options.typographyEdits);
   for(const edit of options.typographyEdits||[]){require('./typography-source.cjs').assertSource(metadata,edit);await doc.applyTypography(edit.layerId,edit.typography);}
   require('./containers.cjs').validate(options.containerEdits,metadata,ids,{artworkHides:options.artworkHides});
   const mappedContainerEdits=await require('./extraction.cjs').materialize(doc,options.extractedContainers,options.containerEdits,metadata);
   await require('./containers.cjs').apply(doc,mappedContainerEdits);
   require('../../artwork-visibility.cjs').validateArtworkHides(options.artworkHides,{objects:metadata.artworkObjects,format:metadata.format,jobs:[...backgroundJobs,...(options.mixedTextEdits||[]),...(options.typographyEdits||[])],textActions:options.textActions});
   await this.applyArtwork(doc,options.artworkHides);
   await this.applyActions(doc,options.textActions,metadata,ids.map(layerId=>({layerId})));
   for(const id of ids){
    // Negative IDs belong to workspace-only creations; they have no source glyphs to hide.
    if(Number.isInteger(id)&&id<0)continue;
    if(!metadata.layers.some(l=>l.id===id))throw Error('背景预览文字不存在：'+id);await doc.session.execute('layer.setProps',doc.kind==='photocraft'?{layer:id,visible:false}:{id,visible:false});
   }
   let image;
   if(doc.warnings.length)throw Error('引擎报告格式差异，需核验：'+doc.warnings.join('；'));
   if(metadata.artboards.length>1||metadata.artboards.some(b=>b.box[0]!==0||b.box[1]!==0))image=(await require('./overview.cjs').exportOverview(doc,metadata,this.nativeImage)).image;
   else{const output=path.join(doc.directory,'background.png');await doc.exportImage(output);require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'png');image='data:image/png;base64,'+(await fs.readFile(output)).toString('base64');}
   await doc.verifySource();return image;
  }finally{doc.close();}
 }
 async run(plan,outputDirectory){
  // Validate the whole batch before producing any partial results.
  require('../../core.cjs').validatePlan(plan);for(const file of plan.files)this.assertSupported(file);
  const results=[];
  for(const file of plan.files){
   const kind=file.engine||selectedEngine(file.path,'artcraft');let doc,output;const createdLayers=[];
   try{
    if(await hashFile(file.path)!==file.fingerprint)throw Error('原稿已变化，请重新导入');
    doc=await this.document(kind,file.path,{approvedScratchRoots:outputDirectory?[outputDirectory]:[]});const before=await doc.open(file.path);
    if(before.bitsPerChannel!==8||before.colorMode!==3)throw Error('ArtCraft 当前制作流程只接受实际 8 位 RGB 文档');
    const multi=before.artboards.length>1||before.artboards.some(b=>b.box[0]!==0||b.box[1]!==0);
    if(multi)require('./overview.cjs').overviewGeometry(before);
    const selection=require('./delivery.cjs').deliverySelection(file,require('./extraction.cjs').prepare(before,file.extractedContainers,doc.sourceHash,{textActions:file.textActions}));
    if((multi||file.deliveryBoards?.length)&&!this.nativeImage)throw Error('ArtCraft 逐画板交付需要实际图片解码支持');
    const applied=await this.applyEdits(doc,file,before);createdLayers.push(...applied.createdLayers);const writtenJobs=applied.writtenJobs;
    const expectedMetadata=await doc.inspect(),expected=require('./snapshot.cjs').snapshot(expectedMetadata);
    const destination=outputDirectory||path.dirname(file.path);await fs.mkdir(destination,{recursive:true});
    const stem=path.basename(file.path,path.extname(file.path))+'-ArtCraft-'+crypto.randomUUID();
    const staged=path.join(doc.directory,'edited'+path.extname(file.path));
    await doc.save(staged);await doc.verifySource();
    const target=path.join(destination,stem+path.extname(file.path)),jpg=path.join(destination,stem+'.jpg');
    await fs.copyFile(staged,target,require('node:fs').constants.COPYFILE_EXCL);output=target;
    // All expected structure/style evidence is already captured above. Release
    // the editing process before reopening the saved copy for full validation.
    // Waiting for actual exit avoids retaining two large documents at once.
    await doc.closeAndWait();
    const verification=await this.document(kind,output,{approvedScratchRoots:outputDirectory?[outputDirectory]:[]});let delivery;
    try{
     const after=await verification.open(output);
     const actual=require('./snapshot.cjs').snapshot(after);
     let identity;
     try{identity=kind==='photocraft'?require('./roundtrip-identity.cjs').verifyRoundtripIdentity(expectedMetadata,after):(require('./snapshot.cjs').assertSnapshot(expected,actual),{actualId:id=>id});}catch(error){await fs.writeFile(path.join(doc.directory,'roundtrip-mismatch.json'),JSON.stringify({error:error.message,expected,actual,psdExportLayerIds:expectedMetadata.raw.psdExportLayerIds},null,2));throw error;}
     const mapped=edit=>({...edit,layerId:identity.actualId(edit.layerId)});
     for(const job of [...writtenJobs,...(file.mixedTextEdits||[])])if(!after.layers.some(l=>l.id===identity.actualId(job.layerId)&&l.original===(job.previewLayout?.text??job.target).replace(/\r\n?/g,'\n')))throw Error('保存重开文字核验失败：'+job.layerId);
     for(const created of createdLayers)require('./snapshot.cjs').assertSnapshot(created.glyphBox,await verification.inkBounds(identity.actualId(created.layerId)),'新增文字保存重开可见字形');
     for(const a of file.textActions||[]){const l=a.mode==='clear'?expectedMetadata.layers.find(l=>l.id===a.layerId):after.layers.find(l=>l.id===identity.actualId(a.layerId));if(a.mode==='clear'?!!l:!l?.hidden)throw Error('保存重开文字对象处理核验失败：'+a.layerId);}
     if(verification.warnings.length||doc.warnings.length)throw Error('引擎报告格式差异，需核验：'+[...doc.warnings,...verification.warnings].join('；'));
     const reopenedSelection=selection.map(b=>{if(b.boardId==null)return b;const actualBoard=after.artboards.find(a=>a.id===identity.actualId(b.boardId));if(!actualBoard)throw Error('保存重开交付画板不存在');return {...b,...require('../../board-identity.cjs').boardFields(actualBoard)};});
     require('./delivery.cjs').deliverySelection({...file,artworkHides:[],deliveryBoards:reopenedSelection,jobs:writtenJobs.map(mapped),mixedTextEdits:(file.mixedTextEdits||[]).map(mapped),extractedContainers:[],containerEdits:(applied.writtenContainerEdits||[]).map(e=>({...e,layerId:identity.actualId(e.layerId)})),typographyEdits:(file.typographyEdits||[]).map(mapped),textActions:(file.textActions||[]).filter(a=>a.mode!=='clear').map(mapped)},after);
     if(multi||file.deliveryBoards?.length){delivery=await require('./delivery.cjs').exportDelivery(verification,after,reopenedSelection,{nativeImage:this.nativeImage,destination,stem});delivery.boards=delivery.boards.map((b,i)=>({...b,...require('../../board-identity.cjs').boardFields(selection[i]),...(b.boardId!==selection[i].boardId?{nativeBoardId:b.boardId}:{})}));}
     else{const stagedJpg=path.join(verification.directory,'reopened.jpg');await verification.exportImage(stagedJpg);require('./raster-warnings.cjs').assertRasterWarnings(verification.exportWarnings,'jpg');await fs.copyFile(stagedJpg,jpg,require('node:fs').constants.COPYFILE_EXCL);}
     await verification.verifySource();
     for(const created of createdLayers){created.layerId=identity.actualId(created.layerId);if(created.boardId!=null){const board=after.artboards.find(b=>b.id===identity.actualId(created.boardId));Object.assign(created,require('../../board-identity.cjs').boardFields(board));}}
    }finally{verification.close();}
    await doc.verifySource();
    const result={file:file.name,output,...(createdLayers.length?{createdLayers}:{}),...(delivery?{delivery,jpgFiles:delivery.boards.map(b=>b.path),...(delivery.boards.length===1?{jpg:delivery.boards[0].path}:{})}:{jpg}),engine:kind,status:'结构核验通过，视觉验收待完成',visualAcceptance:'pending'};
    if(delivery)await require('../../photoshop-delivery.cjs').verifyDelivery(result,{nativeImage:this.nativeImage,expectedBoards:selection});
    results.push(result);
   }catch(error){results.push({file:file.name,...(output?{output}:{}),error:error.message,status:'未通过'});}
   finally{doc?.close();}
  }
  return results;
 }
 async previewCreations(plan){
  // A measured preview is a new plan proposal. run() continues to verify its exact bounds.
  require('../../core.cjs').validatePlan(plan);
  const proposal=structuredClone(plan),previews=[];
  for(const file of proposal.files){
   this.assertSupported(file);
   if(file.backend!=='artcraft'||!file.jobs.some(j=>j.nativeCreation))throw Error('Craft 原生新增文字预览需要包含新增文字计划');
   const doc=await this.document(file.engine||selectedEngine(file.path,'artcraft'),file.path);
   try{
    const before=await doc.open(file.path);if(doc.sourceHash!==file.fingerprint)throw Error('原稿已变化，请重新导入');
    if(before.bitsPerChannel!==8||before.colorMode!==3)throw Error('ArtCraft 当前预览流程只接受实际 8 位 RGB 文档');
    // Creation selects the new temporary object. Selection is transient preview UI state.
    const unselectedTree=nodes=>(nodes||[]).map(({selected,...n})=>({...n,children:unselectedTree(n.children)}));
    const sourceSnapshot=require('./snapshot.cjs').snapshot({...before,raw:{...before.raw,layers:unselectedTree(before.raw.layers)}}),created=[];
    await this.preflightEdits(doc,file,before);
    for(const job of file.jobs.filter(j=>j.nativeCreation)){const measured=await doc.createText(job,{measureLayout:true});job.previewLayout=measured.previewLayout;created.push(measured);}
    if(doc.warnings.length)throw Error('引擎报告格式差异，需核验：'+doc.warnings.join('；'));
    // Remove our temporary additions before comparing container bounds as well as source leaves.
    for(const c of created)await doc.session.execute('layer.delete',doc.kind==='photocraft'?{layer:c.layerId}:{id:c.layerId});
    const restored=await doc.inspect();restored.raw.layers=unselectedTree(restored.raw.layers);
    require('./snapshot.cjs').assertSnapshot(sourceSnapshot,require('./snapshot.cjs').snapshot(restored),'预览保留原始对象');
    const applied=await this.applyEdits(doc,file,before);
    if(doc.warnings.length)throw Error('引擎报告格式差异，需核验：'+doc.warnings.join('；'));
    const after=await doc.inspect();
    let image;
    if(after.artboards.length>1||after.artboards.some(b=>b.box[0]!==0||b.box[1]!==0))image=(await require('./overview.cjs').exportOverview(doc,after,this.nativeImage)).image;
    else{const output=path.join(doc.directory,'creation-preview.png');await doc.exportImage(output);require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'png');image='data:image/png;base64,'+(await fs.readFile(output)).toString('base64');}
    await doc.verifySource();previews.push({path:file.path,fingerprint:file.fingerprint,image,createdLayers:applied.createdLayers});
   }finally{doc.close();}
  }
  require('../../core.cjs').validatePlan(proposal);return {plan:proposal,previews};
 }
}
module.exports={ArtcraftWorkflow,selectedEngine};
