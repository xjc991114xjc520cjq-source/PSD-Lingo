const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const BLOCK=4*1024*1024;

// Keep only a contiguous, fully received prefix on disk. A failed batch never
// leaves holes that a later launch could mistake for downloaded bytes.
async function downloadMacUpdate({manifest:m,dataDir,fetch,onProgress=()=>{},concurrency=4}){
 if(!Number.isSafeInteger(m.length)||m.length<=0||!Number.isInteger(concurrency)||concurrency<1||concurrency>4)throw Error('更新下载参数无效');
 const directory=path.join(dataDir,'updates');await fs.mkdir(directory,{recursive:true});
 const file=path.join(directory,m.sha256+'.zip.tmp');
 async function range(start,end){
  for(let attempt=0;attempt<4;attempt++){
   const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),45000);let reader;
   try{
    const r=await fetch(m.downloadUrl,{headers:{Range:`bytes=${start}-${end}`},signal:abort.signal,cache:'no-store'});
    if(r.status!==206||r.headers.get('content-range')!==`bytes ${start}-${end}/${m.length}`)throw Error('更新服务器未返回有效 Range');
    reader=r.body.getReader();const chunks=[];let length=0;
    while(true){let stall;const result=await Promise.race([reader.read(),new Promise((_,reject)=>{stall=setTimeout(()=>{abort.abort();reject(Error('下载停滞'));},8000);})]).finally(()=>clearTimeout(stall));
     if(result.done)break;length+=result.value.length;if(length>end-start+1)throw Error('下载块超出范围');chunks.push(Buffer.from(result.value));
    }
    if(length!==end-start+1)throw Error('更新下载块长度不一致');
    return Buffer.concat(chunks);
   }catch(e){if(attempt===3)throw e;}
   finally{clearTimeout(timeout);abort.abort();await reader?.cancel().catch(()=>{});}
  }
 }
 for(let round=0;round<2;round++){
  let size=(await fs.stat(file).catch(()=>({size:0}))).size;
  if(size>m.length){await fs.unlink(file);size=0;}
  while(size<m.length){
   const ranges=[];for(let start=size;start<m.length&&ranges.length<concurrency;start+=BLOCK)ranges.push([start,Math.min(start+BLOCK,m.length)-1]);
   // Settle all requests before returning an error; no download survives a retry
   // in the caller. Memory and connections are bounded to four blocks.
   const results=await Promise.allSettled(ranges.map(([start,end])=>range(start,end)));
   for(let i=0;i<results.length;i++){
    const result=results[i];if(result.status==='rejected')throw result.reason;
    await fs.appendFile(file,result.value);size=ranges[i][1]+1;onProgress(size/m.length);
   }
  }
  const bytes=await fs.readFile(file);
  if(crypto.createHash('sha256').update(bytes).digest('hex')===m.sha256)return bytes;
  await fs.unlink(file);
 }
 throw Error('更新文件 SHA-256 校验失败');
}
module.exports={downloadMacUpdate};
