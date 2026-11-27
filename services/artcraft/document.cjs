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
 constructor({kind,directory,executable,readRoots=[]}){
  this.kind=kind;this.directory=directory;this.session=new EngineSession({kind,executable,readRoots:[directory,...readRoots],writeRoot:directory});this.warnings=[];this.exportWarnings=[];
 }
 async open(file){
  this.source=file;this.sourceHash=await hashFile(file);
  const r=this.kind==='photocraft'?await this.session.request('doc.open',{path:file}):await this.session.execute('document.open',{path:file});
  this.addWarnings(r);return this.inspect();
 }
 addWarnings(r){for(const w of [...(r?.warnings||[]),...(r?.importWarnings||[]),...(r?.warning?[r.warning]:[])])this.warnings.push(typeof w==='string'?w:JSON.stringify(w));}
 async inspect(){
  const raw=await this.session.inspect(),nodes=flatten(raw.layers),layers=[];
  for(const n of nodes.filter(n=>n.kind==='Type')){
   const text=await this.text(n.id),original=normalizeText(text.text),hidden=n.visible===false||n.ancestors.some(a=>a.visible===false),locked=n.locked===true||n.ancestors.some(a=>a.locked===true);
   const b=n.bounds,box=Array.isArray(b)?b:[b?.x||0,b?.y||0,b?.width||1,b?.height||1];
   const runs=this.kind==='photocraft'?text.runs:require('./text-runs.cjs').vectorRuns(text.runs);
   const first=runs?.[0]?.style||{},font=first.postscript_name||first.font_family||'',size=first.size_pt||first.size||12;
   layers.push({id:n.id,name:n.name,group:n.ancestors.map(a=>a.name).join(' / '),original,box,font,size,hidden,locked,visible:!hidden,supported:!hidden&&!locked,issues:[...(hidden?['隐藏文字层']:[]),...(locked?['文字层或分组已锁定']:[])],engine:this.kind,engineRuns:runs,engineText:text,enginePath:n.ancestors.map(a=>a.id).concat(n.id)});
  }
  const boards=this.kind==='vectorcraft'?(raw.artboards||[]).map((b,i)=>({id:i+1,name:b.name,box:[b.x,b.y,b.width,b.height]})):nodes.filter(n=>n.artboard?.rect).map(n=>({id:n.id,name:n.name,box:n.artboard.rect}));
  const width=raw.width||Math.max(...boards.map(b=>b.box[0]+b.box[2]),1),height=raw.height||Math.max(...boards.map(b=>b.box[1]+b.box[3]),1);
  const actualBoards=boards.length?boards:[{id:-1,name:'整个画布',box:[0,0,width,height]}];
  for(const l of layers){const bs=actualBoards.filter(b=>l.box[0]<b.box[0]+b.box[2]&&l.box[0]+l.box[2]>b.box[0]&&l.box[1]<b.box[1]+b.box[3]&&l.box[1]+l.box[3]>b.box[1]);l.boardNames=bs.map(b=>b.name);if(bs.length===1){l.boardId=bs[0].id;l.boardBox=bs[0].box;}}
  const mode=raw.mode||raw.colorMode,colorMode={Rgb:3,Cmyk:4,Gray:1,Grayscale:1,Lab:9}[mode];
  return {width,height,bitsPerChannel:this.kind==='photocraft'?raw.depth:8,colorMode,resolution:raw.resolution||72,layers,containers:[],artboards:actualBoards,format:this.kind==='vectorcraft'?'AI':path.extname(this.source||'.psd').slice(1).toUpperCase(),backend:'artcraft',engine:this.kind,engineWarnings:[...this.warnings],engineUnsupported:nodes.filter(n=>/smart/i.test(n.kind)).map(n=>({id:n.id,name:n.name,reason:'嵌套对象处理尚待接通验收'})),raw};
 }
 text(id){return this.session.execute(this.kind==='photocraft'?'type.info':'text.getRange',this.kind==='photocraft'?{layer:id}:{id});}
 async replace(id,{original,target,spans}){
  const current=normalizeText((await this.text(id)).text);
  if(current!==normalizeText(original))throw Error('原文已变化，不能继续写入');
  if(typeof target!=='string')throw Error('缺少目标文案');
  const rendered=normalizeText(target);
  const sourceRuns=(await this.text(id)).runs;
  const mapped=require('./text-runs.cjs').mapRuns(this.kind,current,rendered,sourceRuns,spans);
  if(this.kind==='photocraft'){
   this.addWarnings(await this.session.execute('type.edit',{layer:id,text:rendered}));
   for(const run of mapped)this.addWarnings(await this.session.execute('type.setStyle',{layer:id,range:[run.start,run.end],...require('./text-runs.cjs').photoStyle(run.style)}));
  }else{
   this.addWarnings(await this.session.execute('text.editRange',{id,start:0,end:Buffer.byteLength(current),runs:mapped.map(r=>({text:r.text,style:r.style}))}));
  }
  if(normalizeText((await this.text(id)).text)!==rendered)throw Error('引擎写入后文字核对失败');
 }
 async save(output){
  if(this.source&&path.resolve(output).toLowerCase()===path.resolve(this.source).toLowerCase())throw Error('禁止覆盖源文件');
  await fs.access(output).then(()=>{throw Error('输出文件已存在');},e=>{if(e.code!=='ENOENT')throw e;});
  const r=this.kind==='photocraft'?await this.session.request('doc.save',{path:output}):await this.session.execute('document.save',{path:output});this.addWarnings(r);return r;
 }
 async exportImage(output,{artboard=0,quality=95}={}){
  const r=this.kind==='photocraft'?await this.session.request('doc.save',{path:output,quality}):await this.session.execute('document.export',{path:output,artboard,ppi:72,quality});this.exportWarnings.push(...(r?.warnings||[]));return r;
 }
 async verifySource(){if(this.source&&await hashFile(this.source)!==this.sourceHash)throw Error('原稿在处理期间发生变化');return true;}
 close(){this.session.close();}
}
module.exports={ArtcraftDocument,flatten,normalizeText,characterOffset,byteOffset};
