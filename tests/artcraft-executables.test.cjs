'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),vm=require('node:vm');
const {executableFor}=require('../services/artcraft/executables.cjs');
test('explicit source trial paths affect only the selected Craft engine and keep official defaults',()=>{
 const photo=path.resolve('work/trial/photocraft-cli.exe'),vector=path.resolve('work/trial/vectorcraft-cli.exe'),env={SPARKIT_PHOTOCRAFT_EXE:photo};
 assert.equal(executableFor('photocraft',{env}),photo);assert.equal(executableFor('vectorcraft',{env}),path.normalize('D:/ArtCraft/VectorCraft/vectorcraft-cli.exe'));
 assert.equal(executableFor('photocraft',{env,executables:{photocraft:vector}}),vector);assert.equal(executableFor('vectorcraft',{env:{ARTCRAFT_HOME:path.resolve('work/local')}}),path.resolve('work/local/VectorCraft/vectorcraft-cli.exe'));
 for(const file of ['relative.exe',photo+'\n',photo.replace(/\.exe$/,'.js')])assert.throws(()=>executableFor('photocraft',{env:{SPARKIT_PHOTOCRAFT_EXE:file}}),/绝对 EXE/);
 assert.throws(()=>executableFor('unknown',{env:{}}),/未知/);
});
test('actual settings handler checks the same explicit programs the workflow will execute before saving backend',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'craft-engine-settings-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const env={SPARKIT_PHOTOCRAFT_EXE:path.join(directory,'photo.exe'),SPARKIT_VECTORCRAFT_EXE:path.join(directory,'vector.exe')};await fs.writeFile(env.SPARKIT_PHOTOCRAFT_EXE,'fixture');
 let saved=0;const context={engineExecutables:{},codexAbort:null,psBusy:false,batchBusy:false,agentIntegration:{active:()=>false},safeOperation:(_name,fn)=>fn,ipcMain:{handle:(_name,fn)=>context.handler=fn},fs,backendSettings:{save:async value=>{saved++;return value}},require:p=>p.endsWith('/executables.cjs')?{executableFor:kind=>executableFor(kind,{env})}:require('../services/artcraft/settings.cjs')};
 const main=await fs.readFile(require.resolve('../main.cjs'),'utf8'),start=main.indexOf("ipcMain.handle('save-backend-settings',"),end=main.indexOf('\nlet craftWorkflow;',start);vm.runInNewContext(main.slice(start,end),context);
 await assert.rejects(context.handler({backend:'artcraft'}),/VectorCraft/);assert.equal(saved,0);
 await fs.writeFile(env.SPARKIT_VECTORCRAFT_EXE,'fixture');await context.handler({backend:'artcraft'});assert.equal(context.backendSelection,'artcraft');assert.equal(saved,1);
 await context.handler({backend:'adobe'});assert.equal(context.backendSelection,'adobe');assert.equal(saved,2);
});
