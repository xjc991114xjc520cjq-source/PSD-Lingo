'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs'),{snapshot,assertSnapshot}=require('./snapshot.cjs');
const {boardFields}=require('../../board-identity.cjs');
const {spansFor}=require('./source-spans.cjs');
class ArtcraftBulk{
 constructor({workflow}){this.workflow=workflow;this.scans=new Map();this.active=null;}
 w(){return typeof this.workflow==='function'?this.workflow():this.workflow;}
 check(active){if(active.cancelled)throw Error('已取消批量任务，原稿未修改');}
 async cancel(){if(this.active){this.active.cancelled=true;this.active.doc?.close();}}
 async action(input,fn){
  if(this.active)throw Error('批量解析或预览正在进行，请等待或取消');
  const active={cancelled:false,documents:[]};this.active=active;
  try{const kind=require('./workflow.cjs').selectedEngine(input,'artcraft'),doc=await this.w().document(kind,input);active.doc=doc;active.documents.push(doc);this.check(active);const metadata=await doc.open(input);this.check(active);if(metadata.bitsPerChannel!==8||metadata.colorMode!==3)throw Error('Craft批量修改只接受8位RGB原稿');this.warnings(doc);for(const l of metadata.layers.filter(l=>l.visible))for(const r of l.engineRuns)await doc.resolveFont(doc.kind==='vectorcraft'?r.style.font_family+' · '+r.style.font_style:r.style.postscript_name||r.style.font_family);return await fn(doc,metadata,active);}
  catch(error){if(active.cancelled)throw Error('已取消批量任务，原稿未修改');throw error;}
  finally{for(const doc of active.documents)doc.close();if(this.active===active)this.active=null;}
 }
 warnings(doc){if(doc.warnings.length)throw Error('批量原生格式差异：'+doc.warnings.join('；'));}
 async visual(doc,metadata){
  if(metadata.artboards.length>1||metadata.artboards.some(b=>b.box[0]||b.box[1]))return require('./overview.cjs').exportOverview(doc,metadata,this.w().nativeImage);
  const file=path.join(doc.directory,'bulk-preview.png');await doc.exportImage(file);require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'png');return {width:metadata.width,height:metadata.height,image:'data:image/png;base64,'+(await fs.readFile(file)).toString('base64')};
 }
 async scan(input,fingerprint){
  return this.action(input,async(doc,metadata,active)=>{
   if(doc.sourceHash!==fingerprint)throw Error('原稿已变化，请重新导入');
   const issues=metadata.engineUnsupported.map(o=>({path:o.name,reason:o.reason}));
   const items=metadata.layers.map(l=>{const boards=metadata.artboards.filter(b=>b.id!=null?(doc.kind==='vectorcraft'?b.id===l.boardId:l.enginePath.includes(b.id)):b.boardKey==='canvas'),board=boards.length===1?boards[0]:null,flags=[...l.issues,...(l.previewIssues||[])];if(!board)flags.push('无法证明唯一所属画板');if(doc.kind==='vectorcraft'&&l.issues.includes(require('../../mixed-text.cjs').mixedIssue)){try{require('./mixed-text.cjs').validate([{layerId:l.id,original:l.original,target:l.original,spans:[{text:l.original,sourceStart:0}],anchor:'left',scale:1,reason:'Preserve native source character styles during bulk replacement'}],metadata);flags.splice(flags.indexOf(require('../../mixed-text.cjs').mixedIssue),1);}catch(e){flags.push(e.message);}}return {key:doc.kind+':'+l.enginePath.join('/'),layerId:l.id,name:l.name,original:l.original,font:l.font,box:l.box,board:board?{id:board.id??'canvas',name:board.name,box:board.box,...boardFields(board)}:{id:'unknown',name:'归属不明',box:[0,0,metadata.width,metadata.height]},depth:0,source:l.group?l.group+' / '+l.name:l.name,issues:flags};});
   const visual=await this.visual(doc,metadata);await doc.verifySource();this.check(active);const scanId=crypto.randomUUID(),result={width:visual.width,height:visual.height,preview:visual.image,items,boards:Object.fromEntries(metadata.artboards.map(b=>[b.id??'canvas',b])),issues,dependencies:[],objectCount:metadata.engineUnsupported.length,engine:doc.kind,scanId};this.scans.set(scanId,{input,fingerprint,items,metadata,baseline:snapshot(metadata),dependencies:[]});while(this.scans.size>24)this.scans.delete(this.scans.keys().next().value);return result;
  });
 }
 async validate(scanId,changes){
  const scan=this.scans.get(scanId);if(!scan)throw Error('请重新扫描原稿以恢复Craft批量文字定位');if(await hashFile(scan.input)!==scan.fingerprint)throw Error('源文件已变化，请重新导入');
  if(!Array.isArray(changes)||changes.length>5000)throw Error('替换清单无效');const seen=new Set(),jobs=changes.map(e=>{const l=scan.items.find(x=>x.key===e.key);if(!l||l.issues.length||l.original!==e.original||typeof e.target!=='string'||e.target.length>100000||e.target.includes('\0')||seen.has(e.key))throw Error('替换目标或原文字校验失败');seen.add(e.key);return {...l,target:e.target};});return {scan,jobs};
 }
 async execute(scanId,edits,output){
  const {scan,jobs}=await this.validate(scanId,edits);
  if(output){if(!jobs.length)throw Error('没有待导出修改');if(/\.ai$/i.test(scan.input)?!/^\.ai$/i.test(path.extname(output)):!/^\.(psd|psb)$/i.test(path.extname(output)))throw Error('输出格式与制作引擎不匹配');try{await fs.access(output);throw Error('输出文件已存在，未覆盖');}catch(e){if(e.code!=='ENOENT')throw e;}}
  return this.action(scan.input,async(doc,before,active)=>{
   assertSnapshot(scan.baseline,snapshot(before),'批量扫描原稿');if(output&&before.engineUnsupported.length)throw Error('嵌套智能对象批量制作保留尚未完成验收');
   for(const job of jobs){this.check(active);const original=before.layers.find(l=>l.id===job.layerId);await doc.replace(job.layerId,{original:job.original,target:job.target,spans:job.original?spansFor(job.original,job.target.replace(/\r\n?/g,'\n')):undefined,preserveTransform:true});const written=(await doc.inspect()).layers.find(l=>l.id===job.layerId);assertSnapshot(original.transform,written?.transform,'批量修改保留原文字变换');if(doc.kind==='photocraft')await doc.session.execute('layer.setProps',{layer:job.layerId,name:job.name});}
   const expected=await doc.inspect();require('./product-copy.cjs').assertEditScope(before,expected,jobs.map(j=>j.layerId));this.warnings(doc);const visual=await this.visual(doc,expected);await this.validate(scanId,edits);this.check(active);
   if(!output)return {width:visual.width,height:visual.height,preview:visual.image,applied:jobs.length};
   const staged=path.join(doc.directory,'bulk'+path.extname(output));await doc.save(staged);this.warnings(doc);let reopened;
   try{
    reopened=await this.w().document(doc.kind,staged);active.doc=reopened;active.documents.push(reopened);this.check(active);const actual=await reopened.open(staged);this.warnings(reopened);const identity=doc.kind==='photocraft'?require('./roundtrip-identity.cjs').verifyRoundtripIdentity(expected,actual):(assertSnapshot(snapshot(expected),snapshot(actual)),{actualId:id=>id});for(const job of jobs)if(!actual.layers.some(l=>l.id===identity.actualId(job.layerId)&&l.original===job.target.replace(/\r\n?/g,'\n')))throw Error('保存重开批量文案不一致');
    const reopenedVisual=await this.visual(reopened,actual),a=this.w().nativeImage.createFromDataURL(visual.image),b=this.w().nativeImage.createFromDataURL(reopenedVisual.image);if(!a.toBitmap().equals(b.toBitmap()))throw Error('保存重开后批量预览像素变化');
    const selection=actual.artboards.map((b,index)=>({name:b.name,...boardFields(b),crop:b.box,index})),stem=path.basename(output,path.extname(output))+'-'+crypto.randomUUID(),delivery=await require('./delivery.cjs').exportDelivery(reopened,actual,selection,{nativeImage:this.w().nativeImage,destination:path.dirname(output),stem});await this.validate(scanId,edits);await doc.verifySource();await reopened.verifySource();this.check(active);await fs.copyFile(staged,output,require('node:fs').constants.COPYFILE_EXCL);await require('../../photoshop-delivery.cjs').verifyDelivery({output,delivery},{nativeImage:this.w().nativeImage,expectedBoards:selection});return {width:visual.width,height:visual.height,preview:visual.image,applied:jobs.length,output,engine:doc.kind,reopened:true,delivery,visualAcceptance:'pending'};
   }finally{reopened?.close();}
  });
 }
 preview(scanId,edits){return this.execute(scanId,edits);}
 export(scanId,edits,output){return this.execute(scanId,edits,output);}
}
function bulkRouter({adobe,craft,sourceBackend}){
 const owners=new Map();let active;
 const provider=id=>{const p=owners.get(id);if(!p)throw Error('请重新解析原稿以恢复批量文字定位');return p;};
 return {async scan(input,fingerprint){const p=sourceBackend(input)==='artcraft'?craft():adobe();active=p;try{const r=await p.scan(input,fingerprint);owners.set(r.scanId,p);return r;}finally{if(active===p)active=null;}},validate:(id,edits)=>provider(id).validate(id,edits),async preview(id,edits){const p=provider(id);active=p;try{return await p.preview(id,edits);}finally{if(active===p)active=null;}},async export(id,edits,output){const p=provider(id);active=p;try{return await p.export(id,edits,output);}finally{if(active===p)active=null;}},cancel:()=>active?.cancel()};
}
module.exports={ArtcraftBulk,bulkRouter};
