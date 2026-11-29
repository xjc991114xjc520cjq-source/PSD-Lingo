const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createAuditProvider}=require('../services/agent-audit-provider.cjs');
const schema={type:'object',additionalProperties:false,properties:{passed:{type:'boolean'}},required:['passed']};
const request=(prompt='Approved text and full final JPG')=>({taskName:'design_page_audit',prompt,sharedInstructions:'All complete design skills',outputSchema:schema,images:['data:image/jpeg;base64,RklOQUw='],validateAnswer:answer=>assert.equal(typeof JSON.parse(answer).passed,'boolean')});
async function fixture(t,script){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'isolated-audit-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const starts=[],turns=[],hooks=[],apps=[];
 const options={directory,settings:()=>({get:async()=>({executable:'C:/codex.exe',localModel:'selected-model'})}),validate:async()=>{},env:async()=>({Path:'fixture'}),prepareProject:async(_,p)=>p,createSession:o=>{hooks.push(o);const id='audit-'+hooks.length,app={queue:Promise.resolve(),closed:false,initialize:async()=>{},close(){if(!this.closed){this.closed=true;o.onEvent('transport/closed',{error:Error('closed')});}},request:async(method,p)=>{if(method==='config/read')return {config:{mcp_servers:{untrusted:{}}}};if(method==='thread/start'){starts.push(p);return {thread:{id,projectId:p.projectId}};}if(method==='turn/start'){turns.push(p);queueMicrotask(async()=>{try{if(script)await script({o,p,id,app});else{o.onEvent('thread/tokenUsage/updated',{threadId:id,tokenUsage:{total:{inputTokens:100,cachedInputTokens:60,outputTokens:10}}});o.onEvent('item/completed',{threadId:id,item:{type:'agentMessage',text:'{"passed":true}'}});o.onEvent('turn/completed',{threadId:id,turn:{id:'turn',status:'completed'}});}}catch(error){o.onEvent('transport/closed',{error});}});return {turn:{id:'turn'}};}throw Error(method);}};apps.push(app);return app;}};
 const task={id:'old-task',executionScope:'original-scope',revision:1,model:'user-selected',codexProject:{key:'project',projectId:'p',directory:'C:/project'},history:[{text:'MAKER HISTORY MUST NEVER CROSS'}],nativeSession:{threadId:'maker-thread',usage:{inputTokens:800}},controller:new AbortController()};
 return {options,task,starts,turns,hooks,apps,directory,provider:createAuditProvider(options)};
}
test('each distinct audit batch has a fresh read-only same-model thread without maker context/tools',async t=>{
 const f=await fixture(t);await f.provider.run(f.task,request());await f.provider.run(f.task,request('Other approved page'));
 assert.equal(f.starts.length,2);assert.notEqual(f.turns[0].threadId,f.turns[1].threadId);
 for(const s of f.starts){assert.equal(s.model,'user-selected');assert.deepEqual(s.dynamicTools,[]);assert.deepEqual(s.selectedCapabilityRoots,[]);assert.equal(s.approvalPolicy,'never');assert.equal(s.sandbox,'read-only');assert.equal(s.config['mcp_servers.untrusted.enabled'],false);assert.equal(s.config['features.shell_tool'],false);assert.equal(s.projectId,'p');}
 for(const p of f.turns){assert.equal(p.effort,'high');assert.equal(p.model,'user-selected');assert.deepEqual(p.outputSchema,schema);assert.equal(p.input[1].url,request().images[0]);assert.ok(p.input[0].text.includes('All complete design skills'));assert.ok(!JSON.stringify(p).includes('MAKER HISTORY'));}
 assert.equal(f.task.performance.inputTokens,200);assert.equal(f.task.nativeSession.usage.inputTokens,800);assert.equal(f.task.nativeSession.threadId,'maker-thread');assert.ok(f.apps.every(a=>a.closed));
});
test('private signed result recovers across task directories under same owner, full scope invalidates',async t=>{
 const f=await fixture(t);await f.provider.run(f.task,request());const p=createAuditProvider(f.options),task={...f.task,id:'new-continuation-task'};await p.run(task,request());assert.equal(f.starts.length,1);assert.equal(task.performance.isolatedAudit.cacheHits,1);
 const recovered={...f.task,id:'recovered-after-restart',performance:{}};await p.run(recovered,request());assert.equal(recovered.performance.inputTokens,100);await p.run(recovered,request());assert.equal(recovered.performance.inputTokens,100);
 for(const change of [{executionScope:'new-scope'},{model:'new-model'},{revision:2}])await p.run({...f.task,...change},request());assert.equal(f.starts.length,4);
 const owner=require('node:crypto').createHash('sha256').update(f.task.executionScope).digest('hex');const full=path.join(f.directory,owner,f.task.performance.isolatedAudit.batches[0].key+'.json'),r=JSON.parse(await fs.readFile(full,'utf8'));r.value.answer='{"passed":false}';await fs.writeFile(full,JSON.stringify(r));
 await assert.rejects(p.run(f.task,request()),/回执校验/);
});
test('revision/cancel boundaries reject in-flight verdict and permit no stale completed receipt',async t=>{
 const f=await fixture(t,async({o,id})=>{f.task.revision++;o.onEvent('item/completed',{threadId:id,item:{type:'agentMessage',text:'{"passed":true}'}});o.onEvent('turn/completed',{threadId:id,turn:{id:'turn',status:'completed'}});});await assert.rejects(f.provider.run(f.task,request()),/范围已变化/);assert.ok(f.apps[0].closed);assert.equal(f.task.performance.isolatedAudit.batches[0].status,'failed');
 const g=await fixture(t,async()=>g.task.controller.abort());await assert.rejects(g.provider.run(g.task,request()),/abort|中断/i);assert.equal(g.task.performance.isolatedAudit.batches[0].status,'interrupted');
});
test('unexpected tool/approval requests fail the audit rather than granting authority',async t=>{
 const f=await fixture(t,async({o,id})=>{await assert.rejects(o.onRequest('item/tool/call',{threadId:id,tool:'software_operations'}),/没有制作/);o.onEvent('item/completed',{threadId:id,item:{type:'agentMessage',text:'{"passed":true}'}});o.onEvent('turn/completed',{threadId:id,turn:{id:'turn',status:'completed'}});});await assert.rejects(f.provider.run(f.task,request()),/没有制作/);
});
test('schema correction stays in its own bounded batch and native usage never regresses',async t=>{
 let n=0;const f=await fixture(t,async({o,id})=>{for(const v of [100,50,100,150])o.onEvent('thread/tokenUsage/updated',{threadId:id,tokenUsage:{total:{inputTokens:v,cachedInputTokens:0,outputTokens:10}}});o.onEvent('item/completed',{threadId:id,item:{type:'agentMessage',text:n++?' {"passed":true}':'{}'}});o.onEvent('turn/completed',{threadId:id,turn:{id:'turn',status:'completed'}});});await f.provider.run(f.task,request());assert.equal(f.starts.length,1);assert.equal(f.turns.length,2);assert.equal(f.task.performance.inputTokens,150);assert.equal(f.task.nativeSession.usage.inputTokens,800);assert.equal(f.task.performance.isolatedAudit.batches[0].corrections,1);
});
test('non-audit analyses, empty evidence and over-six-page requests never open a session',async t=>{
 const f=await fixture(t);await assert.rejects(f.provider.run(f.task,{...request(),taskName:'design_layout'}),/只接受/);await assert.rejects(f.provider.run(f.task,{...request(),images:[]}),/完整图像/);await assert.rejects(f.provider.run(f.task,{...request(),taskName:'design_page_audit_batch',outputSchema:{properties:Object.fromEntries(Array.from({length:7},(_,i)=>['page'+i,schema]))}}),/1至6页/);assert.equal(f.starts.length,0);
});

test('explicit fresh review bypasses exact private verdict cache without dropping original scope',async t=>{const f=await fixture(t);await f.provider.run(f.task,request());await f.provider.run(f.task,request(),{forceReview:true});assert.equal(f.starts.length,2);assert.equal(f.task.performance.inputTokens,200);});

test('audit connection failures retain exact lifecycle stage and always close only their own session',async t=>{
 for(const phase of ['config-read','project-prepare','thread-start','audit-turn']){
  const f=await fixture(t),original=f.options.createSession;let closed=0;
  f.options.createSession=o=>{const app=original(o),request=app.request,close=app.close;app.close=function(){closed++;return close.call(this);};app.request=async(m,p)=>{if(m===({'config-read':'config/read','thread-start':'thread/start','audit-turn':'turn/start'}[phase]))throw Object.assign(Error('connection closed'),{code:'CODEX_PROCESS_EXIT'});return request(m,p);};return app;};
  if(phase==='project-prepare')f.options.prepareProject=async()=>{throw Object.assign(Error('connection closed'),{code:'CODEX_PROCESS_EXIT'});};
  const p=createAuditProvider(f.options);await assert.rejects(p.run(f.task,request()),e=>e.nativePhase==='audit-'+phase&&e.code==='CODEX_PROCESS_EXIT');
  assert.equal(closed,1);assert(f.apps.every(a=>a.closed));assert.equal(f.task.nativeSession.threadId,'maker-thread');assert.equal(f.task.nativeSession.usage.inputTokens,800);assert.equal(f.task.performance.isolatedAudit.batches[0].failurePhase,phase);
  const details=require('../services/operation-error.cjs').errorDetails({nativePhase:'audit-'+phase,code:'CODEX_PROCESS_EXIT'});assert.equal(details.nativePhase,'audit-'+phase);assert.equal(details.errorCode,'CODEX_PROCESS_EXIT');
 }
});
