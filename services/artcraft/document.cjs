'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {EngineSession}=require('./session.cjs');
const {hashFile}=require('../../photoshop-file-io.cjs');
const normalizeText=s=>String(s).replace(/\r\n?/g,'\n');
function flatten(nodes,result=[],ancestors=[]){for(const node of nodes||[]){result.push({...node,ancestors});flatten(node.children,result,[...ancestors,node]);}return result;}
function characterOffset(text,utf16){if(!Number.isInteger(utf16)||utf16<0||utf16>text.length||utf16>0&&/[\uD800-\uDBFF]/.test(text[utf16-1])&&/[\uDC00-\uDFFF]/.test(text[utf16]))throw Error('文字索引不在完整字符边界');return [...text.slice(0,utf16)].length;}
function byteOffset(text,utf16){characterOffset(text,utf16);return Buffer.byteLength(text.slice(0,utf16),'utf8');}
class ArtcraftDocument {
 constructor({kind,directory,executable,readRoots=[],memoryLaunch}){
  this.kind=kind;this.directory=directory;this.session=new EngineSession({kind,executable,readRoots:[directory,...readRoots],writeRoot:directory,memoryLaunch});this.warnings=[];this.exportWarnings=[];
 }
 async open(file){
  this.source=file;this.sourceHash=await hashFile(file);
  const r=this.kind==='photocraft'?await this.session.request('doc.open',{path:file}):await this.session.execute('document.open',{path:file});
  if(this.kind==='vectorcraft')this.nativeDocumentIndex=r.index;
  this.addWarnings(r);return this.inspect();
 }
 addWarnings(r){for(const w of [...(r?.warnings||[]),...(r?.importWarnings||[]),...(r?.warning?[r.warning]:[])])this.warnings.push(typeof w==='string'?w:JSON.stringify(w));}
 async inspect(){
  const revision=this.session.revision,warnings=JSON.stringify(this.warnings);
  const reusable=()=>Number.isInteger(revision)&&!this.session.closed&&this.session.revision===revision&&this.session.pending?.size===0&&JSON.stringify(this.warnings)===warnings;
  if(reusable()&&this.inspectCache?.revision===revision&&this.inspectCache.warnings===warnings){this.inspectReuse=(this.inspectReuse||0)+1;return structuredClone(this.inspectCache.value);}
  const raw=await this.session.inspect(),nodes=flatten(raw.layers),layers=[];
  for(const n of nodes.filter(n=>n.kind==='Type')){
   const text=await this.text(n.id),original=normalizeText(text.text),hidden=n.visible===false||n.ancestors.some(a=>a.visible===false),locked=n.locked===true||n.ancestors.some(a=>a.locked===true);
   const b=n.bounds,box=Array.isArray(b)?b:[b?.x||0,b?.y||0,b?.width||1,b?.height||1];
   const runs=this.kind==='photocraft'?text.runs:require('./text-runs.cjs').vectorRuns(text.runs);
   const first=runs?.[0]?.style||{},font=first.postscript_name||first.font_family||'';
   const node=this.kind==='vectorcraft'?await this.session.execute('document.node',{id:n.id}):undefined;
   const geometry=require('./text-metadata.cjs').textMetadata(this.kind,text,node);
   const mixed=this.kind==='vectorcraft'?require('./mixed-text.cjs').describe(text.runs):{};
   layers.push({id:n.id,name:n.name,group:n.ancestors.map(a=>a.name).join(' / '),original,box,font,family:first.font_family,fontStyle:first.font_style||'Regular',tracking:first.tracking||0,...geometry,...mixed,recordId:null,suggestedId:null,hidden,locked,visible:!hidden,supported:!hidden&&!locked&&!mixed.issues,issues:[...(mixed.issues||[]),...(hidden?['隐藏文字层']:[]),...(locked?['文字层或分组已锁定']:[])],engine:this.kind,engineRuns:runs,engineText:text,engineNode:node,enginePath:n.ancestors.map(a=>a.id).concat(n.id)});
  }
  const boards=this.kind==='vectorcraft'?(raw.artboards||[]).map((b,i)=>({id:i+1,name:b.name,box:[b.x,b.y,b.width,b.height]})):nodes.filter(n=>n.artboard?.rect).map(n=>({id:n.id,name:n.name,box:n.artboard.rect}));
  const width=raw.width||Math.max(...boards.map(b=>b.box[0]+b.box[2]),1),height=raw.height||Math.max(...boards.map(b=>b.box[1]+b.box[3]),1);
  const actualBoards=boards.length?boards:[{boardKey:'canvas',name:'整个画布',box:[0,0,width,height]}];
  for(const l of layers){const bs=actualBoards.filter(b=>l.box[0]<b.box[0]+b.box[2]&&l.box[0]+l.box[2]>b.box[0]&&l.box[1]<b.box[1]+b.box[3]&&l.box[1]+l.box[3]>b.box[1]);l.boardNames=bs.map(b=>b.name);if(bs.length===1){Object.assign(l,require('../../board-identity.cjs').boardFields(bs[0]));l.boardBox=bs[0].box;}}
  const nativeVectorRoots=this.kind==='vectorcraft'?await Promise.all((raw.layers||[]).map(n=>this.session.execute('document.node',{id:n.id}))):undefined;
  const nativeVectorThreads=this.kind==='vectorcraft'?await this.session.execute('text.thread.info',{}):undefined;
  const nativePhotoShapes=this.kind==='photocraft'?await Promise.all(nodes.filter(n=>n.kind==='Shape').map(n=>this.session.execute('shape.info',{layer:n.id}))):undefined;
  if(this.kind==='photocraft'){const flatById=new Map(nodes.map(n=>[n.id,n]));function order(list){list.forEach((n,i)=>{const flat=flatById.get(n.id);flat.stackIndex=i;order(n.children||[]);});}order(raw.layers);for(const l of layers){const n=flatById.get(l.id);Object.assign(l,{parentId:n.ancestors.at(-1)?.id??null,stackIndex:n.stackIndex});}}
  if(nativeVectorRoots){const order=require('./containers.cjs').stacking(nativeVectorRoots);for(const l of layers)Object.assign(l,order.get(l.id));}
  const artworkObjects=nativeVectorRoots?require('./artwork.cjs').catalogue(nodes,actualBoards,nativeVectorRoots):[];
  const containers=nativeVectorRoots?require('./containers.cjs').catalogue(nodes,actualBoards,nativeVectorRoots):require('./photo-containers.cjs').catalogue(nodes,actualBoards,nativePhotoShapes);
  const mode=raw.mode||raw.colorMode,colorMode={Rgb:3,Cmyk:4,Gray:1,Grayscale:1,Lab:9}[mode];
  const value={width,height,bitsPerChannel:this.kind==='photocraft'?raw.depth:8,colorMode,resolution:raw.resolution||72,layers,containers,artboards:actualBoards,artworkObjects,nativeVectorRoots,nativeVectorThreads,nativePhotoShapes,format:this.kind==='vectorcraft'?'AI':path.extname(this.source||'.psd').slice(1).toUpperCase(),backend:'artcraft',engine:this.kind,engineWarnings:[...this.warnings],engineUnsupported:nodes.filter(n=>/smart/i.test(n.kind)).map(n=>({id:n.id,name:n.name,reason:'嵌套对象处理尚待接通验收'})),raw};
  if(reusable())this.inspectCache={revision,warnings,value:structuredClone(value)};
  return value;
 }
 async text(id){
  const result=await this.session.execute(this.kind==='photocraft'?'type.info':'text.getRange',this.kind==='photocraft'?{layer:id}:{id});
  if(this.kind==='vectorcraft'&&result.text===''&&result.runs?.length===0){
   const node=await this.session.execute('document.node',{id}),runs=node.kind?.runs;
   if(!Array.isArray(runs)||runs.length!==1||runs[0].text!==''||!runs[0].style)throw Error('空文字缺少原生插入样式');
   return {...result,runs:structuredClone(runs)};
  }
  return result;
 }
 async replace(id,{original,target,spans,scale=1,anchor='left',preserveTransform=false}){
  const sourceText=await this.text(id),current=normalizeText(sourceText.text);
  if(current!==normalizeText(original))throw Error('原文已变化，不能继续写入');
  if(typeof target!=='string')throw Error('缺少目标文案');
  const rendered=normalizeText(target);
  const sourceRuns=sourceText.runs;
  let mapped=require('./text-runs.cjs').mapRuns(this.kind,current,rendered,sourceRuns,spans);
  if(spans&&(!['left','center','right'].includes(anchor)||this.kind==='photocraft'&&scale!==1))throw Error('混合文字原生类型或对齐无效');
  if(typeof preserveTransform!=='boolean')throw Error('原生变换保留参数无效');
  const beforeInk=spans&&!preserveTransform?await this.inkBounds(id):undefined;
  if(spans&&this.kind==='vectorcraft')mapped=mapped.map(r=>({...r,style:require('./mixed-text.cjs').scaledStyle(r.style,scale)}));
  if(this.kind==='photocraft'){
   this.addWarnings(await this.session.execute('type.edit',{layer:id,text:rendered}));
   for(const run of mapped)this.addWarnings(await this.session.execute('type.setStyle',{layer:id,range:[run.start,run.end],...require('./text-runs.cjs').photoStyle(run.style)}));
  }else{
   this.addWarnings(await this.session.execute('text.editRange',{id,start:0,end:Buffer.byteLength(current),runs:mapped.map(r=>({text:r.text,style:r.style}))}));
  }
  if(beforeInk){const after=await this.inkBounds(id),factor={left:0,center:.5,right:1}[anchor],dx=beforeInk[0]+beforeInk[2]*factor-after[0]-after[2]*factor;this.addWarnings(await this.session.execute(this.kind==='photocraft'?'type.edit':'object.move',this.kind==='photocraft'?{layer:id,move:[dx,0]}:{ids:[id],dx,dy:0}));const final=await this.inkBounds(id);if(Math.abs(final[0]+final[2]*factor-beforeInk[0]-beforeInk[2]*factor)>(this.kind==='photocraft'?1.01:.01))throw Error('混合文字实际字形对齐锚点核验失败');}
  const written=await this.text(id);if(normalizeText(written.text)!==rendered)throw Error('引擎写入后文字核对失败');
  const actualRuns=this.kind==='photocraft'?written.runs:require('./text-runs.cjs').vectorRuns(written.runs);
  const characterCount=[...rendered].length;
  for(let index=0;index<characterCount;index++){
   const expected=mapped.find(r=>index>=r.start&&index<r.end)?.style,actual=actualRuns.find(r=>index>=r.start&&index<r.end)?.style;
   if(!expected||!actual)throw Error('引擎写入后字符样式覆盖不完整');
   require('./snapshot.cjs').assertSnapshot(expected,actual,'字符样式.'+index);
  }
 }
 async save(output){
  if(this.source&&path.resolve(output).toLowerCase()===path.resolve(this.source).toLowerCase())throw Error('禁止覆盖源文件');
  await fs.access(output).then(()=>{throw Error('输出文件已存在');},e=>{if(e.code!=='ENOENT')throw e;});
  const r=this.kind==='photocraft'?await this.session.request('doc.save',{path:output}):await this.session.execute('document.save',{path:output});this.addWarnings(r);return r;
 }
 async applyPreview(id,p){
  if(p.weight!=='original')throw Error('ArtCraft 指定字体字重尚未完成实际字体映射验收');
  const text=await this.text(id),runs=this.kind==='photocraft'?text.runs:require('./text-runs.cjs').vectorRuns(text.runs);
  if(new Set(runs.map(r=>JSON.stringify(r.style))).size>1)throw Error('混合样式必须使用分段样式流程，不能被普通预览排版覆盖');
  if(p.stretchX!==100||p.stretchY!==100)throw Error('ArtCraft 文字拉伸尚未接通验收');
  const node=this.kind==='vectorcraft'?await this.session.execute('document.node',{id}):undefined;
  const geometry=require('./text-metadata.cjs').textMetadata(this.kind,text,node);
  if(geometry.previewIssues.length)throw Error(geometry.previewIssues.join('；'));
  const style=runs[0]?.style||{},unit=text.pxPerPt||1;
  const face=p.font===style.postscript_name||p.font===style.font_family?null:await this.resolveFont(p.font);
  const font=face?this.fontParams(face):{};
  this.addWarnings(await this.session.execute(this.kind==='photocraft'?'type.setStyle':'text.setStyle',this.kind==='photocraft'?{layer:id,...font,size:p.size/(unit*geometry.scaleY*(style.vertical_scale??1)),tracking:p.tracking,leading:p.leading/(unit*geometry.scaleY)}:{id,...font,size:p.size,tracking:p.tracking,leading:p.leading}));
  if(face)await this.verifyFont(id,face);
  const current=(await this.inspect()).layers.find(l=>l.id===id);if(!current)throw Error('排版后文字对象丢失');
  this.addWarnings(await this.session.execute(this.kind==='photocraft'?'type.edit':'object.move',this.kind==='photocraft'?{layer:id,move:[p.box[0]-current.box[0],p.box[1]-current.box[1]]}:{ids:[id],dx:p.box[0]-current.box[0],dy:p.box[1]-current.box[1]}));
 }
 async createText(job,{measureLayout=false}={}){
  const metadata=await this.inspect(),board=require('./creation.cjs').creationBoard(job,metadata);
  const frame=job.position?[job.position.x,job.position.y,job.box[2],job.box[3]]:job.box;
  if(measureLayout&&!require('../../board-identity.cjs').contains(board.box,frame))throw Error('Craft 新增文字的排版区域超出目标画板');
  // Measurement happens in a disposable document before approving the native preview.
  // Raster glyphs occupy integer pixels; keep the initial anchor on that grid too.
  const p=structuredClone(job.previewLayout);
  if(measureLayout&&this.kind==='photocraft')p.box=[Math.round(frame[0]),Math.round(frame[1]),...p.box.slice(2)];
  // Resolve the exact installed face before mutating the document; family fallback is forbidden.
  const face=await this.resolveFont(p.font),text=normalizeText(p.text);
  const created=await this.session.execute(this.kind==='photocraft'?'type.create':'text.create',{
   text,x:p.box[0],y:p.box[1],...this.fontParams(face),
   size:this.kind==='photocraft'?p.size/(metadata.resolution/72):p.size,color:job.nativeCreation.color,
   ...(this.kind==='photocraft'?{align:job.alignment,name:job.name||'新增文字'}:{justify:job.alignment})
  });
  this.addWarnings(created);const id=created.layer??created.id;
  if(!Number.isInteger(id)||id<=0||metadata.layers.some(l=>l.id===id))throw Error('Craft 未返回唯一新增文字身份');
  if(this.kind==='photocraft'&&board.id!=null)await this.session.execute('layer.moveTo',{layer:id,target:board.id,position:'into'});
  // Moving into a PhotoCraft artboard may shift coordinates; position by actual glyph bounds afterwards.
  await this.applyPreview(id,{...p,font:face.name});await this.verifyFont(id,face);
  // VectorCraft's document bounds include the whole font line, not just visible glyphs.
  // Measure a disposable outline copy; the delivered object remains editable type.
  let glyphBox=await this.inkBounds(id);
  if(measureLayout){
   let x=frame[0]+(job.alignment==='center'?(frame[2]-glyphBox[2])/2:job.alignment==='right'?frame[2]-glyphBox[2]:0),y=frame[1];
   if(this.kind==='photocraft'){x=Math.round(x);y=Math.round(y);}
   p.box=[x,y,glyphBox[2],glyphBox[3]];
   if(!require('../../board-identity.cjs').contains(frame,p.box))throw Error('Craft 实际字形超出批准排版区域，请调整区域或字号后重新预览');
  }
  this.addWarnings(await this.session.execute(this.kind==='photocraft'?'type.edit':'object.move',this.kind==='photocraft'?{layer:id,move:[p.box[0]-glyphBox[0],p.box[1]-glyphBox[1]]}:{ids:[id],dx:p.box[0]-glyphBox[0],dy:p.box[1]-glyphBox[1]}));
  glyphBox=await this.inkBounds(id);
  const after=await this.inspect(),layer=after.layers.find(l=>l.id===id);
  const color='rgb('+job.nativeCreation.color.slice(1).match(/../g).map(v=>parseInt(v,16)).join(',')+')';
  if(!layer?.supported||layer.original!==text||layer.alignment!==job.alignment||layer.color!==color||Math.abs(layer.size-p.size)>.05||Math.abs(layer.leading-p.leading)>.05||Math.abs(layer.tracking-p.tracking)>.05||Math.abs(glyphBox[0]-p.box[0])>.05||Math.abs(glyphBox[1]-p.box[1])>.05){
   await fs.writeFile(path.join(this.directory,'creation-mismatch.json'),JSON.stringify({job,board,actual:layer,glyphBox},null,2));
   throw Error('Craft 新增文字的文案、样式或实际位置核验失败');
  }
  if(layer.boardId!==board.id||!require('../../board-identity.cjs').contains(p.box,glyphBox)){
   await fs.writeFile(path.join(this.directory,'creation-mismatch.json'),JSON.stringify({job,board,actual:layer,glyphBox},null,2));
   throw Error('Craft 新增文字实际字形超出批准范围或画板归属不符');
  }
  if(this.kind==='photocraft'&&board.id!=null&&!layer.enginePath.slice(0,-1).includes(board.id))throw Error('PhotoCraft 新增文字未归入目标画板组');
  return {workspaceLayerId:job.layerId,layerId:id,...require('../../board-identity.cjs').boardFields(board),glyphBox,...(measureLayout?{previewLayout:{...p,box:glyphBox}}:{})};
 }
 async inkBounds(id){
  if(this.kind==='photocraft'){const layer=(await this.inspect()).layers.find(l=>l.id===id);if(!layer)throw Error('字形测量对象不存在');return layer.box;}
  const before=await this.session.inspect(),existing=new Set(flatten(before.layers).map(l=>l.id));if(!existing.has(id))throw Error('字形测量对象不存在');
  const temporary=new Set();let result;
  try{
   const copy=await this.session.execute('object.transform',{ids:[id],matrix:[1,0,0,1,0,0],copy:true});
   if(copy.ids?.length!==1||existing.has(copy.ids[0]))throw Error('字形测量未获得独立副本');temporary.add(copy.ids[0]);
   await this.session.execute('select.set',{ids:copy.ids});const outlined=await this.session.execute('type.createOutlines',{});
   if(outlined.ids?.length!==1||existing.has(outlined.ids[0]))throw Error('字形测量未获得独立轮廓');temporary.add(outlined.ids[0]);
   const measured=await this.session.execute('document.inspect',{ids:outlined.ids,depth:0}),b=measured.nodes?.[0]?.bounds;
   if(!b||![b.x,b.y,b.width,b.height].every(Number.isFinite)||b.width<=0||b.height<=0)throw Error('新增文字没有可验证的可见字形');result=[b.x,b.y,b.width,b.height];
  }finally{
   const current=new Set(flatten((await this.session.inspect()).layers).map(l=>l.id));for(const temporaryId of temporary)if(current.has(temporaryId))await this.session.execute('layer.delete',{id:temporaryId});
   require('./snapshot.cjs').assertSnapshot(before.layers,(await this.session.inspect()).layers,'字形测量保留原生对象');
  }
  return result;
 }
 async resolveFont(name){
  this.fonts||=require('./fonts.cjs').readCatalog(this.session,this.kind);
  const catalog=await this.fonts,matches=catalog.filter(f=>f.name===name||f.postscriptName===name);
  if(matches.length!==1)throw Error('该引擎中字体款式不存在或身份不唯一：'+name);return matches[0];
 }
 fontParams(face){return this.kind==='photocraft'?{font:face.family,fontStyle:face.style,postscriptName:face.postscriptName||undefined,weight:face.weight,italic:face.italic}:{font:face.family,style:face.style};}
 async verifyFont(id,face){
  const written=await this.text(id);
  for(const run of written.runs||[])if(run.style.font_family!==face.family||(this.kind==='vectorcraft'?run.style.font_style!==face.style:face.postscriptName&&run.style.postscript_name!==face.postscriptName))throw Error('引擎使用的实际字体款式与选择不符：'+face.name);
 }
 async applyTypography(id,typography){
  const value=require('../typography.cjs').validateTypography(typography),face=await this.resolveFont(value.font),text=await this.text(id);
  // Style ranges keep the source's individual sizes, colors, baseline shifts and paragraph attributes.
  const effective=this.kind==='vectorcraft'&&value.sizeScale!==undefined?await this.session.execute('text.getRange',{id,effective:true}):null;
  const runs=this.kind==='photocraft'?text.runs:require('./text-runs.cjs').vectorRuns(text.runs);
  const scaled=effective?require('./text-runs.cjs').vectorRuns(effective.runs):runs;
  const chars=[...text.text];
  for(const run of runs){const font=this.fontParams(face),size=value.sizeScale===undefined?{}:{size:(scaled.find(r=>r.start<=run.start&&r.end>run.start)?.style.size??run.style.size_pt)*value.sizeScale};
   const tracking=value.tracking===undefined?{}:{tracking:value.tracking};
   this.addWarnings(await this.session.execute(this.kind==='photocraft'?'type.setStyle':'text.setStyle',this.kind==='photocraft'?{layer:id,range:[run.start,run.end],...font,...size,...tracking}:{id,start:Buffer.byteLength(chars.slice(0,run.start).join('')),end:Buffer.byteLength(chars.slice(0,run.end).join('')),...font,...size,...tracking}));
  }
  await this.verifyFont(id,face);
  const after=await this.text(id);
  if(after.text!==text.text)throw Error('字体修改意外改变文案');
  const actual=this.kind==='photocraft'?after.runs:require('./text-runs.cjs').vectorRuns(after.runs);
  const preserve=style=>Object.fromEntries(Object.entries(style).filter(([key])=>!['font_family','font_style','postscript_name','weight','italic','variations','font_axes',...(value.sizeScale!==undefined?['size','size_pt']:[]),...(value.tracking!==undefined?['tracking']:[])].includes(key)));
  for(let index=0;index<chars.length;index++){
   const beforeStyle=runs.find(r=>r.start<=index&&r.end>index)?.style,afterStyle=actual.find(r=>r.start<=index&&r.end>index)?.style;
   if(!beforeStyle||!afterStyle)throw Error('字体修改后字符样式范围不完整');
   require('./snapshot.cjs').assertSnapshot(preserve(beforeStyle),preserve(afterStyle),'字体修改的保留属性.'+index);
  }
 }
 async exportImage(output,{artboard=0,quality=95}={}){
  const r=this.kind==='photocraft'?await this.session.request('doc.save',{path:output,quality}):await this.session.execute('document.export',{path:output,artboard,ppi:72,quality});this.exportWarnings.push(...(r?.warnings||[]));return r;
 }
 async exportBoards(directory,{format='jpg'}={}){
  const outputs=await this.exportInspectedBoards(directory,await this.inspect(),{format});
  await this.verifySource();return outputs;
 }
 // Only the uninterrupted read-only import uses its existing snapshot. Its
 // workflow owns the final source check after all preview composition finishes.
 async exportInspectedBoards(directory,metadata,{format='jpg'}={}){
  if(!['jpg','png'].includes(format))throw Error('不支持的画板导出格式');
  await fs.mkdir(directory,{recursive:true});
  const outputs=[];
  for(let index=0;index<metadata.artboards.length;index++){
   const board=metadata.artboards[index];let output;
   if(this.kind==='photocraft'&&board.id!=null){
    // Export one board at a time so returned paths cannot be paired with a different stack order.
    let result;
    try{result=await this.session.request('doc.exportArtboards',{dir:directory,format,artboards:[board.id]});}
    catch(error){if(/unknown|unsupported|method|not found/i.test(error.message))throw Error('PhotoCraft 当前安装版缺少 doc.exportArtboards；源码补丁待编译验证');throw error;}
    if(result.files?.length!==1)throw Error('画板导出数量与选择不符');
    output=path.resolve(result.files[0]);
    if(path.dirname(output)!==path.resolve(directory))throw Error('画板导出位置超出本次目录');
   }else{output=path.join(directory,String(index+1).padStart(4,'0')+'.'+format);await this.exportImage(output,{artboard:index});}
   const stat=await fs.stat(output);if(!stat.isFile()||!stat.size)throw Error('画板导出文件为空');
   outputs.push({id:board.id,name:board.name,box:board.box,path:output});
  }
  return outputs;
 }
 async verifySource(){if(this.source&&await hashFile(this.source)!==this.sourceHash)throw Error('原稿在处理期间发生变化');return true;}
 close(){this.session.close();}
 async closeAndWait(){await this.session.closeAndWait();}
}
module.exports={ArtcraftDocument,flatten,normalizeText,characterOffset,byteOffset};
