const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const {EngineSession}=require('../services/artcraft/session.cjs');
function harness(kind='photocraft',reply){
 const calls=[],child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};
 child.stdin=new Writable({write(data,_,done){const call=JSON.parse(String(data));calls.push(call);if(call.id){const response=reply?.(call)||{id:call.id,ok:true,result:{}};queueMicrotask(()=>child.stdout.write(JSON.stringify(response)+'\n'));}done();}});
 const session=new EngineSession({kind,executable:'test-engine.exe',writeRoot:'C:/isolated',spawnProcess:()=>child});
 return {session,calls};
}
test('Photo open carries high-memory permission for source and saved child; caller fields stay unchanged',async()=>{
 const {session,calls}=harness();try{const params={path:'C:/source.psb'};await session.request('doc.open',params);await session.request('doc.open',{path:'C:/child.psb'});assert.deepEqual(params,{path:'C:/source.psb'});assert.equal(calls.length,2);for(const call of calls)assert.equal(call.params.approveHighMemory,true);}finally{session.close();}
});
test('Native hard memory refusal remains a single rejected open; never retries around the budget',async()=>{
 const message={id:1,ok:false,error:'PSD import exceeds hard memory budget',required:12*2**30,hardLimit:8*2**30};
 const {session,calls}=harness('photocraft',()=>message);try{await assert.rejects(session.request('doc.open',{path:'C:/large.psb'}),e=>{assert.equal(e.details.hardLimit,8*2**30);assert.equal(e.details.required,12*2**30);return /hard memory budget/.test(e.message)});assert.equal(calls.length,1);}finally{session.close();}
});
test('actual JSONL doc.open refusal gains bounded admission diagnostics, with no retry or altered safety budget',async()=>{
 const error='PSD import needs an estimated 12880127008 bytes of pixel memory; limit is 2935910400 bytes. About 3.2 GiB of memory is free. Close other apps and try again';
 const {session,calls}=harness('photocraft',call=>({id:call.id,ok:false,error,availableRam:3435973836}));
 try{await assert.rejects(session.request('doc.open',{path:'C:/large.psb'}),e=>{
  assert.equal(e.code,'ARTCRAFT_MEMORY_BUDGET');assert.equal(e.resourceMemory.budgetBytes,2935910400);assert.equal(e.resourceMemory.availablePhysicalBytes,undefined);assert.equal(e.details.error,error);return true;
 });assert.equal(calls.length,1);assert.deepEqual(calls[0].params,{path:'C:/large.psb',approveHighMemory:true});}finally{session.close();}
});
test('zero native safety budget is a valid resource refusal and never causes a second open',async()=>{
 const error='PSD import needs an estimated 1048576 bytes of pixel memory; limit is 0 bytes. About 0 B of memory is free. Close other apps and try again';
 const {session,calls}=harness('photocraft',call=>({id:call.id,ok:false,error,resourceMemory:{estimatedBytes:1048576,budgetBytes:0,measurement:'engine-admission',limitingResource:'unknown',measuredFreeBytes:0}}));
 try{await assert.rejects(session.request('doc.open',{path:'C:/source.psb'}),e=>{
  assert.equal(e.code,'ARTCRAFT_MEMORY_BUDGET');assert.equal(e.resourceMemory.budgetBytes,0);assert.equal(e.resourceMemory.measuredFreeBytes,0);assert.equal(e.details.resourceMemory.budgetBytes,0);assert.match(e.message,/0.0 GiB/);return true;
 });assert.equal(calls.length,1);}finally{session.close();}
});
test('Photo non-open methods retain exact arguments and receive no memory permission',async()=>{
 const {session,calls}=harness();try{await session.request('doc.inspect',{});await session.execute('layer.smartObjects.editContents',{layer:7});assert.deepEqual(calls.map(c=>c.params),[{}, {command:'layer.smartObjects.editContents',params:{layer:7}}]);}finally{session.close();}
});
test('Vector native document-open and initialization receive no Photo memory flags',async()=>{
 const {session,calls}=harness('vectorcraft');try{await session.execute('document.open',{path:'C:/source.ai'});assert.equal(calls.find(c=>c.method==='tools/call').params.arguments.params.approveHighMemory,undefined);assert.ok(calls.every(c=>!Object.hasOwn(c.params,'approveHighMemory')));}finally{session.close();}
});
