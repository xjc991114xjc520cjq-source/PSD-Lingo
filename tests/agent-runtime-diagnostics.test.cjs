const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {AgentTask}=require('../services/agent-task.cjs');
const {createAgentDiagnostics,createDiagnosticCloud}=require('../services/diagnostic-cloud.cjs');
const tick=()=>new Promise(r=>setImmediate(r));
const complete={kind:'complete',message:'done',tool:'',arguments:'{}',questions:[]};

test('outer initialization failure reaches durable scrubbed cloud queue once per failure, without software retry',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'assistant-runtime-diagnostic-'));let calls=0,writes=0,online=false,uploaded=[];
 const options={directory,version:'test',ready:()=>online,upload:async rows=>{uploaded.push(...rows);return {accepted:rows.map(r=>r.id)};}};
 let cloud=createDiagnosticCloud(options);const report=createAgentDiagnostics(input=>cloud.record(input));
 const a=new AgentTask({notify:report,think:async t=>{calls++;t.phase='Codex initialize';throw Object.assign(Error('connection closed\nC:/Users/Private/config.json\nBearer private-secret-value'),{code:'CODEX_PROCESS_EXIT',nativePhase:'initialize',env:{token:'private'},prompt:'PRIVATE REQUEST'});},execute:async()=>{writes++;}});
 try{
  a.start({request:'PRIVATE REQUEST'});await a.runPromise;a.emit();a.emit();await tick();
  assert.equal(calls,1);assert.equal(writes,0);assert.equal(a.current.status,'failed');assert.equal(a.current.history.filter(h=>h.type==='assistant_error').length,1);
  assert.equal((await cloud.status()).pending,1);await cloud.close();cloud=createDiagnosticCloud(options);online=true;await cloud.flush();
  assert.equal(uploaded.length,1);const row=uploaded[0];assert.equal(row.kind,'assistant-runtime');assert.equal(row.phase,'Codex initialize');assert.equal(row.nativePhase,'initialize');assert.equal(row.code,'CODEX_PROCESS_EXIT');assert.equal(row.taskId,a.current.id);assert.equal(row.count,1);
  assert(!JSON.stringify(row).includes('Private'));assert(!JSON.stringify(row).includes('private-secret-value'));assert(!JSON.stringify(row).includes('PRIVATE REQUEST'));
 }finally{await cloud.close();await fs.rm(directory,{recursive:true,force:true});}
});

test('uncertain software operation reports outer failure without converting it to a repeatable tool failure',async()=>{
 const rows=[];let writes=0;const a=new AgentTask({notify:createAgentDiagnostics(r=>rows.push(r)),think:async()=>({kind:'tool',message:'export',tool:'export_files',arguments:'{}',questions:[]}),execute:async()=>{writes++;throw Object.assign(Error('result unknown'),{uncertain:true,code:'RPC_UNCERTAIN'});}});
 a.start({request:'export'});await a.runPromise;await tick();assert.equal(writes,1);assert.equal(rows.length,1);assert.equal(rows[0].uncertain,true);assert.equal(rows[0].code,'RPC_UNCERTAIN');assert(!a.current.history.some(h=>h.type==='tool_error'));
});

test('handled tool failure and failed summary do not produce duplicate runtime reports',async()=>{
 const rows=[];let turn=0;const a=new AgentTask({notify:createAgentDiagnostics(r=>rows.push(r)),think:async()=>turn++?complete:{kind:'tool',message:'preview',tool:'preview',arguments:'{}',questions:[]},execute:async()=>{throw Error('preview failed');}});
 a.start({request:'preview'});await a.runPromise;a.emit();await tick();assert.equal(a.current.status,'failed');assert.equal(rows.length,1);assert.equal(rows[0].kind,'assistant-tool');assert(!a.current.history.some(h=>h.type==='assistant_error'));
});

test('pause and user stop do not report an outer crash',async()=>{
 const rows=[];let entered;const ready=new Promise(r=>entered=r);const a=new AgentTask({notify:createAgentDiagnostics(r=>rows.push(r)),think:async(t,{signal})=>{entered();await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));}});
 a.start({request:'wait'});await ready;a.pause();a.stop();await a.runPromise;await tick();assert.equal(a.current.status,'stopped');assert.equal(rows.length,0);
});

test('same-task followup reports a new real failure while repeated failed publications stay deduplicated',async()=>{
 const rows=[];const a=new AgentTask({notify:createAgentDiagnostics(r=>rows.push(r)),think:async()=>{throw Error('closed');}});
 a.start({request:'run'});await a.runPromise;a.emit();await tick();assert.equal(rows.length,1);a.followUp('continue');await a.runPromise;a.emit();await tick();assert.equal(rows.length,2);assert.equal(a.current.history.filter(h=>h.type==='assistant_error').length,2);
});

test('synchronous or asynchronous diagnostics failure cannot block task settlement',async()=>{
 for(const record of [()=>{throw Error('disk unavailable');},async()=>{throw Error('offline');}]){const a=new AgentTask({notify:createAgentDiagnostics(record),think:async()=>{throw Error('closed');}});a.start({request:'run'});await a.runPromise;await tick();assert.equal(a.current.status,'failed');assert.equal(a.executing,false);assert.equal(a.current.error,'closed');}
});
