'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{execFile}=require('node:child_process');
const cache=new Map(),GiB=1024n**3n,minimumRoom=256n*1024n**2n;
function probe(file){return new Promise((resolve,reject)=>{const env={...process.env};delete env.PHOTOCRAFT_CONTROL_PORT;execFile(file,['serve','--memory-capabilities'],{windowsHide:true,timeout:10000,maxBuffer:32768,env},(error,stdout,stderr)=>{
 if(error){if(error.code===2&&/unexpected argument[^\n]*--memory-capabilities/.test(stderr))return resolve(null);return reject(Error('无法检查 PhotoCraft 内存能力：'+error.message));}
 try{const c=JSON.parse(stdout);if(c.schema!==1||c.protocol!=='sparkit.photocraft.memory'||c.version!==1||c.streamingPsd!==true||c.losslessTileScratch!==true||!Array.isArray(c.launchFlags)||!['--scratch-dir','--scratch-limit-mb'].every(f=>c.launchFlags.includes(f)))throw Error('能力合同不受支持');resolve({schema:1,protocol:c.protocol,version:1,streamingPsd:true,losslessTileScratch:true});}catch(e){reject(Error('PhotoCraft 返回的内存能力无效：'+e.message));}
 });});}
async function capabilities(file,{stat=fs.stat,inspect=probe}={}){
 const s=await stat(file);if(!s.isFile())throw Error('PhotoCraft CLI 不是普通文件');
 const key=[path.resolve(file),s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join('\0');
 if(cache.has(key))return cache.get(key);
 if(cache.size>=16)cache.delete(cache.keys().next().value);
 const pending=inspect(file).then(async value=>{const after=await stat(file);if([after.dev,after.ino,after.size,after.mtimeMs,after.ctimeMs].join()!==[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join())throw Error('PhotoCraft 程序在能力检查时发生变化');return value;}).catch(e=>{cache.delete(key);throw e;});cache.set(key,pending);return pending;
}
function availableRoom(s){const total=BigInt(s.blocks)*BigInt(s.bsize),available=BigInt(s.bavail)*BigInt(s.bsize),reserve=total/20n>GiB?total/20n:GiB;return available>reserve?available-reserve:0n;}
async function preparePhotoLaunch({executable,workRoot,approvedRoots=[],inspectCapabilities=capabilities,statfs=fs.statfs,mkdir=fs.mkdtemp}){
 const capability=await inspectCapabilities(executable);if(!capability)return {enabled:false,reason:'legacy-cli',capability:null};
 const tried=[],seen=new Set();
 for(const candidate of [workRoot,...approvedRoots]){
  if(typeof candidate!=='string'||!path.isAbsolute(candidate)||/[\0\r\n]/.test(candidate))continue;
  let root;try{root=await fs.realpath(candidate);if(seen.has(root))continue;seen.add(root);if(!(await fs.stat(root)).isDirectory())continue;const space=await statfs(root,{bigint:true});const room=availableRoom(space);tried.push({root,availableBytes:String(BigInt(space.bavail)*BigInt(space.bsize)),scratchRoomBytes:String(room)});if(room<minimumRoom)continue;
  }catch(e){tried.push({root:root||candidate,error:e.code||'unavailable'});continue;}
   // Only an existing software work root or caller-approved output root can reach here.
   // Unique ownership permits cleanup without deleting or reusing user-created files.
   let directory;try{directory=await mkdir(path.join(root,'.sparkit-scratch-'));}catch(e){tried.push({root,error:e.code||'unavailable'});continue;}
   const relative=path.relative(root,directory);if(!relative||relative.startsWith('..')||path.isAbsolute(relative)||path.dirname(directory)!==root)throw Error('暂存目录不在已批准位置');
   const identity=await fs.lstat(directory);let cleaned=false;
   const cleanup=async()=>{if(cleaned)return;const current=await fs.lstat(directory).catch(e=>{if(e.code==='ENOENT')return null;throw e;});if(!current){cleaned=true;return;}if(current.isSymbolicLink()||current.dev!==identity.dev||current.ino!==identity.ino)throw Error('暂存目录身份发生变化，未清理');await fs.rm(directory,{recursive:true,force:true});cleaned=true;};
   return {enabled:true,capability,directory,root,tried,cleanup};
 }
 // RAM-only admission remains in force when no authorized directory can safely spill.
 return {enabled:false,reason:'no-scratch-space',capability,tried};
}
module.exports={capabilities,availableRoom,preparePhotoLaunch};
