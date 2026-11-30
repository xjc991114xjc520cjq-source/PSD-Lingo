'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),assert=require('node:assert/strict'),{spawn}=require('node:child_process'),readline=require('node:readline');
const executable=process.argv[2],root=path.resolve(process.argv[3]);
const textFidelity=process.argv[4]==='--text-fidelity';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function png(){
 const w=1024,h=512,raw=Buffer.alloc((w*4+1)*h);let state=1234567;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const at=y*(w*4+1)+1+x*4;for(let c=0;c<3;c++){state=(Math.imul(state,1664525)+1013904223)>>>0;raw[at+c]=state>>>24;}raw[at+3]=255;}
 function chunk(type,data){const t=Buffer.from(type),b=Buffer.concat([t,data]);let crc=0xffffffff;for(const byte of b){crc^=byte;for(let n=0;n<8;n++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);t.copy(out,4);data.copy(out,8);out.writeUInt32BE((crc^0xffffffff)>>>0,out.length-4);return out;}
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
async function trial(scratch){
 const args=['serve','--no-gpu','--automation-read-root',root,'--automation-write-root',root];
 if(scratch)args.push('--scratch-dir',path.join(root,'scratch'),'--scratch-limit-mb','64');
 const env={...process.env,PHOTOCRAFT_TILE_BUDGET_MB:'1'};delete env.PHOTOCRAFT_CONTROL_PORT;
 const child=spawn(executable,args,{windowsHide:true,env,stdio:['pipe','pipe','pipe']});let stderr='',id=0;const pending=new Map();
 const closed=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('CLI closed: '+code+' '+stderr));}resolve(code);});});
 child.stderr.on('data',b=>stderr+=b);readline.createInterface({input:child.stdout}).on('line',line=>{const v=JSON.parse(line),p=pending.get(v.id);if(!p)return;pending.delete(v.id);clearTimeout(p.timer);v.ok?p.resolve(v.result):p.reject(Object.assign(Error(v.error),{reply:v}));});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>reject(Error('timeout '+method)),60000);pending.set(n,{resolve,reject,timer});child.stdin.write(JSON.stringify({id:n,method,params})+'\n');});
 try{
 const initial=await call('system.memory');assert.equal(initial.measurement,'probe-time');assert.equal(initial.scratchEnabled,scratch);
 assert.equal((await call('session.list')).documents.length,0);
 await call('doc.open',{path:'source.png',approveHighMemory:true});
 if(textFidelity){await call('engine.execute',{command:'type.create',params:{x:25,y:90,text:'Scratch fidelity 123',font:'Arial',size:26,color:'#223344'}});await call('engine.execute',{command:'shape.create',params:{kind:'rect',rect:[400,110,90,60],fill:'#1144cc'}});}
 let status=await call('system.memory');if(scratch)for(let n=0;status.scratchBytes<=initial.scratchBytes&&n<10;n++){await new Promise(r=>setTimeout(r,100));status=await call('system.memory');}
 if(scratch){assert.ok(status.scratchBytes>initial.scratchBytes,'document tile spill must grow the scratch file');assert.equal(status.scratchPaused,false);}
 await assert.rejects(call('engine.execute',{command:'prefs.set',params:{scratchDisks:{disks:[{path:root,enabled:true}]}}}));
 const prefix=scratch?'scratch':'ram';await call('doc.save',{path:prefix+'.psb'});await call('doc.close');
 const estimate=await call('doc.memoryEstimate',{path:prefix+'.psb'});assert.equal(estimate.measurement,'probe-time');assert.equal(estimate.pixelDecode,false);assert.equal((await call('session.list')).documents.length,0);
 await call('doc.open',{path:prefix+'.psb',approveHighMemory:true});
 if(textFidelity){const inspected=await call('doc.inspect'),type=inspected.layers.find(l=>l.kind==='Type');assert.ok(type);const text=await call('engine.execute',{command:'type.info',params:{layer:type.id}});assert.equal(text.text,'Scratch fidelity 123');}
 await call('doc.save',{path:prefix+'.png'});
 return {initial,status,estimate,textFidelity,pngSha256:hash(await fs.readFile(path.join(root,prefix+'.png')))};
 }finally{child.stdin.end();assert.equal(await closed,0,stderr);}
}
(async()=>{await fs.mkdir(root,{recursive:true});await fs.mkdir(path.join(root,'scratch'),{recursive:true});const source=png();await fs.writeFile(path.join(root,'source.png'),source);const off=await trial(false),on=await trial(true);assert.equal(off.pngSha256,on.pngSha256);assert.equal(hash(await fs.readFile(path.join(root,'source.png'))),hash(source));const result={executable,executableSha256:hash(await fs.readFile(executable)),sourceSha256:hash(source),off,on,pixelExportIdentical:true,customerFileRead:false};await fs.writeFile(path.join(root,'verified.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({pixelExportIdentical:true,realScratchBytes:on.status.scratchBytes,executableSha256:result.executableSha256}));})().catch(e=>{console.error(e);process.exitCode=1;});
