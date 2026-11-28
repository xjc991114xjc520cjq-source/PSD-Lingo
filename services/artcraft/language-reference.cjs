'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const shared=require('../../language-reference.cjs'),{hashFile}=require('../../photoshop-file-io.cjs'),{snapshot,assertSnapshot}=require('./snapshot.cjs');
const {nativeNodes}=require('./artwork.cjs'),{canonical,preserved}=require('./vector-template-edit.cjs');
const rect=b=>[b[0],-b[1],b[0]+b[2],-b[1]-b[3]];
function description(m){
 return {boards:m.artboards.map((b,index)=>({index,name:b.name,rect:rect(b.box)})),frames:m.layers.map((l,index)=>({index,nativeId:l.id,name:l.name,contents:l.original,kind:l.engineNode.kind.kind?.kind,bounds:rect(l.box),boardIds:m.artboards.flatMap((b,i)=>l.box[0]<b.box[0]+b.box[2]&&l.box[0]+l.box[2]>b.box[0]&&l.box[1]<b.box[1]+b.box[3]&&l.box[1]+l.box[3]>b.box[1]?[i]:[]),visible:l.visible,runs:l.engineRuns.map(r=>({start:r.start,font:r.style.font_family+' · '+r.style.font_style,size:r.style.size,tracking:r.style.tracking,leading:r.style.leading,color:l.color}))})),native:m};
}
class CraftLanguageReference extends shared.LanguageReferenceWorkflow{
 constructor(directory,{workflow,...deps}={}){super(directory,deps);this.workflow=workflow;}
 w(){return typeof this.workflow==='function'?this.workflow():this.workflow;}
 check(doc){if(doc.warnings.length)throw Error('Vector参考成稿存在格式差异：'+doc.warnings.join('；'));}
 async open(file){const doc=await this.w().document('vectorcraft',file);try{const m=await doc.open(file);this.check(doc);if(m.format!=='AI'||m.bitsPerChannel!==8||m.colorMode!==3)throw Error('Vector参考成稿需要8位RGB AI');return {doc,m};}catch(e){doc.close();throw e;}}
 async inspect(input,role){this.onProgress({phase:'VectorCraft读取'+role+'的完整原生目录'});const {doc,m}=await this.open(input);try{await doc.verifySource();return {...description(m),path:input,fingerprint:doc.sourceHash};}finally{doc.close();}}
 allowed(m,frames){for(const f of frames){const l=m.layers.find(l=>l.id===f.nativeId);if(!l)throw Error('参考文字身份丢失');require('./typography-source.cjs').assertSource(m,{layerId:l.id,original:l.original,font:l.font});const n=l.engineNode?.kind;if(!n||!['point','area'].includes(n.kind?.kind)||n.vertical||n.dynamicText||n.wrap?.length||n.ruby?.length||(m.nativeVectorThreads||[]).some(t=>t.includes(l.id)))throw Error('参考文字包含路径、线程或其他未接通原生限制');}}
 async fonts(doc,layers){for(const font of new Set(layers.flatMap(l=>l.engineRuns.map(r=>r.style.font_family+' · '+r.style.font_style))))await doc.resolveFont(font);}
 async plan(id){
  if(this.plans.has(id))return this.plans.get(id);if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))throw Error('分析计划身份无效');
  const p=JSON.parse(await fs.readFile(path.join(this.directory,id+'.json'),'utf8'));if(p.id!==id||!p.source?.native||!p.reference?.native||![p.source,p.reference].every(d=>/\.ai$/i.test(d.path)&&/^[a-f0-9]{64}$/.test(d.fingerprint)))throw Error('已保存的参考成稿计划无效');return p;
 }
 compareDescription(saved,m){const fresh=description(m);assertSnapshot({boards:saved.boards,frames:saved.frames},{boards:fresh.boards,frames:fresh.frames},'参考成稿保存的对象目录');assertSnapshot(snapshot(saved.native),snapshot(m),'参考成稿完整原生目录');}
 async restorePlan(id,source){
  const plan=await this.plan(id);if(typeof source!=='string'||path.resolve(source)!==path.resolve(plan.source.path))throw Error('参考成稿恢复原稿不匹配');
  for(const saved of [plan.source,plan.reference]){
   if(await hashFile(saved.path)!==saved.fingerprint)throw Error('原稿或参考已变化，请重新分析');
   const {doc,m}=await this.open(saved.path);try{this.compareDescription(saved,m);await doc.verifySource();}finally{doc.close();}
  }
  for(const saved of [plan.source,plan.reference])if(await hashFile(saved.path)!==saved.fingerprint)throw Error('参考成稿恢复期间输入变化');
  this.plans.set(id,plan);return plan;
 }
 async alter(doc,id,edit){
  if(edit.text!==undefined){const l=(await doc.inspect()).layers.find(l=>l.id===id);await doc.replace(id,{original:l.original,target:edit.text,spans:require('./source-spans.cjs').spansFor(l.original,edit.text),preserveTransform:true});}
  if(['size','leading','tracking','color'].some(k=>edit[k]!==undefined)){
   const current=await doc.text(id),style=Object.fromEntries(['size','leading','tracking'].filter(k=>edit[k]!==undefined).map(k=>[k,edit[k]]));
   if(edit.color)style.fill={type:'solid',color:{model:'rgb',r:parseInt(edit.color.slice(1,3),16)/255,g:parseInt(edit.color.slice(3,5),16)/255,b:parseInt(edit.color.slice(5,7),16)/255}};
   const runs=current.runs.map(r=>({...r,style:{...r.style,...style}}));await doc.session.execute('text.editRange',{id,start:0,end:Buffer.byteLength(current.text),runs});
  }
  if(edit.position){const l=(await doc.inspect()).layers.find(l=>l.id===id);await doc.session.execute('object.move',{ids:[id],dx:edit.position[0]-l.box[0],dy:-edit.position[1]-l.box[1]});}
 }
 async finish(doc,before,{output,changes,removed=new Set(),inserted=new Set(),planId,sourcePng}){
  const expected=await doc.inspect();this.check(doc);preserved(before,expected,removed,inserted);assertSnapshot(before.artboards,expected.artboards,'参考成稿原画板');
  const pixels=await doc.exportBoards(doc.directory+'/expected',{format:'png'}),staged=doc.directory+'/result.ai';await doc.save(staged);this.check(doc);const reopened=await this.open(staged);
  try{assertSnapshot(snapshot(expected),snapshot(reopened.m),'参考成稿保存重开');const actual=await reopened.doc.exportBoards(reopened.doc.directory+'/actual',{format:'png'});for(let i=0;i<pixels.length;i++)if(!this.w().nativeImage.createFromPath(pixels[i].path).toBitmap().equals(this.w().nativeImage.createFromPath(actual[i].path).toBitmap()))throw Error('参考成稿保存重开像素变化');if(sourcePng)for(let i=0;i<actual.length;i++)if(!changes.some(c=>c.sourceIndex===i)&&!this.w().nativeImage.createFromPath(sourcePng[i].path).toBitmap().equals(this.w().nativeImage.createFromPath(actual[i].path).toBitmap()))throw Error('未选择的参考成稿画板像素变化');require('./raster-warnings.cjs').assertRasterWarnings([...doc.exportWarnings,...reopened.doc.exportWarnings],'png');await doc.verifySource();await fs.copyFile(staged,output,require('node:fs').constants.COPYFILE_EXCL);const data={planId,engine:'vectorcraft',output,outputFingerprint:await hashFile(output),changes,nontextImagesUnchanged:true,nontextPathsUnchanged:true,before:description(before),after:description(reopened.m),nativeReopenVerified:true,reopenPixelsIdentical:true};await fs.writeFile(path.join(path.dirname(output),'多语言执行记录.json'),JSON.stringify(data,null,2));return data;}finally{reopened.doc.close();}
 }
 async run(id,mappings,outputDirectory,{overrides=[],adjustments=[]}={}){
  const plan=await this.plan(id);mappings=shared.validateMappings(plan,mappings);shared.validateOverrides(plan,mappings,overrides);shared.validateAdjustments(plan,mappings,adjustments);
  for(const d of [plan.source,plan.reference])if(await hashFile(d.path)!==d.fingerprint)throw Error('原稿或参考已变化，请重新分析');
  await fs.mkdir(outputDirectory,{recursive:true});const output=path.join(outputDirectory,path.basename(plan.source.path,'.ai')+'-本地化.ai');await fs.access(output).then(()=>{throw Error('结果已存在，不覆盖');},e=>{if(e.code!=='ENOENT')throw e;});
  const {doc,m:before}=await this.open(plan.source.path);let donor;
  try{this.compareDescription(plan.source,before);const sourcePng=await doc.exportBoards(doc.directory+'/source-png',{format:'png'});const removed=new Set(),inserted=new Set(),changes=[];
   for(const map of mappings){
    const custom=overrides.find(o=>o.sourceIndex===map.sourceIndex),sourceFrames=plan.source.frames.filter(f=>f.visible&&f.boardIds.length===1&&f.boardIds[0]===map.sourceIndex),donorInfo=custom?plan.source:plan.reference,frames=custom?sourceFrames:plan.reference.frames.filter(f=>f.visible&&f.boardIds.length===1&&f.boardIds[0]===map.referenceIndex);
    this.allowed(before,sourceFrames);this.allowed(donorInfo.native,frames);await this.fonts(doc,before.layers.filter(l=>sourceFrames.some(f=>f.nativeId===l.id)));
    this.onProgress({phase:'复制批准参考文字与原生样式',board:map.sourceName,current:changes.length+1,total:mappings.length});
    const portable=doc.directory+'/donor-'+crypto.randomUUID()+'.ai';await fs.copyFile(donorInfo.path,portable);donor=await doc.session.execute('document.open',{path:portable});const imported=await doc.inspect();this.compareDescription(donorInfo,imported);await this.fonts(doc,imported.layers.filter(l=>frames.some(f=>f.nativeId===l.id)));const uid=imported.raw.uid;await doc.session.execute('document.activate',{index:doc.nativeDocumentIndex});
    const made=[];for(const f of frames){
     const copied=await doc.session.execute('edit.dropSelection',{sourceDocument:uid,ids:[f.nativeId],grab:[0,0],at:[0,0]});if(copied.ids?.length!==1)throw Error('参考文字复制数量不一致');const targetId=copied.ids[0],now=await doc.inspect(),node=nativeNodes(now.nativeVectorRoots).get(targetId);assertSnapshot(canonical(nativeNodes(imported.nativeVectorRoots).get(f.nativeId)),canonical(node),'参考文字完整原生复制');inserted.add(targetId);
     if(!custom){const sb=before.artboards[map.sourceIndex].box,rb=donorInfo.native.artboards[map.referenceIndex].box;await doc.session.execute('object.move',{ids:[targetId],dx:sb[0]-rb[0],dy:sb[1]-rb[1]});}
     const edit=custom?custom.frames.find(c=>c.sourceFrameIndex===f.index):adjustments.find(c=>c.sourceIndex===map.sourceIndex&&c.referenceFrameIndex===f.index);if(edit)await this.alter(doc,targetId,edit);const l=(await doc.inspect()).layers.find(l=>l.id===targetId);if(!l||l.original!==(custom?edit.text:f.contents))throw Error('参考成稿目标文字不一致');made.push(l);
    }
    await doc.session.execute('file.close',{index:donor.index});donor=null;await doc.session.execute('document.activate',{index:doc.nativeDocumentIndex});if(sourceFrames.length){await doc.session.execute('layer.delete',{ids:sourceFrames.map(f=>f.nativeId)});sourceFrames.forEach(f=>removed.add(f.nativeId));}
    changes.push({board:map.sourceName,sourceIndex:map.sourceIndex,referenceIndex:map.referenceIndex,removed:sourceFrames.length,created:made.length,texts:made,mode:custom?'preserve-source-marketing-meaning':'approved-reference-text-layout'});
   }
   const data=await this.finish(doc,before,{output,changes,removed,inserted,planId:id,sourcePng});for(const d of [plan.source,plan.reference])if(await hashFile(d.path)!==d.fingerprint)throw Error('参考成稿执行期间输入变化');return data;
  }finally{if(donor)await doc.session.execute('file.close',{index:donor.index}).catch(()=>{});doc.close();}
 }
 async verifyAndExport(data,{auditNative=''}={}){
  if(auditNative)throw Error('Vector关系路径审验尚未接通');if(data.engine!=='vectorcraft'||await hashFile(data.output)!==data.outputFingerprint)throw Error('多语言成果身份或指纹已变化');const {doc,m}=await this.open(data.output);
  try{assertSnapshot(snapshot(data.after.native),snapshot(m),'参考成稿交付前重开');const folder=path.join(path.dirname(data.output),'JPG');await fs.mkdir(folder,{recursive:true});const images=await doc.exportBoards(doc.directory+'/jpg',{format:'jpg'}),files=[];require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'jpg');for(const c of data.changes){const b=m.artboards[c.sourceIndex],file=path.join(folder,String(c.sourceIndex+1).padStart(2,'0')+'-'+b.name.replace(/[\\/:*?"<>|]/g,'_')+'.jpg');await fs.copyFile(images[c.sourceIndex].path,file,require('node:fs').constants.COPYFILE_EXCL);files.push({board:b.name,index:c.sourceIndex,path:file});}await doc.verifySource();const result={reopened:description(m),files,reopenVerified:true,savedFileUnchanged:true};await fs.writeFile(path.join(path.dirname(data.output),'保存重开及JPG验收.json'),JSON.stringify(result,null,2));return result;}finally{doc.close();}
 }
 async revise(data,edits,output){
  if(await hashFile(data.output)!==data.outputFingerprint)throw Error('多语言成果已变化');if(!Array.isArray(edits)||!edits.length)throw Error('缺少修订文字');const seen=new Set();for(const e of edits){const f=data.after.frames.find(f=>f.index===e.frameIndex);if(!f||f.contents!==e.original||seen.has(e.frameIndex)||(e.color!==undefined&&!/^#[0-9a-f]{6}$/i.test(e.color))||(e.size!==undefined&&(!Number.isFinite(e.size)||e.size<1||e.size>1296||f.runs.length!==1))||(e.position!==undefined&&(!Array.isArray(e.position)||e.position.length!==2||!e.position.every(Number.isFinite))))throw Error('审查调整来源或参数无效');seen.add(e.frameIndex);}
  const {doc,m}=await this.open(data.output);try{assertSnapshot(snapshot(data.after.native),snapshot(m),'参考修订来源');const ids=new Set();for(const e of edits){const f=data.after.frames.find(f=>f.index===e.frameIndex);await this.alter(doc,f.nativeId,e);ids.add(f.nativeId);}return await this.finish(doc,m,{output,changes:data.changes,removed:ids,inserted:ids,planId:data.planId});}finally{doc.close();}
 }
}
module.exports={CraftLanguageReference,description};
