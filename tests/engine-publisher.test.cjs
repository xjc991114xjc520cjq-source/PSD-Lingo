const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),vm=require('node:vm'),{createRequire}=require('node:module');
const {canonical}=require('../services/protocol.cjs');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function fixture(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'engine-publish-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const pair=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),config={...require('../services/artcraft/maintenance-config.cjs'),keys:{test:pair.publicKey}};
 const engines=structuredClone(require('../services/artcraft/engine-catalog.json'));
 for(const kind of Object.keys(engines)){
  const s=engines[kind],tag=kind==='photocraft'?'engines-new':'engines-old';s.releaseTag=tag;s.minimumClientVersion='0.3.124';
  const data=Buffer.from(kind+' binary'),source=Buffer.from(kind+' source');
  s.url='https://github.com/'+config.repository+'/releases/download/'+tag+'/'+kind+'.zip';s.sourceUrl=s.url.replace('.zip','-source.zip');s.size=data.length;s.sha256=hash(data);s.sourceSha256=hash(source);
  await fs.writeFile(path.join(dir,kind+'.zip'),data);await fs.writeFile(path.join(dir,kind+'-source.zip'),source);
 }
 const payload={schema:1,channelId:config.channelId,generation:2,publishedAtUtc:new Date().toISOString(),engines};
 const sign=p=>({algorithm:'ES256',keyId:'test',payload:p,signature:crypto.sign('sha256',Buffer.from(canonical(p)),{key:pair.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')});
 await fs.writeFile(path.join(dir,'engines.json'),JSON.stringify(sign(payload)));
 const names=['photocraft.zip','photocraft-source.zip','vectorcraft.zip','vectorcraft-source.zip','engines.json'];
 await fs.writeFile(path.join(dir,'SHA256SUMS.txt'),(await Promise.all(names.map(async n=>hash(await fs.readFile(path.join(dir,n)))+'  '+n))).join('\n')+'\n');
 const file=path.resolve(__dirname,'../server/tools/publish-engine-channel.cjs'),nativeRequire=createRequire(file),module={exports:{}};
 const req=name=>name==='../../services/artcraft/maintenance-config.cjs'?config:nativeRequire(name);
 vm.runInNewContext('(function(require,module,__filename,__dirname){'+await fs.readFile(file,'utf8')+'\n})',{console:{log(){}},process,Buffer,URL})(req,module,file,path.dirname(file));
 return {dir,api:module.exports,payload,sign};
}
function server(f,{corrupt=false}={}){
 const releases=[{id:1,tag_name:'engines-old',draft:false,prerelease:false},{id:2,tag_name:'sparkit-engine-channel',draft:false,prerelease:false}],assets=new Map([[1,[]],[2,[]]]),calls=[];
 const spec=f.payload.engines.vectorcraft;
 assets.get(1).push({name:'vectorcraft.zip',size:spec.size,digest:'sha256:'+ (corrupt?'0'.repeat(64):spec.sha256)},{name:'vectorcraft-source.zip',size:Buffer.byteLength('vectorcraft source'),digest:'sha256:'+spec.sourceSha256});
 const command=async args=>{
  calls.push(args);
  if(args[0]==='api'){
   if(args[1].includes('releases?'))return JSON.stringify([releases]);
   const m=/releases\/(\d+)\/assets/.exec(args[1]);if(m)return JSON.stringify(assets.get(+m[1])||[]);
   throw Error('Unexpected API '+args[1]);
  }
  const tag=args[2];
  if(args[1]==='create'){const r={id:releases.length+1,tag_name:tag,draft:true,prerelease:false};releases.push(r);assets.set(r.id,[]);return '';}
  const r=releases.find(r=>r.tag_name===tag);assert.ok(r,tag);
  if(args[1]==='upload'){const data=await fs.readFile(args[3]),name=path.basename(args[3]);assets.get(r.id).push({name,size:data.length,digest:'sha256:'+hash(data)});return '';}
  if(args[1]==='edit'){r.draft=false;return '';}
  throw Error('Unexpected command');
 };return {command,calls};
}
test('one-engine publication verifies reused immutable assets and never uploads or edits their old release',async t=>{
 const f=await fixture(t),s=server(f);const r=await f.api.publish(f.dir,s.command,{releaseTag:'engines-new'});assert.equal(r.published,true);
 const writes=s.calls.filter(a=>a[0]==='release');assert.ok(writes.length);assert.ok(writes.every(a=>a[2]!=='engines-old'));
 assert.deepEqual(writes.filter(a=>a[1]==='upload'&&a[2]==='engines-new').map(a=>path.basename(a[3])).sort(),['SHA256SUMS.txt','engines.json','photocraft-source.zip','photocraft.zip']);
});
test('changed remote reused bytes reject publication before any upload or release mutation',async t=>{
 const f=await fixture(t),s=server(f,{corrupt:true});await assert.rejects(f.api.publish(f.dir,s.command,{releaseTag:'engines-new'}),/复用引擎远端摘要不匹配/);assert.equal(s.calls.filter(a=>a[0]==='release').length,0);
});
test('mixed-tag publication requires explicit signed target and validates every local reused file',async t=>{
 const f=await fixture(t);await assert.rejects(f.api.verifyLocal(f.dir),/明确本次发布标签/);await assert.rejects(f.api.verifyLocal(f.dir,{releaseTag:'unknown'}),/不在签名清单/);
 await fs.appendFile(path.join(f.dir,'vectorcraft.zip'),'changed');await assert.rejects(f.api.verifyLocal(f.dir,{releaseTag:'engines-new'}),/本地发布文件摘要不匹配/);
});

