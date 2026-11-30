'use strict';
// Real production services and native CLI; only generated fixtures, never customer artwork.
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {ArtcraftWorkflow}=require('../../services/artcraft/workflow.cjs');
const {capabilities,availableRoom}=require('../../services/artcraft/memory-launch.cjs');
const hash=async file=>crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
(async()=>{
 const [executable,legacy,fixture,outputArg]=process.argv.slice(2),output=path.resolve(outputArg);
 await fs.mkdir(output,{recursive:true});const work=path.resolve('work/evidence/photo-memory-product-20261130/client-work');
 assert.equal(await capabilities(legacy),null,'old installed CLI only gets the safe capability probe');
 const contract=await capabilities(executable);assert.equal(contract.version,1);
 const rooms={work:String(availableRoom(await fs.statfs(path.dirname(work),{bigint:true}))),output:String(availableRoom(await fs.statfs(output,{bigint:true})))};
 assert.equal(rooms.work,'0','this actual work volume must exercise low-space fallback');
 process.env.PHOTOCRAFT_TILE_BUDGET_MB='1';
 const workflow=new ArtcraftWorkflow({directory:work,executables:{photocraft:executable},scratchRoots:()=>[output]});
 const sessions=[],original=workflow.document.bind(workflow);
 workflow.document=async(...args)=>{const d=await original(...args);sessions.push(d.session);d.session.initialMemory=await d.session.request('system.memory');assert.equal(d.session.initialMemory.scratchEnabled,true);assert.equal(d.session.initialMemory.measurement,'probe-time');return d;};
 const seed=await workflow.document('photocraft',fixture);let source;
 try{
  await seed.open(fixture);await seed.session.execute('type.create',{x:25,y:90,text:'Memory fixture',font:'Arial',size:26,color:'#223344'});
  const staged=path.join(seed.directory,'source.psb');await seed.save(staged);source=path.join(output,'source.psb');await fs.copyFile(staged,source,require('node:fs').constants.COPYFILE_EXCL);
 }finally{await seed.closeAndWait();}
 const beforeHash=await hash(source),read=await workflow.read(source,{preview:false});
 const layer=read.metadata.layers.find(l=>l.original==='Memory fixture');assert.ok(layer);
 const plan={version:1,records:[],files:[{path:source,name:'source.psb',fingerprint:beforeHash,jobs:[],textActions:[{layerId:layer.id,mode:'hidden',original:layer.original,font:layer.font,size:layer.size,box:layer.box,reason:'Synthetic visibility test'}]}]};
 const results=await workflow.run(plan,output);assert.equal(results.length,1);assert.equal(results[0].error,undefined,JSON.stringify(results));
 assert.ok((await fs.stat(results[0].jpg)).size>0);assert.equal(await hash(source),beforeHash);
 const scratch=[];for(const s of sessions){await s.exited;assert.equal(s.memoryLaunch.enabled,true);assert.equal(s.memoryLaunch.root,await fs.realpath(output));assert.equal(s.scratchCleanupError,undefined);await assert.rejects(fs.stat(s.memoryLaunch.directory),{code:'ENOENT'});scratch.push({directory:s.memoryLaunch.directory,tried:s.memoryLaunch.tried,initialMemory:s.initialMemory});}
 const result={executable,executableSha256:await hash(executable),contract,legacySupportedSafely:true,rooms,sourceSha256:beforeHash,sourceUnchanged:true,productionImportSaveReopenJpg:true,sessions:sessions.length,scratch,results,customerFileRead:false,electronRendererTested:false};
 await fs.writeFile(path.join(output,'client-verified.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({sessions:sessions.length,productionImportSaveReopenJpg:true,sourceUnchanged:true,executableSha256:result.executableSha256}));
})().catch(e=>{console.error(e);process.exitCode=1;});
