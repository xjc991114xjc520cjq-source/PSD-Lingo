const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const supported=p=>/\.(ai|psd|psb|xlsx|docx|csv|tsv|txt|json|png|jpe?g|webp)$/i.test(p);
function mergeAttachments(current,added,{max=24}={}){const key=f=>path.resolve(f.path).replace(/\\/g,'/').toLowerCase(),merged=new Map(current.map(f=>[key(f),f]));for(const f of added)merged.set(key(f),f);const files=[...merged.values()];if(files.length>max)throw Error('每个任务最多附加 24 个文件或文件夹');return files;}
// Register paths only. Folder contents and file bytes are read on explicit tool requests.
function createAttachments(){
 const entries=new Map(),realPaths=new Map();
 const {attachmentRef,describeAttachment}=require('./agent-attachment-references.cjs');
 async function register(p,rootId){
  if(typeof p!=='string'||!path.isAbsolute(p))throw Error('附加文件路径无效');
  const s=await fs.stat(p);if(!s.isFile()&&!s.isDirectory())throw Error('该路径不是普通文件或文件夹');
  if(s.isFile()&&!supported(p))throw Error('该附件格式暂不支持');
  const actual=await fs.realpath(p),type=s.isDirectory()?'folder':'file';
  const previous=[...entries.values()].find(f=>f.path===p&&f.rootId===rootId&&f.type===type&&(type==='folder'||f.bytes===s.size&&f.mtimeMs===s.mtimeMs));
  if(previous&&realPaths.get(previous.id)===actual)return previous;
  const id=crypto.randomUUID(),f={id,fileId:id,path:p,name:path.basename(p),type,bytes:type==='folder'?0:s.size,mtimeMs:s.mtimeMs,...(rootId?{rootId}:{})};entries.set(f.id,f);realPaths.set(f.id,actual);return f;
 }
 async function get(id,task){
  if(typeof id==='string'&&id.startsWith('att:')&&task){const matches=[...entries.values()].filter(f=>task.files.some(root=>root.id===(f.rootId||f.id))&&attachmentRef(task,f)===id);if(matches.length===1)id=matches[0].id;}
  const f=entries.get(id);if(!f){
   const valid=(task?.files||[]).filter(x=>entries.has(x.id)).map(x=>entries.get(x.id));
   const availableAttachments=valid.slice(0,40).map(x=>({fileId:x.id,name:x.name,type:x.type,...(attachmentRef(task,x)?{attachmentRef:attachmentRef(task,x)}:{})}));
   throw Object.assign(Error('附件ID无效，尚未读取文件。请从 attachments 返回值原样复制 fileId，不能改写、猜测或重复使用这个无效ID；无需因此要求用户重新上传。'+(availableAttachments.length?' 当前任务已注册附件：'+availableAttachments.map(x=>x.name+' [fileId='+(x.attachmentRef||x.fileId)+']').join('；'):' 请先调用 attachments 核对当前任务附件；如列表有附件但仍无法读取，保留任务并报告注册状态。')),{code:'ATTACHMENT_REFERENCE_INVALID',availableAttachments,totalAttachments:valid.length,recovery:{kind:'choose-attachment',tool:'attachments',retryable:true}});
  }
  if(task&&!task.files.some(x=>x.id===(f.rootId||f.id)))throw Error('文件不属于本任务');
  const s=await fs.stat(f.path),actual=await fs.realpath(f.path);
  if(actual!==realPaths.get(id)||s.isDirectory()!==(f.type==='folder')||f.type!=='folder'&&(s.size!==f.bytes||s.mtimeMs!==f.mtimeMs))throw Error('附加文件已变化，请重新添加：'+f.name);
  if(f.rootId){const root=await get(f.rootId,task),relative=path.relative(await fs.realpath(root.path),actual);if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('文件已移出用户选择的文件夹');}
  return f;
 }
 async function list({fileId,offset=0,limit=100},task){
  const folder=await get(fileId,task);if(folder.type!=='folder')throw Error('请选择文件夹附件');
  if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>100)throw Error('目录分页参数无效，每次最多 100 项');
  const names=(await fs.readdir(folder.path,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name));
  const items=[];for(const entry of names.slice(offset,offset+limit)){
   if(entry.isSymbolicLink()){items.push({name:entry.name,type:'link',readable:false});continue;}
   if(!entry.isDirectory()&&!entry.isFile()||entry.isFile()&&!supported(entry.name)){items.push({name:entry.name,type:entry.isFile()?'file':'other',readable:false});continue;}
   const f=await register(path.join(folder.path,entry.name),folder.rootId||folder.id);await get(f.id,task);items.push({...describeAttachment(task,f),readable:true});
  }
  return {fileId:folder.id,path:folder.path,items,total:names.length,offset,nextOffset:offset+limit<names.length?offset+limit:null};
 }
 async function restore(files,history=[]){
  const roots=new Map(files.map(f=>[f.id,f])),candidates=new Map(roots);
  const visit=v=>{if(!v||typeof v!=='object')return;if(typeof v.id==='string'&&typeof v.path==='string'&&v.rootId&&roots.get(v.rootId)?.type==='folder')candidates.set(v.id,v);for(const x of Object.values(v))if(x&&typeof x==='object')visit(x);};visit(history);
  const checked=[];for(const f of candidates.values()){
   if(!f.id||!path.isAbsolute(f.path)||!['file','folder'].includes(f.type))throw Error('历史附件身份无效');
   const stat=await fs.stat(f.path),actual=await fs.realpath(f.path);if(stat.isDirectory()!==(f.type==='folder')||f.type==='file'&&(stat.size!==f.bytes||stat.mtimeMs!==f.mtimeMs))throw Error('历史附件已变化：'+f.path);
   if(f.rootId){const root=roots.get(f.rootId),relative=path.relative(await fs.realpath(root.path),actual);if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('历史附件已移出授权文件夹');}
   const old=entries.get(f.id);if(old&&(old.path!==f.path||realPaths.get(f.id)!==actual))throw Error('历史附件身份冲突');checked.push({f,actual});
  }
  for(const {f,actual}of checked){entries.set(f.id,{...structuredClone(f),fileId:f.id});realPaths.set(f.id,actual);}return files.map(f=>({...structuredClone(f),fileId:f.id}));
 }
 return {register,get,list,restore};
}
module.exports={createAttachments,mergeAttachments};
