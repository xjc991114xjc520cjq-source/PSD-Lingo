const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createLateResults}=require('../services/agent-late-results.cjs'),{createNativeResultContext}=require('../services/agent-result-context.cjs');
test('late output persists to captured old record, restores within lineage and never completes or repeats production',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'late-result-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const saved=[];
 const store=createLateResults({directory,saveTask:async(id,task)=>saved.push({id,taskId:task.id})});
 const old={id:crypto.randomUUID(),history:[],status:'failed'},result={id:crypto.randomUUID(),taskId:old.id,tool:'export_files',ok:true,value:{saved:1,failed:0,qualityPassed:true,output:'副本.jpg'}};
 const receipt=await store.save(old,result,'original-record');await store.flush();assert.deepEqual(saved,[{id:'original-record',taskId:old.id}]);assert.equal(old.status,'failed');
 const resumed={id:crypto.randomUUID(),executionScope:old.id,history:[],status:'paused'};await store.load(resumed);await store.load(resumed);assert.equal(resumed.history.length,1);assert.equal(resumed.status,'paused');
 const context=createNativeResultContext({directory:path.join(directory,'agent-context',resumed.id),task:resumed});assert.deepEqual(JSON.parse((await context.read({reference:receipt.reference})).text),result);
 const alien={id:crypto.randomUUID(),history:[]};await store.load(alien);assert.equal(alien.history.length,0);await assert.rejects(createNativeResultContext({directory:path.join(directory,'agent-context',alien.id),task:alien}).read({reference:receipt.reference}),/不属于/);
 await assert.rejects(store.save(alien,result,'new-record'),/原任务身份/);
 const file=path.join(directory,'agent-rpc-results',result.id+'.json');await fs.writeFile(file,JSON.stringify({...receipt,tool:'preview'}));await assert.rejects(store.load({...resumed,history:[]}),/身份/);
});
test('corrupted stored result cannot be restored as a trustworthy receipt',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'late-tamper-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const task={id:crypto.randomUUID(),history:[]};
 const store=createLateResults({directory}),r=await store.save(task,{id:crypto.randomUUID(),taskId:task.id,tool:'preview',value:{saved:1}});
 const [scope,digest]=r.reference.split(':');await fs.writeFile(path.join(directory,'agent-context','result-context',scope,digest+'.json'),'{}');await assert.rejects(store.load({...task,history:[]}),/摘要/);
});
