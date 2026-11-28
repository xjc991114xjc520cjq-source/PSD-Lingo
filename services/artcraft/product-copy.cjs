'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs');
const {boardIdentity}=require('./product-board-preview.cjs');
const {snapshot,assertSnapshot}=require('./snapshot.cjs');
const {mappingRecords,productCopyPlan}=require('../../sku-product-copy.cjs');
const samePath=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
function assertEditScope(before,after,ids){
 if(before.engine==='vectorcraft')require('./vector-product-copy.cjs').assertScope(before,after,ids);
 const affected=new Set(ids);for(const l of before.layers)if(affected.has(l.id))for(const id of l.enginePath)affected.add(id);
 // Vector's generic display name may derive from the edited text. The native
 // scope check above still compares the real explicit name without masking it.
 const tree=list=>(list||[]).map(({selected,...n})=>{const result={...n,children:tree(n.children)};if(affected.has(n.id))delete result.bounds;if(ids.includes(n.id)){delete result.text;if(before.engine==='vectorcraft')delete result.name;}return result;});
 assertSnapshot({width:before.width,height:before.height,boards:before.artboards,tree:tree(before.raw.layers),shapes:before.nativePhotoShapes},{width:after.width,height:after.height,boards:after.artboards,tree:tree(after.raw.layers),shapes:after.nativePhotoShapes},'产品修改范围');
 for(const l of before.layers)if(!ids.includes(l.id))assertSnapshot(l,after.layers.find(v=>v.id===l.id),'未修改产品文字');
}
function productMetadata(metadata,mapping,regions){
 if(metadata.engine==='vectorcraft')return require('./vector-product-copy.cjs').metadataFor(metadata,mapping,regions);
 const pairs=mapping.source.boards.map(b=>boardIdentity(metadata,mapping.source.boards,b.id)),nodes=[];
 const visit=list=>{for(const n of list||[]){nodes.push(n);visit(n.children);}};visit(metadata.raw.layers);
 if(new Set(nodes.map(n=>n.psdId)).size!==nodes.length||nodes.some(n=>!Number.isSafeInteger(n.psdId)||n.psdId<0))throw Error('产品原生对象缺少唯一持久身份');
 const adopted=mapping.approved.boards.filter(b=>b.action==='use'),issues=[],layers=[];
 for(const l of metadata.layers){
  // An ancestor proves ownership. Overlapping glyph boxes cannot establish a product identity.
  const owners=pairs.filter(p=>l.enginePath.slice(0,-1).includes(p.native.id));
  if(owners.length!==1){issues.push({layerId:l.id,reason:'文字没有唯一原生产品画板归属'});continue;}
  const pair=owners[0];if(!adopted.some(b=>b.boardId===pair.source.id)||!l.visible)continue;
  const relative=regions?.[pair.source.id]||[0,0,1,1],b=pair.source.box,region=[b[0]+relative[0]*b[2],b[1]+relative[1]*b[3],relative[2]*b[2],relative[3]*b[3]];
  if(l.box[0]+l.box[2]/2<region[0]||l.box[1]+l.box[3]/2<region[1]||l.box[0]+l.box[2]/2>region[0]+region[2]||l.box[1]+l.box[3]/2>region[1]+region[3])continue;
  const n=nodes.find(n=>n.id===l.id),problems=[...l.issues,...l.previewIssues];
  if(!l.original.trim())problems.push('空文字对象不能作为批准字段来源');
  if(l.engineText.warp)problems.push('变形文字尚未完成产品流程验收');
  layers.push({...l,id:'craft-product:psd:'+n.psdId,nativeRuntimeId:l.id,persistentLayerId:n.psdId,nativePath:[...l.enginePath],boardId:pair.source.id,boardKey:'id:'+pair.source.id,boardNames:[pair.source.name],boardBox:[...b],issues:problems,supported:!problems.length,mixedStyleRuns:l.engineRuns.map(r=>({from:r.start,to:r.end,signature:JSON.stringify(r.style)}))});
 }
 for(const unsupported of metadata.engineUnsupported||[])issues.push({...unsupported,reason:'嵌套智能对象产品文案尚未接通验收'});
 return {...metadata,layers,artboards:pairs.map(p=>({...p.source,boardKey:'id:'+p.source.id,nativePath:[p.native.id],nativeRuntimeId:p.native.id})),productCopyScanIssues:issues,productCopyScanSkipped:[]};
}
function createProductCopyEngine({workflow,readMapping}){
 const scans=new Map(),w=()=>typeof workflow==='function'?workflow():workflow,kindFor=source=>/\.ai$/i.test(source.path)?'vectorcraft':'photocraft';
 const resolveSources=async(doc,metadata)=>{for(const l of metadata.layers.filter(l=>l.visible))for(const r of l.engineRuns)await doc.resolveFont(doc.kind==='vectorcraft'?r.style.font_family+' · '+r.style.font_style:r.style.postscript_name||r.style.font_family);};
 const mappingFor=async(source,id)=>{const mapping=await readMapping(id);if(!mapping.approved||!samePath(mapping.source.path,source.path)||await hashFile(source.path)!==source.fingerprint)throw Error('产品对应确认与原稿不一致或原稿已变化');return mapping;};
 const check=doc=>{if(doc.warnings.length)throw Error('Craft 产品原稿存在格式差异：'+doc.warnings.join('；'));};
 const validate=async({source,plan})=>{
  const scan=scans.get(plan.productCopyScanId);if(!scan||!samePath(scan.source.path,source.path)||scan.source.fingerprint!==source.fingerprint)throw Error('产品文字定位已失效，请重新inspect_product_copy');
  const mapping=await mappingFor(source,scan.mappingId);if(mapping.approved.approvalDigest!==scan.approvalDigest)throw Error('产品对应批准已变化');
  if(JSON.stringify(scan.regions)!==JSON.stringify(plan.productCopyRegions))throw Error('产品扫描范围与批准计划不一致');
  const rebuilt=productCopyPlan(scan.metadata,mapping,{boards:plan.productFieldDecisions,outputFormat:plan.outputFormat,documentName:plan.documentName,regions:plan.productCopyRegions},mappingRecords(mapping));
  if(JSON.stringify(rebuilt)!==JSON.stringify(plan))throw Error('产品计划与批准字段或原生定位不一致');
  const format=path.extname(source.path).slice(1).toUpperCase();if(plan.outputFormat!=='auto'&&plan.outputFormat!==format)throw Error('Craft 产品文案保存必须保留原稿格式');
  return {scan,mapping,format};
 };
 return {
 validate,
 capture(ids){return {schema:1,engine:'artcraft-product',scans:[...scans].filter(([id])=>ids.includes(id))};},
 restore(value){if(value?.schema!==1||!['photocraft-product','artcraft-product'].includes(value.engine))return;for(const [id,scan]of value.scans||[])if(scan?.metadata?.productCopyScanId===id&&scan?.source?.fingerprint&&scan?.baseline&&scan?.mappingId)scans.set(id,structuredClone(scan));while(scans.size>8)scans.delete(scans.keys().next().value);},
 async inspect({source,mapping,regions}){
  mapping=await mappingFor(source,mapping.id);
  if(regions!==undefined&&(!regions||typeof regions!=='object'||Array.isArray(regions)||Object.entries(regions).some(([id,r])=>!mapping.approved.boards.some(b=>String(b.boardId)===id&&b.action==='use')||!Array.isArray(r)||r.length!==4||!r.every(Number.isFinite)||r[0]<0||r[1]<0||r[2]<=0||r[3]<=0||r[0]+r[2]>1||r[1]+r[3]>1)))throw Error('底部文案块范围无效');
  const doc=await w().document(kindFor(source),source.path);
  try{
   const before=await doc.open(source.path);if(!['PSD','PSB','AI'].includes(before.format)||before.bitsPerChannel!==8||before.colorMode!==3)throw Error('Craft 产品文案需要8位RGB PSD/PSB/AI');check(doc);
   const metadata=productMetadata(before,mapping,regions),id=crypto.randomUUID();metadata.productCopyScanId=id;
   await resolveSources(doc,before);
   await doc.verifySource();await mappingFor(source,mapping.id);
   scans.set(id,{source:structuredClone(source),mappingId:mapping.id,approvalDigest:mapping.approved.approvalDigest,regions,metadata,baseline:snapshot(before)});while(scans.size>8)scans.delete(scans.keys().next().value);return metadata;
  }finally{doc.close();}
 },
 async run({source,plan,directory,onProgress=()=>{}}){
  const {scan,mapping,format}=await validate({source,plan});
  const doc=await w().document(kindFor(source),source.path);let verification;
  try{
   const before=await doc.open(source.path);assertSnapshot(scan.baseline,snapshot(before),'产品扫描原稿');check(doc);const fresh=productMetadata(before,mapping,scan.regions);assertSnapshot(fresh.layers,scan.metadata.layers,'产品扫描文字身份');assertSnapshot(fresh.artboards,scan.metadata.artboards,'产品扫描画板身份');await resolveSources(doc,before);
   if(scan.metadata.productCopyScanIssues.length)throw Error('产品扫描含未接通或归属不明对象，请先处理：'+scan.metadata.productCopyScanIssues.map(i=>i.reason).join('；'));
   const sourceImages=await doc.exportBoards(path.join(doc.directory,'source-boards'),{format:'jpg'});require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'jpg');
   onProgress({label:'在当前 Craft 引擎副本中修改批准产品文案，保存重开并核验',indeterminate:true});
   const changes=plan.boards.flatMap(b=>b.changes);
   for(const c of changes){const l=scan.metadata.layers.find(l=>l.id===c.layerId);if(!l?.supported)throw Error('产品文字对象暂不支持：'+(l?.issues||[]).join('；'));await doc.replace(l.nativeRuntimeId,c);if(doc.kind==='photocraft')doc.addWarnings(await doc.session.execute('layer.setProps',{layer:l.nativeRuntimeId,name:l.name}));}
   const expected=await doc.inspect();check(doc);
   for(const c of changes){const l=scan.metadata.layers.find(v=>v.id===c.layerId),current=expected.layers.find(v=>v.id===l.nativeRuntimeId),board=scan.metadata.artboards.find(b=>b.id===l.boardId),relative=plan.productFieldDecisions.find(b=>b.boardId===l.boardId).copyRegion,region=[board.box[0]+relative[0]*board.box[2],board.box[1]+relative[1]*board.box[3],relative[2]*board.box[2],relative[3]*board.box[3]];if(!current||!require('../../board-identity.cjs').contains(region,current.box))throw Error('产品实际字形超出批准文案块范围，请调整计划或使用模板排版');}
   assertEditScope(before,expected,changes.map(c=>scan.metadata.layers.find(v=>v.id===c.layerId).nativeRuntimeId));
   const staged=path.join(doc.directory,'product-edited.'+format.toLowerCase());await doc.save(staged);check(doc);await doc.verifySource();
   verification=await w().document(kindFor(source),staged);const after=await verification.open(staged),identity=doc.kind==='vectorcraft'?(assertSnapshot(snapshot(expected),snapshot(after)),{actualId:id=>id}):require('./roundtrip-identity.cjs').verifyRoundtripIdentity(expected,after);check(verification);
   for(const c of changes){const l=scan.metadata.layers.find(v=>v.id===c.layerId);if(after.layers.find(v=>v.id===identity.actualId(l.nativeRuntimeId))?.original!==c.target)throw Error('产品文字保存重开不一致');}
   const selection=require('./delivery.cjs').deliverySelection({jobs:[]},after);
   await fs.mkdir(directory,{recursive:true});const stem=(plan.documentName||'Product')+(doc.kind==='vectorcraft'?'-VectorCraft-':'-PhotoCraft-')+crypto.randomUUID();
   const delivery=await require('./delivery.cjs').exportDelivery(verification,after,selection,{nativeImage:w().nativeImage,destination:directory,stem});
   delivery.boards=delivery.boards.map(b=>{const pair=scan.metadata.artboards.find(a=>identity.actualId(a.nativeRuntimeId)===b.boardId);if(!pair)throw Error('产品交付画板身份缺失');return {...b,boardId:pair.id,boardKey:'id:'+pair.id,nativeBoardId:b.boardId,sourceBoardId:pair.id,planIndex:plan.boards.findIndex(p=>p.templateId===pair.id),box:[...pair.box],sourceBox:[...pair.box],image:b.path,checks:plan.boards.find(p=>p.templateId===pair.id).changes};});
   for(const b of delivery.boards){const board=scan.metadata.artboards.find(a=>a.id===b.boardId),image=sourceImages.find(i=>i.id===board.nativeRuntimeId);if(!image)throw Error('产品原稿对照画板缺失');b.sourceImage=path.join(directory,stem+'.source-'+b.boardId+'.jpg');await fs.copyFile(image.path,b.sourceImage,require('node:fs').constants.COPYFILE_EXCL);}
   const output=path.join(directory,stem+'.'+format.toLowerCase());await fs.copyFile(staged,output,require('node:fs').constants.COPYFILE_EXCL);
   await require('../../photoshop-delivery.cjs').verifyDelivery({output,delivery},{nativeImage:w().nativeImage,expectedBoards:scan.metadata.artboards.map(b=>({name:b.name,boardId:b.id,boardKey:'id:'+b.id,crop:b.box}))});
   await doc.verifySource();await verification.verifySource();await mappingFor(source,mapping.id);
   const receipt={schema:1,engine:doc.kind,mappingId:mapping.id,approvalDigest:scan.approvalDigest,sourceFingerprint:source.fingerprint,outputFingerprint:await hashFile(output),plan,boards:delivery.boards};
   const record=path.join(directory,stem+'.receipt.json');await fs.writeFile(record,JSON.stringify(receipt,null,2),{flag:'wx'});
   return {output,format,reopened:true,boards:delivery.boards,delivery,metadata:{...scan.metadata,layers:scan.metadata.layers.map(l=>{const actual=after.layers.find(v=>v.id===identity.actualId(l.nativeRuntimeId)),c=changes.find(c=>c.layerId===l.id);return {...l,box:[...actual.box],engineText:actual.engineText,engineRuns:actual.engineRuns,...(c?{original:c.target,customText:c.target,recordId:c.recordIds[0],nativeVerifiedText:true}:{})};})},fingerprint:receipt.outputFingerprint,sourceFingerprint:source.fingerprint,artifactFingerprints:await Promise.all(delivery.boards.flatMap(b=>[b.path,b.sourceImage]).map(async image=>({path:image,hash:await hashFile(image)}))),productCopyRecord:record,engine:doc.kind,visualAcceptance:'pending'};
  }finally{verification?.close();doc.close();}
 }
 };
}
module.exports={productMetadata,createProductCopyEngine,assertEditScope};
