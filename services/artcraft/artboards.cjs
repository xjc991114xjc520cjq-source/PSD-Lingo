'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {validateArtboardPlan}=require('../../photoshop-artboard-plan.cjs'),{hashFile}=require('../../photoshop-file-io.cjs'),{assertSnapshot}=require('./snapshot.cjs'),{flatten}=require('./document.cjs');
function nativeMetadata(metadata){
 if(metadata.engine!=='photocraft'||!['PSD','PSB'].includes(metadata.format)||metadata.bitsPerChannel!==8||metadata.colorMode!==3)throw Error('PhotoCraft 画板制作目前只接受8位RGB PSD/PSB');
 const roots=metadata.raw.layers;if(!metadata.artboards.length||metadata.artboards.some(b=>b.id==null||!roots.some(n=>n.id===b.id&&n.artboard)))throw Error('请先使用具有真实顶层画板的原稿；整画布转换尚未接通验收');
 return {...metadata,layers:metadata.layers.map(l=>({...l,nativePath:[...l.enginePath],mixedStyleRuns:l.engineRuns.map(r=>({from:r.start,to:r.end,signature:JSON.stringify(r.style)}))})),artboards:metadata.artboards.map(b=>({...b,nativePath:[b.id]}))};
}
function createArtboardEngine({workflow}){
 const w=()=>typeof workflow==='function'?workflow():workflow,check=doc=>{if(doc.warnings.length)throw Error('PhotoCraft 画板格式差异：'+doc.warnings.join('；'));};
 const open=async source=>{const doc=await w().document('photocraft',source.path);try{const metadata=nativeMetadata(await doc.open(source.path));if(doc.sourceHash!==source.fingerprint)throw Error('画板原稿已变化');check(doc);for(const l of metadata.layers.filter(l=>l.visible))for(const r of l.engineRuns)await doc.resolveFont(r.style.postscript_name||r.style.font_family);return {doc,metadata};}catch(e){doc.close();throw e;}};
 return {
 async inspect({source}){const {doc,metadata}=await open(source);try{await doc.verifySource();return metadata;}finally{doc.close();}},
 async validate({source,plan}){const {doc,metadata}=await open(source);try{validateArtboardPlan(plan,metadata);await doc.verifySource();}finally{doc.close();}},
 async run({source,plan,directory,onProgress=()=>{}}){
  if(plan.productMapping||plan.productTemplate||plan.nativeTextScanId||plan.productCopyScanId||plan.deleteBoardIds?.length)throw Error('画板制作不能混用产品或深层文字计划');
  const {doc,metadata:before}=await open(source);let reopened;
  try{
   const planned=validateArtboardPlan(plan,before);if(before.engineUnsupported.length)throw Error('嵌套智能对象的画板合成保留尚未完成验收');
   const format=plan.outputFormat==='auto'?path.extname(source.path).slice(1).toUpperCase():plan.outputFormat;
   const originals=await doc.exportBoards(doc.directory+'/source-boards',{format:'jpg'}),refs=[];
   onProgress({label:'在 PhotoCraft 副本中复制、命名和排列批准画板',indeterminate:true});
   const canonical=(node,root=false)=>{const {id,psdId,selected,...n}=node;return {...n,...(root?{name:'<board>'}:{}),children:(node.children||[]).map(n=>canonical(n))};};
   for(let i=0;i<planned.length;i++){
    const b=planned[i];let id,map=new Map();
    if(b.mode==='blank'){const r=await doc.session.execute('layer.new.artboard',{name:b.name,rect:b.box,background:'white'});id=r.layer;}
    else if(plan.operation==='compose'||!plan.operation){
     if(b.templateId==null)throw Error('整画布转换尚未接通验收');const sourceNode=before.raw.layers.find(n=>n.id===b.templateId),r=await doc.session.execute('layer.duplicate',{layer:b.templateId,inPlace:true,name:b.name});id=r.layer;
     const copy=(await doc.inspect()).raw.layers.find(n=>n.id===id);assertSnapshot(canonical(sourceNode,true),canonical(copy,true),'画板复制保留结构');
     const pair=(a,b)=>{map.set(a.id,b.id);for(let n=0;n<(a.children||[]).length;n++)pair(a.children[n],b.children[n]);};pair(sourceNode,copy);
    }else {id=b.templateId;map=new Map(flatten(before.raw.layers.find(n=>n.id===id).children).map(n=>[n.id,n.id]));}
    refs.push({id,map,planned:b,index:i});
   }
   if(plan.operation==='compose'||!plan.operation)for(const n of before.raw.layers)await doc.session.execute('layer.delete',{layer:n.id});
   for(const ref of refs){
    for(const c of ref.planned.changes){const original=before.layers.find(l=>l.id===c.layerId),id=ref.map.get(c.layerId);if(!id||!original||original.issues.length||original.previewIssues.length)throw Error('画板文字暂不支持当前原生修改');for(const r of original.engineRuns)await doc.resolveFont(r.style.postscript_name||r.style.font_family);await doc.replace(id,c);doc.addWarnings(await doc.session.execute('layer.setProps',{layer:id,name:original.name}));}
    doc.addWarnings(await doc.session.execute('layer.setProps',{layer:ref.id,name:ref.planned.name}));
   }
   const stationary=await doc.exportBoards(doc.directory+'/before-move',{format:'png'});
   for(const ref of refs)if(!['rename','edit'].includes(plan.operation))doc.addWarnings(await doc.session.execute('layer.artboard.set',{layer:ref.id,rect:ref.planned.box,name:ref.planned.name,moveContents:true}));
   if(plan.operation==='compose'||!plan.operation){
    const maxWidth=Math.max(...planned.map(b=>b.box[2])),maxHeight=Math.max(...planned.map(b=>b.box[3])),columns=Math.min(plan.columns,planned.length),rows=Math.ceil(planned.length/plan.columns);
    doc.addWarnings(await doc.session.execute('image.canvasSize',{width:columns*maxWidth+(columns-1)*plan.gap,height:rows*maxHeight+(rows-1)*plan.gap,anchor:'topLeft'}));
   }
   const expected=await doc.inspect();check(doc);if(expected.artboards.length!==planned.length)throw Error('批准画板数量不一致');
   if(['rename','arrange','edit'].includes(plan.operation))for(const n of before.raw.layers.filter(n=>!n.artboard)){const current=expected.raw.layers.find(v=>v.id===n.id);if(!current)throw Error('画板外原生对象丢失');assertSnapshot(canonical(n),canonical(current),'画板外对象保留');}
   for(const ref of refs){const b=expected.artboards.find(b=>b.id===ref.id);if(!b||b.name!==ref.planned.name)throw Error('批准画板身份或名称不一致');assertSnapshot(ref.planned.box,b.box,'批准画板范围');for(const c of ref.planned.changes){const l=expected.layers.find(l=>l.id===ref.map.get(c.layerId));if(l?.original!==c.target)throw Error('批准画板文字不一致');if(!require('../../board-identity.cjs').contains(b.box,l.box))throw Error('批准画板文字的实际字形超出画板，请调整排版后再生成');}}
   await doc.save(doc.directory+'/edited.'+format.toLowerCase());check(doc);await doc.verifySource();reopened=await w().document('photocraft',doc.directory+'/edited.'+format.toLowerCase());const after=await reopened.open(doc.directory+'/edited.'+format.toLowerCase()),identity=require('./roundtrip-identity.cjs').verifyRoundtripIdentity(expected,after);check(reopened);
   const moved=await reopened.exportBoards(reopened.directory+'/reopened-png',{format:'png'});require('./raster-warnings.cjs').assertRasterWarnings([...doc.exportWarnings,...reopened.exportWarnings],'png');
   for(const ref of refs){const original=stationary.find(b=>b.id===ref.id),current=moved.find(b=>b.id===identity.actualId(ref.id));if(!original||!current||!w().nativeImage.createFromBuffer(await fs.readFile(original.path)).toBitmap().equals(w().nativeImage.createFromBuffer(await fs.readFile(current.path)).toBitmap()))throw Error('画板移动或保存重开后实际像素变化');}
   await fs.mkdir(directory,{recursive:true});const stem=(plan.documentName||'Artboards')+'-PhotoCraft-'+crypto.randomUUID(),selection=refs.map(ref=>{const b=after.artboards.find(b=>b.id===identity.actualId(ref.id));return {name:b.name,boardId:b.id,boardKey:'id:'+b.id,crop:b.box,index:after.artboards.indexOf(b)};});
   const delivery=await require('./delivery.cjs').exportDelivery(reopened,after,selection,{nativeImage:w().nativeImage,destination:directory,stem});
   for(let i=0;i<refs.length;i++){const b=delivery.boards[i],ref=refs[i];Object.assign(b,{image:b.path,box:[...ref.planned.box],sourceBox:[...ref.planned.sourceBox],sourceBoardId:ref.planned.templateId,planIndex:i,checks:ref.planned.changes});if(ref.planned.mode==='duplicate'){const sourceImage=originals.find(b=>b.id===ref.planned.templateId);b.sourceImage=path.join(directory,stem+'.source-'+i+'.jpg');await fs.copyFile(sourceImage.path,b.sourceImage,require('node:fs').constants.COPYFILE_EXCL);}}
   const output=path.join(directory,stem+'.'+format.toLowerCase());await fs.copyFile(doc.directory+'/edited.'+format.toLowerCase(),output,require('node:fs').constants.COPYFILE_EXCL);await require('../../photoshop-delivery.cjs').verifyDelivery({output,delivery},{nativeImage:w().nativeImage,expectedBoards:selection});
   const layers=after.layers.map(l=>{let c;for(const ref of refs)for(const change of ref.planned.changes)if(identity.actualId(ref.map.get(change.layerId))===l.id)c=change;return {...l,...(c?{customText:c.target,recordId:c.recordIds[0],nativeVerifiedText:true}:{})};});
   await doc.verifySource();await reopened.verifySource();return {output,format,reopened:true,boards:delivery.boards,delivery,metadata:{...after,layers},fingerprint:await hashFile(output),sourceFingerprint:source.fingerprint,artifactFingerprints:await Promise.all(delivery.boards.flatMap(b=>[b.path,...(b.sourceImage?[b.sourceImage]:[])]).map(async file=>({path:file,hash:await hashFile(file)}))),engine:'photocraft',visualAcceptance:'pending'};
  }finally{reopened?.close();doc.close();}
 }
 };
}
module.exports={nativeMetadata,createArtboardEngine};
