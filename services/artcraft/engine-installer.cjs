'use strict';
const fs=require('node:fs/promises'),syncFs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFile}=require('node:child_process');
const {executableFor}=require('./executables.cjs');
const kinds=['photocraft','vectorcraft'];
function validateKind(kind){if(!kinds.includes(kind))throw Error('未知 ArtCraft 引擎');return kind;}
async function digest(file){const hash=crypto.createHash('sha256');for await(const chunk of syncFs.createReadStream(file))hash.update(chunk);return hash.digest('hex');}
function probe(kind,file){return new Promise((resolve,reject)=>execFile(file,['--version'],{windowsHide:true,timeout:15000,maxBuffer:65536},(error,stdout)=>{if(error||!stdout.toLowerCase().startsWith(kind+'-cli '))reject(Error('无法运行 '+kind+' 引擎，请选择对应的 CLI 程序：'+(error?.message||'程序身份不匹配')));else resolve();}));}
async function verifyFiles(directory,spec){for(const file of spec.files||[]){const absolute=path.resolve(directory,file.path);if(!absolute.startsWith(path.resolve(directory)+path.sep))throw Error('引擎文件路径越界');const stat=await fs.lstat(absolute);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==file.size||await digest(absolute)!==file.sha256)throw Error('引擎文件校验失败：'+file.path);}}
class EngineInstaller{
 constructor({settings,catalog=require('./engine-catalog.json'),fetch=globalThis.fetch,onProgress=()=>{},onInstalled=()=>{},assertIdle=()=>{},probeExecutable=probe}){Object.assign(this,{settings,catalog,fetch,onProgress,onInstalled,assertIdle,probeExecutable});this.active=new Map();}
 async status(){const saved=await this.settings.get(),engines={};for(const kind of kinds){const file=executableFor(kind,{executables:saved.executables});let installed=false;try{installed=(await fs.stat(file)).isFile();}catch(error){if(!['ENOENT','ENOTDIR'].includes(error.code))throw error;}engines[kind]={name:this.catalog[kind].name,path:installed||saved.executables[kind]?file:'',installed,version:this.catalog[kind].version,...this.active.get(kind)?.progress};}return {...saved,engines};}
 cancel(kind){validateKind(kind);this.active.get(kind)?.controller.abort();return {cancelled:this.active.has(kind)};}
 async register(kind,file){validateKind(kind);this.assertIdle();if(this.active.has(kind))throw Error('此引擎正在下载安装，请先取消或等待完成');file=executableFor(kind,{executables:{[kind]:file}});if(!(await fs.stat(file)).isFile())throw Error('请选择引擎 CLI 程序');await this.probeExecutable(kind,file);return this.remember(kind,file);}
 async remember(kind,file){this.assertIdle();const saved=await this.settings.save({executables:{[kind]:file}});this.onInstalled(saved.executables);return this.status();}
 async install(kind,directory,{spec=this.catalog[kind]}={}){validateKind(kind);this.assertIdle();if(this.active.has(kind))throw Error('此引擎正在下载安装');if(typeof directory!=='string'||!path.isAbsolute(directory)||/[\0\r\n]/.test(directory))throw Error('请选择本机安装文件夹');
  const controller=new AbortController(),job={controller,progress:{busy:true,phase:'准备下载',received:0,total:spec.size}};this.active.set(kind,job);
  const emit=(phase,received=job.progress.received)=>{job.progress={busy:true,phase,received,total:spec.size};this.onProgress({kind,...job.progress});};
  const destination=path.join(directory,kind+'-'+spec.version),stage=path.join(directory,'.sparkit-'+kind+'-'+crypto.randomUUID()),archive=path.join(stage,'download.zip');let timer;
  try{
   // An earlier completed download can be reused after a settings-write failure.
   const target=path.join(destination,spec.executable);let exists=false;try{exists=(await fs.stat(destination)).isDirectory();}catch(error){if(error.code!=='ENOENT')throw error;}
   if(exists){if(await digest(target)!==spec.binarySha256)throw Error('安装位置已有不同文件，请选择其他文件夹；已有文件未覆盖');await verifyFiles(destination,spec);await this.probeExecutable(kind,target);controller.signal.throwIfAborted();return await this.remember(kind,target);}
   await fs.mkdir(stage,{recursive:true});emit('正在下载');
   const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(Error('下载连接超时，请重试')),60000);};arm();
   const response=await this.fetch(spec.url,{signal:controller.signal});if(!response.ok||!response.body){await response.body?.cancel();throw Error('下载失败（HTTP '+response.status+'），请重试');}const length=response.headers.get('content-length');if(length&&Number(length)!==spec.size){await response.body.cancel();throw Error('下载文件大小与发布版本不一致，请重试');}
   let received=0,last=0;const hash=crypto.createHash('sha256'),handle=await fs.open(archive,'wx');
   try{for await(const chunk of response.body){controller.signal.throwIfAborted();arm();received+=chunk.length;if(received>spec.size)throw Error('下载文件超过预期大小，已停止安装');hash.update(chunk);await handle.writeFile(chunk);if(Date.now()-last>200){emit('正在下载',received);last=Date.now();}}}finally{await handle.close();clearTimeout(timer);}
   if(received!==spec.size||hash.digest('hex')!==spec.sha256)throw Error('下载文件不完整或校验失败，请重新下载');emit('正在校验并安装',received);controller.signal.throwIfAborted();
   const zip=await require('jszip').loadAsync(await fs.readFile(archive)),entries=Object.values(zip.files);let expanded=0;if(entries.length>2000)throw Error('安装包文件数量异常');
   const unpack=path.join(stage,'engine'),written=new Set();await fs.mkdir(unpack);for(const entry of entries){controller.signal.throwIfAborted();if(entry.dir)continue;const name=entry.name;if(!name||name.includes('\\')||name.split('/').some(p=>!p||p==='.'||p==='..')||path.isAbsolute(name)||name.includes(':')||entry.unsafeOriginalName&&entry.unsafeOriginalName!==name||((entry.unixPermissions||0)&0o170000)===0o120000||written.has(name.toLowerCase())||spec.files&&!spec.files.some(f=>f.path===name))throw Error('安装包包含无效路径或未声明文件');written.add(name.toLowerCase());const size=entry._data?.uncompressedSize;if(!Number.isSafeInteger(size)||size<0||(expanded+=size)>1536*1024*1024)throw Error('安装包解压大小异常');const output=path.join(unpack,name);await fs.mkdir(path.dirname(output),{recursive:true});let writtenBytes=0;const guard=new (require('node:stream').Transform)({transform(chunk,encoding,done){writtenBytes+=chunk.length;done(writtenBytes>size?Error('安装包解压文件大小异常'):null,chunk);}});await require('node:stream/promises').pipeline(entry.nodeStream(),guard,syncFs.createWriteStream(output,{flags:'wx'}),{signal:controller.signal});if(writtenBytes!==size)throw Error('安装包解压文件不完整');}
   const binary=path.join(unpack,spec.executable);if(await digest(binary)!==spec.binarySha256)throw Error('引擎程序校验失败，请重新下载');await verifyFiles(unpack,spec);await this.probeExecutable(kind,binary);controller.signal.throwIfAborted();await fs.rename(unpack,destination);emit('正在保存安装路径');return await this.remember(kind,target);
  }catch(error){if(controller.signal.aborted){if(controller.signal.reason?.name!=='AbortError')throw controller.signal.reason;return {...await this.status(),cancelled:true};}throw error;}
  finally{clearTimeout(timer);await fs.rm(stage,{recursive:true,force:true}).catch(()=>{});this.active.delete(kind);this.onProgress({kind,busy:false});}
 }
}
module.exports={EngineInstaller,probe,validateKind,digest};
