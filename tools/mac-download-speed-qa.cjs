const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {app,session}=require('electron');
app.whenReady().then(async()=>{try{
 const root=path.resolve(__dirname,'..'),out=path.join(root,'work/mac-download-speed');await fs.mkdir(out,{recursive:true});
 const config=require('../services/product-config.cjs'),fetch=(...args)=>session.fromPartition('mac-download-speed-isolated').fetch(...args);
 const envelope=await(await fetch('https://github.com/'+config.githubRepository+'/releases/download/mac-v0.3.117-arm64/update-macos-arm64.json',{cache:'no-store'})).json();
 const m=require('../services/macos-updates.cjs').validateMacManifest(envelope,config,'0.3.116','arm64');assert.equal(m.version,'0.3.117');
 const runs=[];let baseline;
 for(const concurrency of [1,4,4,1]){
  const started=Date.now(),chunks=[];
  for(let i=0;i<8;i+=concurrency){const batch=await Promise.all(Array.from({length:Math.min(concurrency,8-i)},async(_,j)=>{const start=(i+j)*4194304,end=start+4194303,r=await fetch(m.downloadUrl,{headers:{Range:`bytes=${start}-${end}`},cache:'no-store',signal:AbortSignal.timeout(45000)});assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),`bytes ${start}-${end}/${m.length}`);const b=Buffer.from(await r.arrayBuffer());assert.equal(b.length,4194304);return b;}));chunks.push(...batch);}
  const bytes=Buffer.concat(chunks),hash=crypto.createHash('sha256').update(bytes).digest('hex');if(baseline)assert.equal(hash,baseline);else baseline=hash;
  runs.push({concurrency,bytes:bytes.length,seconds:(Date.now()-started)/1000,sha256:hash});await fs.writeFile(path.join(out,'benchmark.json'),JSON.stringify({runs},null,2));console.log(JSON.stringify(runs.at(-1)));
 }
 const started=Date.now(),bytes=await require('../services/macos-update-download.cjs').downloadMacUpdate({manifest:m,dataDir:path.join(out,'full'),fetch});assert.equal(bytes.length,m.length);
 await fs.writeFile(path.join(out,'verified.json'),JSON.stringify({passed:true,runs,fullSignedPackage:{version:m.version,bytes:bytes.length,sha256:m.sha256,seconds:(Date.now()-started)/1000},productionAppTouched:false},null,2));
 }catch(e){console.error(e);process.exitCode=1;}finally{app.exit(process.exitCode||0);}});
