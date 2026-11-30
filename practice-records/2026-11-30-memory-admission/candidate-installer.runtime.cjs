'use strict';
// Production installer with a local archive transport and isolated in-memory settings.
const fs=require('node:fs/promises'),syncFs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{Readable}=require('node:stream');
const {EngineInstaller,digest}=require('../../services/artcraft/engine-installer.cjs');
(async()=>{
 const [candidateDirectory,isolatedDirectory]=process.argv.slice(2),payload=JSON.parse(await fs.readFile(path.join(candidateDirectory,'engines.unsigned.json'),'utf8')),spec=payload.engines.photocraft;
 const archive=path.join(candidateDirectory,path.basename(new URL(spec.url).pathname));assert.equal(await digest(archive),spec.sha256);
 let saved={executables:{}},downloads=0;const installer=new EngineInstaller({catalog:payload.engines,settings:{get:async()=>saved,save:async patch=>(saved={...saved,executables:{...saved.executables,...patch.executables}})},fetch:async url=>{assert.equal(url,spec.url);downloads++;return new Response(Readable.toWeb(syncFs.createReadStream(archive)),{headers:{'content-length':String(spec.size)}});}});
 await fs.mkdir(isolatedDirectory,{recursive:true});const status=await installer.install('photocraft',path.resolve(isolatedDirectory));assert.equal(downloads,1);const executable=status.engines.photocraft.path;
 assert.equal(status.engines.photocraft.installed,true);assert.equal(await digest(executable),spec.binarySha256);assert.ok(executable.startsWith(path.resolve(isolatedDirectory)+path.sep));
 const result={executable,sha256:spec.binarySha256,downloads,productionInstallerVerified:true,realUserSettingsChanged:false,installedProgramsReplaced:false};
 await fs.writeFile(path.join(isolatedDirectory,'installer-verified.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
})().catch(e=>{console.error(e);process.exitCode=1;});
