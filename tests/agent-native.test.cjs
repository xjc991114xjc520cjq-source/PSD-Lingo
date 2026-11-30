const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const {AnalysisExchange}=require('../services/agent-analysis-exchange.cjs'),{CodexAppSession}=require('../services/codex-app-session.cjs');
const {thinkNative,closeNativeTask}=require('../services/agent-native-provider.cjs'),{AgentTask}=require('../services/agent-task.cjs'),{runStructuredTask}=require('../services/ai-match.cjs');
const tick=()=>new Promise(r=>setImmediate(r));
const complete={kind:'complete',message:'Fixture checked',tool:'',arguments:'{}',questions:[]};
async function fixture(t,script,execute,nativeOptions={}){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'native-task-'));let session,starts=0,resumes=0,tools=0,steers=0;
 const a=new AgentTask({directory,execute:execute||(async()=>({checked:true})),think:(task,deps)=>thinkNative(task,deps,{directory:directory+'/context',settings:{get:async()=>({mode:'local',executable:'C:/codex.exe',localModel:'selected-local'})},env:{Path:'test',OPENAI_API_KEY:'must-not-use'},validate:async()=>{},createSession:options=>{starts++;let threadId='thread-'+starts;session={closed:false,queue:Promise.resolve(),initialize:async()=>{},close(){this.closed=true;options.onEvent('transport/closed',{error:Error('closed')});},request:async(method,params)=>{if(method==='config/read')return {config:{mcp_servers:{unrelated:{}}}};if(method==='thread/start'){assert.equal(params.model,task.model||'selected-local');assert.equal(params.config['mcp_servers.unrelated.enabled'],false);assert.equal(params.allowProviderModelFallback,false);assert.equal(params.dynamicTools.length,3);return {thread:{id:threadId}};}if(method==='thread/resume'){resumes++;if(nativeOptions.resumeError)throw Error(nativeOptions.resumeError);threadId=params.threadId;return {thread:{id:threadId}};}if(method==='turn/start'){assert.equal(params.effort,'high');queueMicrotask(async()=>{try{const call=async(tool,args)=>{tools++;const p={threadId,turnId:'turn',tool,arguments:args},r=await options.onRequest('item/tool/call',p);options.onResponse?.('item/tool/call',p,r);return r;};await script({call,task,deps,params,options});if(!session.closed){options.onEvent('thread/tokenUsage/updated',{threadId,tokenUsage:{total:{inputTokens:100,cachedInputTokens:60,outputTokens:10}}});options.onEvent('item/completed',{threadId,item:{type:'agentMessage',text:JSON.stringify(complete)}});options.onEvent('turn/completed',{threadId,turn:{id:'turn',status:'completed'}});}}catch(error){options.onEvent('transport/closed',{error});}});return {turn:{id:'turn'}};}if(method==='turn/steer'){steers++;assert.equal(params.expectedTurnId,'turn');assert.ok(params.input.some(i=>i.type==='image')||params.input[0].text.startsWith('软件分析完整资料'));session.lastText=params.input[0].text;session.lastImages=params.input.filter(i=>i.type==='image').map(i=>i.url);return {turnId:'turn'};}if(method==='turn/interrupt')return {};throw Error(method);}};return session;},...nativeOptions})});
 t.after(async()=>{closeNativeTask(a.current);await a.pending;await fs.rm(directory,{recursive:true,force:true});});return {a,directory,get sessionClosed(){return session?.closed;},get starts(){return starts;},get resumes(){return resumes;},get tools(){return tools;},get steers(){return steers;},get lastText(){return session.lastText;},get lastImages(){return session.lastImages;}};}

const ops=(tool,args={})=>({operations:[{tool,arguments:JSON.stringify(args),message:tool}]});

test('native cumulative usage stays monotonic across regressed events and real thread resume',async t=>{
 let turns=0;const f=await fixture(t,async({task,options})=>{const emit=(i,c,o)=>options.onEvent('thread/tokenUsage/updated',{threadId:task.nativeSession.threadId,tokenUsage:{total:{inputTokens:i,cachedInputTokens:c,outputTokens:o}}});if(!turns++){emit(100,90,10);emit(50,40,5);emit(100,90,10);emit(150,130,15);}else{assert.equal(task.nativeSession.usage.inputTokens,150);emit(150,130,15);emit(200,180,20);}});
 f.a.start({request:'Measure usage'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.performance.inputTokens,150);closeNativeTask(f.a.current);f.a.followUp('Continue');await f.a.runPromise;assert.equal(f.a.current.status,'completed');assert.equal(f.a.current.performance.inputTokens,200);assert.equal(f.a.current.performance.cachedInputTokens,180);assert.equal(f.a.current.performance.outputTokens,20);assert.equal(f.a.current.nativeSession.usage.inputTokens,200);assert.equal(f.a.current.performance.nativeTurnTiming.turns,2);
});

test('structured native geometry errors keep actual approved boxes and do not authorize retries',async t=>{
 const geometryIssues=[{role:'gift-caption',coordinateSpace:'object-document',objectId:'caption',actualBox:[0,0,100,20],approvedBox:[0,0,90,20]}];
 const f=await fixture(t,async({call})=>{const r=await call('software_operations',ops('preview',{fileIndex:0}));assert.equal(r.success,false);const data=JSON.parse(r.contentItems[0].text).items[0].result;assert.deepEqual(data.geometryIssues,geometryIssues);assert.equal(data.secret,undefined);},async()=>{throw Object.assign(Error('Outside approved box'),{code:'GEOMETRY_BOUNDS',geometryIssues,secret:'private'});});
 f.a.start({request:'Preserve approved region'});await f.a.runPromise;assert.equal(f.a.current.status,'failed');assert.deepEqual(f.a.current.history.find(h=>h.type==='tool_error').geometryIssues,geometryIssues);
});

test('shared analysis instructions survive actual resume, resend on fallback, and new IDs are delivered',async t=>{
 for(const fallback of [false,true]){
  let turn=0;const observed=[];
  const f=await fixture(t,async({call,params})=>{assert.equal(params.input[0].text.includes('结果引用协议'),!turn||fallback);for(let i=0;i<(turn?2:1);i++){const r=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text);observed.push(r.analysisRequired.sharedInstructions);await call('submit_analysis',{analysisId:r.analysisRequired.id,answer:'{}'});}turn++;},async(_tool,_args,{task})=>{await task.analysisExchange.ask({prompt:'Whole current page',sharedInstructions:observed.length===2?'New complete skill':'Complete skill',outputSchema:{type:'object'},images:[]});return {accepted:true};},fallback?{resumeError:'thread gone'}:{});
  f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;closeNativeTask(f.a.current);f.a.followUp('Continue');await f.a.runPromise;
  assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(observed[0].text,'Complete skill');assert.equal(observed[1].alreadyProvided,!fallback?true:undefined);assert.equal(observed[2].text,'New complete skill');
 }
});

test('unflushed analysis tool response never marks shared instructions delivered',async t=>{
 const observed=[];const f=await fixture(t,async({call,options,task})=>{const p={threadId:task.nativeSession.threadId,turnId:'turn',tool:'software_operations',arguments:ops('design_layout')};const first=await options.onRequest('item/tool/call',p);observed.push(JSON.parse(first.contentItems[0].text).analysisRequired);await call('submit_analysis',{analysisId:observed[0].id,answer:'{}'});const r=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text);observed.push(r.analysisRequired);await call('submit_analysis',{analysisId:r.analysisRequired.id,answer:'{}'});},async(_t,_a,{task})=>{await task.analysisExchange.ask({prompt:'Complete request',sharedInstructions:'Still needs delivery',outputSchema:{type:'object'}});return {accepted:true};});
 f.a.start({request:'Keep complete context'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(observed[1].sharedInstructions.text,'Still needs delivery');
});

test('missing persisted native thread falls back to exact ledger without dropping previous results',async t=>{
 let turns=0;const f=await fixture(t,async({call,params})=>{if(turns++===0)await call('software_operations',ops('workspace'));else{assert.match(params.input[0].text,/retained analysis data/);assert.match(params.input[0].text,/Original requirement/);}},async()=>({analysis:'retained analysis data'}),{resumeError:'no rollout found'});
 f.a.start({request:'Original requirement'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;closeNativeTask(f.a.current);f.a.followUp('Continue');await f.a.runPromise;assert.equal(f.a.current.status,'completed');assert.equal(f.resumes,1);assert.ok(f.a.current.history.some(h=>h.type==='native_session_fallback'));
});

test('closed transport resumes persisted native thread and sends only new events',async t=>{
 let turns=0;
 const f=await fixture(t,async({call,params})=>{if(turns++===0)await call('software_operations',ops('workspace'));else{assert.match(params.input[0].text,/新的要求/);assert.ok(!params.input[0].text.includes('已交付的庞大结构'));}},async()=>({structure:'已交付的庞大结构'}));
 f.a.start({request:'Original scope'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;const receipt=structuredClone(f.a.public().nativeSession);assert.ok(receipt.threadId);assert.ok(receipt.cursor>0);closeNativeTask(f.a.current);f.a.followUp('新的要求：继续剩余工作');await f.a.runPromise;
 assert.equal(f.resumes,1);assert.equal(f.a.current.nativeSession.threadId,receipt.threadId);assert.equal(f.a.current.status,'completed',f.a.current.error);assert.ok(f.a.current.history.some(h=>h.type==='native_session_resumed'));
});

test('pause retains native analysis, exact pending question and batched operations in one session',async t=>{
 let entered,release;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);let writes=0;
 const f=await fixture(t,async({call})=>{await call('software_operations',{operations:[...ops('workspace').operations,...ops('attachments').operations]});},async tool=>{if(tool==='workspace'){entered();await hold;}else writes++;return {checked:true};});
 f.a.start({request:'Pause safely'});f.a.current.history.push({type:'fixture'});await ready;f.a.pause();release();await tick();await tick();assert.equal(writes,0);assert.equal(f.starts,1);assert.equal(f.a.current.status,'paused');f.a.resume();await f.a.runPromise;assert.equal(writes,1);assert.equal(f.starts,1);assert.equal(f.a.current.status,'completed');
});

test('pause while awaiting image analysis keeps candidate operation and original analysis id',async t=>{
 let entered,proceed;const ready=new Promise(r=>entered=r),hold=new Promise(r=>proceed=r);let runs=0,applied=0;
 const f=await fixture(t,async({call})=>{const r=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text);entered();await hold;await call('submit_analysis',{analysisId:r.analysisRequired.id,answer:'{}'});},async(_tool,_args,{task})=>{runs++;await task.analysisExchange.ask({prompt:'Keep measured candidate'});applied++;return {accepted:true};});
 f.a.start({request:'Pause image analysis'});f.a.current.history.push({type:'fixture'});await ready;f.a.pause();proceed();await tick();assert.equal(applied,0);f.a.resume();await f.a.runPromise;assert.equal(runs,1);assert.equal(applied,1);assert.equal(f.starts,1);assert.equal(f.a.current.status,'completed');
});

test('restored large history can preview and export through native tools without replaying confirmed edits',async t=>{
 const history=[{type:'user_supplement',text:'Keep all approved prices'},{type:'user_answer',answers:{scope:'Nine boards'}},{type:'tool_start',tool:'configure_product_template',args:{fileIndex:0}},{type:'tool_result',tool:'configure_product_template',result:{changed:true,fileIndex:0}},{type:'tool_start',tool:'preview',args:{fileIndex:0}},{type:'tool_error',tool:'preview',error:'Old progress write error'},{type:'tool_result',tool:'workspace',result:{retainedPlan:'x'.repeat(740000)}}];const executed=[];
 const f=await fixture(t,async({call,params})=>{assert.ok(params.input[0].text.includes('Keep all approved prices'));assert.ok(params.input[0].text.includes('Nine boards'));assert.ok(params.input[0].text.length<100000);const marker=JSON.parse(params.input[0].text.split('任务状态（数据）：')[1].split('\n软件流程学习规则')[0]).history.find(h=>h.tool==='workspace').result.retainedPlan;const page=JSON.parse((await call('read_result',{reference:marker.resultReference,jsonPointer:marker.jsonPointer,offset:739990})).contentItems[0].text);assert.equal(page.complete,true);assert.equal(page.text,'x'.repeat(11)+'"');assert.equal((await call('software_operations',ops('preview',{fileIndex:0}))).success,true);assert.equal((await call('software_operations',ops('export_files'))).success,true);},async tool=>{executed.push(tool);return tool==='export_files'?{saved:1,failed:0,qualityPassed:true}:{fileIndex:0};});
 f.a.restoreContinuation({id:'large-old',mode:'local',status:'failed',request:'Finish existing plan',history,step:119,runSteps:120,files:[]});f.a.followUp('Continue remaining work');await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.deepEqual(executed,['preview','export_files']);assert.equal(f.a.current.runSteps,2);assert.equal(f.a.current.history.filter(h=>h.type==='tool_error').length,1);assert.equal(history.length,7);
});

test('large analysis answer is retained and applied after large history',async t=>{
 const answer=JSON.stringify({evidence:'a'.repeat(660000)});let applied=false;
 const f=await fixture(t,async({call})=>{const r=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text);assert.equal((await call('submit_analysis',{analysisId:r.analysisRequired.id,answer})).success,true);},async(tool,args,{task})=>{const raw=await task.analysisExchange.ask({prompt:'Complete original analysis',outputSchema:{}});assert.equal(raw,answer);applied=true;return {checked:true};});f.a.start({request:'Keep analysis'});f.a.current.history.push({type:'user_supplement',text:'b'.repeat(660000)});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(applied,true);assert.equal(f.a.current.history.find(h=>h.type==='analysis_answer').answer,answer);
});

test('native operation checkpoint pauses without discarding its session and resumes without replay',async t=>{
 let executed=0;const f=await fixture(t,async({call})=>{for(let i=0;i<121;i++)await call('software_operations',ops('workspace'));},async()=>{executed++;return {checked:true};});f.a.start({request:'Preserve original work'});f.a.current.history.push({type:'fixture'});
 let timer;try{await new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('Checkpoint was not reached after durable result writes')),10000);f.a.notify=state=>{if(state.status==='paused')resolve();};if(f.a.current.status==='paused')resolve();});}finally{clearTimeout(timer);}assert.equal(f.a.current.status,'paused');assert.equal(executed,120);assert.equal(f.starts,1);const count=f.a.current.history.length;f.a.resume();await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(executed,121);assert.equal(f.starts,1);assert.equal(f.a.current.runSteps,1);assert.ok(f.a.current.history.length>count);assert.ok(f.a.current.history.some(h=>h.type==='operation_budget_checkpoint'));
});

test('large analysis reaches native input intact once, keeping tool receipt small and the same turn',async t=>{
 const prompt='Approved context '+ '完整设计证据'.repeat(9000)+' END-OF-CONTEXT';let executions=0;
 const f=await fixture(t,async({call,options,task})=>{
  // Observe the actual app-server steer payload, before answering the tool.
  const r=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text);
  assert.ok(r.analysisRequired.contextDelivery);assert.equal(r.analysisRequired.prompt,undefined);assert.ok(JSON.stringify(r).length<4000);
  assert.equal(task.analysisExchange.pending.request.prompt,prompt);
  const result=await call('submit_analysis',{analysisId:r.analysisRequired.id,answer:'{}'});assert.equal(JSON.parse(result.contentItems[0].text).operationResult.accepted,1);
 },async(_tool,_args,{task})=>{executions++;await runStructuredTask({}, {mode:'local'},{outputSchema:{type:'object'},buildPrompt:()=>prompt,localAnalysis:r=>task.analysisExchange.ask(r),parseOutput:JSON.parse});return {accepted:1};});
 // Use the fixture's normal transport; its steer captures/validates text-only delivery.
 f.a.start({request:'Preserve original task'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;
 assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(executions,1);assert.equal(f.steers,1);assert.equal(f.starts,1);assert.equal(f.a.current.performance.nativeTurns,1);const delivered=f.lastText.split('\n')[1];assert.equal(JSON.parse(delivered).analysisRequired.prompt,prompt);
});

test('terminal analysis failure records the final reason and releases the stale analysis gate',async t=>{
 const f=await fixture(t,async({call,task})=>{
  const first=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text);
  for(let i=0;i<3;i++)await call('submit_analysis',{analysisId:first.analysisRequired.id,answer:'{}'});
  const last=task.history.filter(h=>h.type==='analysis_answer').at(-1);assert.match(last.validationError,/Missing evidence/);assert.equal(task.analysisExchange,null);
  const r=await call('software_operations',ops('workspace'));assert.ok(!r.contentItems[0].text.includes('请先submit_analysis'));
 },async(tool,_args,{task})=>{if(tool==='workspace')return {checked:true};await task.analysisExchange.ask({validateAnswer:()=>{throw Error('Missing evidence');}});});
 f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;
 assert.equal(f.a.current.status,'failed');assert.equal(f.a.current.history.filter(h=>h.type==='analysis_answer').length,3);
});

test('large document/workspace results use the same lossless delivery without replaying the read',async t=>{
 const payload={rows:Array.from({length:500},(_,i)=>({id:i,value:'Approved data '+i+' 内容'.repeat(20)})),end:'LAST-ROW-RETAINED'};let reads=0;
 const f=await fixture(t,async({call})=>{const r=JSON.parse((await call('software_operations',ops('workspace'))).contentItems[0].text),marker=r.items[0].result.rows;assert.ok(marker.resultReference);assert.equal(r.analysisRequired,undefined);assert.ok(JSON.stringify(r).length<2000);const page=JSON.parse((await call('read_result',{reference:marker.resultReference,jsonPointer:'/rows/499'})).contentItems[0].text);assert.deepEqual(JSON.parse(page.text),payload.rows[499]);},async()=>{reads++;return payload;});
 f.a.start({request:'Read once'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;
 assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(reads,1);assert.equal(f.steers,0);assert.deepEqual(f.a.current.history.find(h=>h.type==='tool_result'&&h.tool==='workspace').result,payload);
});

test('invalid design plan and review are corrected in-place without replaying renders or dropping skill rejection',async t=>{
 let runs=0,renders=0,applied=0;
 const composition=require('../services/design-composition.cjs'),{validateReview}=require('../services/design-visual-review.cjs');
 const group={id:'title'},request={pendingGroups:[group],designReviewSources:[{id:'graphic',required:true}]};
 const goodPlan={compositionPlan:[{groupId:'title',alternatives:[{approach:'Stack',consequence:'Clear hierarchy'},{approach:'Inline',consequence:'Wider group'}],chosen:0,reason:'Preserve hierarchy'}]};
 const review={groups:[{id:'title',verdict:'accept',reason:'Actual render'}],skillReviews:[{id:'graphic',verdict:'revise',evidence:'Title too wide'}]};
 const f=await fixture(t,async({call})=>{
  let r=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text),id=r.analysisRequired.id;
  for(const answer of ['{',JSON.stringify({compositionPlan:[]})]){r=JSON.parse((await call('submit_analysis',{analysisId:id,answer})).contentItems[0].text);assert.equal(r.analysisCorrection.id,id);assert.equal(r.completedStagesRetained,true);assert.equal(r.analysisRequired,undefined);assert.equal(renders,1);}
  r=JSON.parse((await call('submit_analysis',{analysisId:id,answer:JSON.stringify(goodPlan)})).contentItems[0].text);id=r.analysisRequired.id;assert.equal(renders,2);
  r=JSON.parse((await call('submit_analysis',{analysisId:id,answer:JSON.stringify({...review,groups:[]})})).contentItems[0].text);assert.match(r.analysisCorrection.error,/完整分组/);
  r=JSON.parse((await call('submit_analysis',{analysisId:id,answer:JSON.stringify(review)})).contentItems[0].text);assert.match(r.analysisCorrection.error,/插件审验未通过/);
  review.groups[0].verdict='revise';r=JSON.parse((await call('submit_analysis',{analysisId:id,answer:JSON.stringify(review)})).contentItems[0].text);assert.equal(r.operationResult.needsRepair,true);
 },async(_tool,_args,{task})=>{runs++;renders++;
  const ask=(taskName,parseOutput)=>runStructuredTask({}, {mode:'local'},{localAnalysis:r=>task.analysisExchange.ask(r),buildPrompt:()=> 'Use actual image and all checks',outputSchema:{},parseOutput,taskName});
  await ask('design_layout',raw=>composition.validatePlan(JSON.parse(raw).compositionPlan,[{relationGroup:'title'}]));renders++;
  const review=await ask('design_visual_review',raw=>validateReview(raw,request));if(review.matches.groups[0].verdict==='accept')applied++;
  return {needsRepair:review.matches.groups[0].verdict==='revise'};
 });f.a.start({request:'Keep all approved copy'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;
 assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(runs,1);assert.equal(renders,2);assert.equal(applied,0);assert.equal(f.a.current.performance.analysisCorrections,4);assert.equal(f.a.current.history.filter(h=>h.type==='tool_error').length,0);
});

test('analysis correction limit fails closed; cancellation invalidates retained pending answer',async()=>{
 let applied=0;const make=()=>{const e=new AnalysisExchange(async()=>{await e.ask({validateAnswer:()=>{throw Error('Missing evidence');}});applied++;});return e;};
 const e=make(),id=(await e.next()).analysisRequired.id;for(let i=0;i<2;i++)assert.ok((await e.submit(id,'{}')).analysisCorrection);await assert.rejects(e.submit(id,'{}'),/连续3次/);assert.equal(e.finished,true);assert.equal(applied,0);
 const cancelled=make(),cid=(await cancelled.next()).analysisRequired.id;await cancelled.submit(cid,'{}');cancelled.cancel();await cancelled.done;await assert.rejects(cancelled.submit(cid,'{}'),/已变化/);assert.equal(applied,0);
});

test('shared skill instructions are sent once per exact content in one session and resent after model change',async t=>{
 let turns=0;const observed=[];
 const f=await fixture(t,async({call})=>{for(const shared of ['Complete joint skills','Complete joint skills','Updated joint skills']){const r=JSON.parse((await call('software_operations',ops('design_layout'))).contentItems[0].text);observed.push(r.analysisRequired.sharedInstructions);await call('submit_analysis',{analysisId:r.analysisRequired.id,answer:'{}'});}turns++;},async(_tool,_args,{task})=>{const n=observed.length%3;await runStructuredTask({}, {mode:'local'},{analysisInstructions:n===2?'Updated joint skills':'Complete joint skills',localAnalysis:r=>task.analysisExchange.ask(r),buildPrompt:()=> 'Current image and schema',outputSchema:{},parseOutput:JSON.parse});return {accepted:1};});
 f.a.start({request:'Inspect all design skills'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;f.a.current.model='changed';f.a.followUp('Keep original requirements');await f.a.runPromise;
 assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(observed.length,6,JSON.stringify(observed));for(let i=0;i<2;i++){assert.equal(observed[i*3].text,'Complete joint skills');assert.equal(observed[i*3+1].alreadyProvided,true);assert.equal(observed[i*3+1].text,undefined);assert.equal(observed[i*3+2].text,'Updated joint skills');}assert.equal(turns,2);
});
test('native transport initializes once, serializes concurrent tools, strips API credentials and closes pending calls',async()=>{
 let child,spawned;const sent=[];let active=0,max=0;const session=new CodexAppSession({executable:'C:/codex.exe',env:{OPENAI_API_KEY:'secret',HOME:'home'},onRequest:async()=>{active++;max=Math.max(max,active);await tick();active--;return {contentItems:[],success:true};},spawnFn:(exe,args,opts)=>{spawned={exe,args,opts};child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};child.stdin=new Writable({write(chunk,enc,cb){const v=JSON.parse(chunk);sent.push(v);if(v.method==='initialize')queueMicrotask(()=>child.stdout.write(JSON.stringify({id:v.id,result:{}})+'\n'));cb();}});return child;}});await session.initialize();assert.equal(spawned.opts.env.OPENAI_API_KEY,undefined);assert.equal(spawned.opts.shell,false);assert.equal(sent[0].params.capabilities.experimentalApi,true);
 child.stdout.write(JSON.stringify({id:55,method:'item/tool/call',params:{}})+'\n'+JSON.stringify({id:56,method:'item/tool/call',params:{}})+'\n');await tick();await session.queue;assert.equal(max,1);assert.equal(sent.filter(v=>v.result?.success).length,2);const pending=session.request('missing',{});session.close();await assert.rejects(pending,/会话结束/);
});
test('analysis exchange returns exact schema and images, rejects stale IDs and resumes the same operation',async()=>{
 let writes=0;const e=new AnalysisExchange(async()=>{const a=await e.ask({prompt:'Full approved copy',outputSchema:{type:'object'},images:['actual'],taskName:'review'});assert.equal(a,'{"approved":true}');writes++;return {saved:1};});const waiting=await e.next();assert.equal(waiting.images[0],'actual');await assert.rejects(e.submit('stale','{}'),/已变化/);assert.equal(writes,0);assert.equal((await e.submit(waiting.analysisRequired.id,'{"approved":true}')).operationResult.saved,1);assert.equal(writes,1);
});
test('cancelled exchange never applies a late answer',async()=>{let applied=false;const e=new AnalysisExchange(async()=>{await e.ask({prompt:'Review'});applied=true;});const r=await e.next();e.cancel();await e.done;assert.equal(applied,false);await assert.rejects(e.submit(r.analysisRequired.id,'{}'),/已变化/);});
test('bounded software sequence executes without another host planning call, stops remaining writes on failure',async t=>{
 const executed=[];const f=await fixture(t,async({call})=>{const r=await call('software_operations',{operations:[...ops('workspace').operations,...ops('bind_copy').operations,...ops('edit_text').operations]});const value=JSON.parse(r.contentItems[0].text);assert.equal(value.executed,2);assert.equal(value.remaining,1);},async tool=>{executed.push(tool);if(tool==='bind_copy')throw Error('Binding rejected');return {checked:true};});f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.deepEqual(executed,['workspace','bind_copy']);assert.equal(f.starts,1);assert.equal(f.a.current.performance.nativeTurns,1);assert.equal(f.a.current.status,'failed');assert.match(f.a.current.error,/Binding rejected/);
});
test('invalid mixed analysis sequence is rejected before any operation',async t=>{const f=await fixture(t,async({call})=>{const r=await call('software_operations',{operations:[...ops('bind_copy').operations,...ops('design_layout').operations]});assert.equal(r.success,false);},()=>assert.fail('No writes'));f.a.start({request:'Check'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.history.filter(h=>h.type==='tool_start').length,0);});
test('nested planning and review both use owning Codex, with no SDK or API requests',async t=>{
 let phases=0;const f=await fixture(t,async({call})=>{let r=await call('software_operations',ops('design_layout'));for(const phase of ['design','review']){const data=JSON.parse(r.contentItems[0].text);assert.equal(data.analysisRequired.taskName,phase);assert.equal(r.contentItems.length,1);r=await call('submit_analysis',{analysisId:data.analysisRequired.id,answer:'{"preserve":"Approved"}'});}assert.equal(JSON.parse(r.contentItems[0].text).operationResult.accepted,1);},async(tool,args,{task})=>{for(const taskName of ['design','review']){const r=await runStructuredTask({}, {mode:'local'},{localAnalysis:request=>task.analysisExchange.ask(request),images:['data:image/png;base64,aGVsbG8='],buildPrompt:()=> 'Complete original and supplement',outputSchema:{type:'object'},parseOutput:raw=>{const r=JSON.parse(raw);assert.equal(r.preserve,'Approved');return r;},taskName,loadSdk:()=>assert.fail('No nested model'),fetch:()=>assert.fail('No API')});assert.equal(r.analysisOwner,'current-local-codex');phases++;}return {accepted:1};});f.a.start({request:'Keep approved copy'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(phases,2);assert.equal(f.starts,1);assert.equal(f.steers,2);assert.equal(f.a.current.history.filter(h=>h.type==='analysis_answer').length,2);assert.deepEqual(Object.keys(f.a.current.performance.phases),['codex_native_inference']);
});
test('native user questions map to overlay, require all answers and preserve supplement on interruption',async()=>{
 const a=new AgentTask(),controller=new AbortController();a.current={id:'t',status:'running',history:[],revision:0};const params={questions:[{id:'language',question:'Language?',options:[{label:'English'}]},{id:'scope',question:'Scope?',options:[]}]};const request=a.nativeQuestion(params,controller.signal);assert.equal(a.public().status,'waiting');assert.equal(a.public().question.items.length,2);assert.throws(()=>a.answer({questionId:a.current.question.id,answers:{language:'English'}}),/所有/);a.answer({questionId:a.current.question.id,answers:{language:'English',scope:'Only this page'}});assert.deepEqual(await request,{answers:{language:{answers:['English']},scope:{answers:['Only this page']}}});
 const second=a.nativeQuestion(params,controller.signal);controller.abort();await assert.rejects(second,/已中断/);assert.ok(a.current.question);assert.equal(a.current.history.filter(h=>h.type==='user_answer').length,1);
});

test('cancellation before analysis begins rejects future asks without hanging or writing',async()=>{let release,writes=0;const wait=new Promise(r=>release=r);const e=new AnalysisExchange(async()=>{await wait;await e.ask({prompt:'late'});writes++;});e.cancel();release();await e.done;assert.equal(writes,0);assert.match(e.error.message,/暂停/);});

test('supplement during analysis preserves original constraints and executes only the new answer',async t=>{let pass=0,applied=0;const f=await fixture(t,async({call,task,params})=>{if(pass++===0){await call('software_operations',ops('design_layout'));f.a.supplement('Keep original price and use English');return;}assert.ok(params.input[0].text.includes('Original requirement'));assert.ok(params.input[0].text.includes('Keep original price'));const r=await call('software_operations',ops('design_layout'));const id=JSON.parse(r.contentItems[0].text).analysisRequired.id;await call('submit_analysis',{analysisId:id,answer:'{}'});},async(tool,args,{task})=>{await task.analysisExchange.ask({prompt:'Review'});applied++;return {accepted:1};});f.a.start({request:'Original requirement'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(applied,1);assert.equal(f.starts,2);assert.equal(f.a.current.status,'completed',f.a.current.error);});

test('stop during a started write waits for its result and never starts following operation',async t=>{let release,started;const began=new Promise(r=>started=r),wait=new Promise(r=>release=r),executed=[];const f=await fixture(t,async({call})=>{await call('software_operations',{operations:[...ops('bind_copy').operations,...ops('edit_text').operations]});},async tool=>{executed.push(tool);started();await wait;return {bound:1};});f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await began;f.a.stop();release();await f.a.runPromise;assert.deepEqual(executed,['bind_copy']);assert.equal(f.a.current.status,'stopped');assert.ok(f.a.current.history.some(h=>h.type==='tool_result'&&h.result.bound===1));});

test('uncertain started write remains failed even when stop was requested',async t=>{let release,started;const began=new Promise(r=>started=r),wait=new Promise(r=>release=r);const f=await fixture(t,async({call})=>call('software_operations',ops('export_files')),async()=>{started();await wait;throw Object.assign(Error('Native result uncertain'),{uncertain:true});});f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await began;f.a.stop();release();await f.a.runPromise;assert.equal(f.a.current.status,'failed');assert.match(f.a.current.error,/uncertain/);});

test('invalid and oversized analysis answers never pollute history, valid response can still finish',async t=>{const f=await fixture(t,async({call,task})=>{const r=await call('software_operations',ops('design_layout')),id=JSON.parse(r.contentItems[0].text).analysisRequired.id;for(const answer of [null,'x'.repeat(2000001)]){const bad=await call('submit_analysis',{analysisId:id,answer});assert.equal(bad.success,false);assert.equal(task.history.filter(h=>h.type==='analysis_answer').length,0);}await call('submit_analysis',{analysisId:id,answer:'{}'});},async(tool,args,{task})=>{await task.analysisExchange.ask({prompt:'review'});return {accepted:1};});f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(f.a.current.history.filter(h=>h.type==='analysis_answer').length,1);});

test('same-task follow-up uses one persistent process and sends only new events, not full task replay',async t=>{let turns=0;const f=await fixture(t,async({call,params})=>{if(turns++===0){assert.ok(params.input[0].text.includes('Initial approved requirements'));await call('software_operations',ops('workspace'));}else{assert.ok(params.input[0].text.includes('New scope'));assert.ok(!params.input[0].text.includes('工具目录：'));}},async()=>({checked:true}));f.a.start({request:'Initial approved requirements'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;f.a.followUp('New scope');await f.a.runPromise;assert.equal(f.starts,1);assert.equal(f.a.current.status,'completed');assert.equal(f.a.current.performance.nativeTurns,2);assert.equal(f.a.current.performance.inputTokens,100);});

test('new desktop thread is received after its first completed turn, without replay on follow-up',async t=>{
 let turns=0;const received=[];const f=await fixture(t,async()=>{turns++;assert.equal(received.length,turns===1?0:1);},undefined,{syncThread:async id=>{assert.equal(turns,1);received.push(id);}});
 f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.deepEqual(received,['thread-1']);
 f.a.followUp('Continue');await f.a.runPromise;assert.equal(f.starts,1);assert.equal(f.a.current.performance.nativeTurns,2);assert.equal(received.length,1);assert.equal(f.a.current.status,'completed');
});
test('desktop receipt failure retains completed software work and reports a separate warning',async t=>{
 const f=await fixture(t,async({call})=>call('software_operations',ops('edit_text')),async()=>({saved:true}),{syncThread:async()=>{throw Error('Protocol handler missing');}});
 f.a.start({request:'Original'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;
 assert.equal(f.a.current.status,'completed',f.a.current.error);assert.ok(f.a.current.history.some(h=>h.type==='tool_result'&&h.result.saved));assert.ok(f.a.current.history.some(h=>h.type==='desktop_sync_warning'&&h.message.includes('Protocol handler missing')));assert.equal(f.starts,1);
});

test('startup preparation gathers workspace and one workbook without model planning',async t=>{const executed=[];const f=await fixture(t,async({params})=>{assert.ok(params.input[0].text.includes('prepared-workspace'));},async(tool,args)=>{executed.push({tool,args});return {data:'prepared-workspace'};});f.a.start({request:'Original',files:[{id:'book',path:'D:/book.xlsx'}]});await f.a.runPromise;assert.equal(executed.length,1);assert.equal(executed[0].tool,'read_batch');assert.deepEqual(executed[0].args.queries.map(q=>q.tool),['workspace','read_document']);assert.equal(f.a.current.status,'completed',f.a.current.error);});


test('configured project is prepared before thread creation and returned assignment is mandatory',async t=>{
 for(const mismatch of [false,true]){let prepared=0,turns=0,threadParams;
 const f=await fixture(t,async()=>{},undefined,{prepareProject:async(_session,p)=>{prepared++;assert.equal(p.key,'configured');return {...p,directory:'D:/project/Example',projectId:'project-confirmed'};},createSession:options=>({closed:false,queue:Promise.resolve(),initialize:async()=>{},close(){this.closed=true;},request:async(method,p)=>{if(method==='config/read')return {config:{}};if(method==='thread/start'){assert.equal(prepared,1);threadParams=p;return {thread:{id:'project-thread',projectId:mismatch?'unassigned':'project-confirmed'}};}if(method==='turn/start'){turns++;queueMicrotask(()=>{options.onEvent('item/completed',{threadId:'project-thread',item:{type:'agentMessage',text:JSON.stringify(complete)}});options.onEvent('turn/completed',{threadId:'project-thread',turn:{status:'completed'}});});return {turn:{id:'t'}};}throw Error(method);}})});
 f.a.start({request:'Project task',codexProject:{name:'Example',key:'configured',parentDirectory:'D:/project'}});f.a.current.history.push({type:'fixture'});await f.a.runPromise;
 assert.equal(threadParams.cwd,'D:/project/Example');assert.equal(threadParams.projectId,'project-confirmed');assert.equal(turns,mismatch?0:1);assert.equal(f.a.current.status,mismatch?'failed':'completed');assert.equal(f.a.public().codexProject.projectId,'project-confirmed');
 }
});

test('native operation errors and selection requirements fail tool receipts and stop the rest of the batch',async t=>{
 for(const result of [{error:'Rejected'},{ok:false,message:'Rejected'},{selectionRequired:true},{qualityPassed:false},{failed:1}]){let executions=0;const f=await fixture(t,async({call})=>{const r=await call('software_operations',{operations:[...ops('workspace').operations,...ops('attachments').operations]});assert.equal(r.success,false);const data=JSON.parse(r.contentItems[0].text);assert.equal(data.executed,1);assert.equal(data.remaining,1);},async tool=>{if(tool==='read_batch')return {prepared:true};executions++;return result;});f.a.start({request:'Test actual failure envelope'});await f.a.runPromise;assert.equal(f.a.current.status,'failed');assert.equal(executions,1);}
});

test('native software batch continues past workbook overview without a false tool failure',async t=>{
 const executed=[];const f=await fixture(t,async({call})=>{const r=await call('software_operations',{operations:[...ops('read_document',{fileId:'workbook'}).operations,...ops('workspace').operations]});assert.equal(r.success,true);const value=JSON.parse(r.contentItems[0].text);assert.equal(value.executed,2);assert.equal(value.remaining,0);assert.equal(value.items[0].result.selectionRequired,true);},async tool=>{executed.push(tool);return tool==='read_document'?{format:'xlsx',selectionRequired:true,sheets:[{name:'Copy',rows:2}]}:{files:[]};});f.a.start({request:'Inspect workbook tabs and current workspace',mode:'local'});await f.a.runPromise;assert.equal(f.a.current.status,'completed');assert.deepEqual(executed,['read_batch','read_document','workspace']);assert.equal(f.starts,1);
});

test('each analysis carries whole-page pixels again beside new crops; duplicates only collapse within that delivery',async t=>{
 const full='data:image/png;base64,WHOLE',crop='data:image/png;base64,CROP';let phases=0;
 const f=await fixture(t,async({call})=>{let r=await call('software_operations',ops('design_layout'));let d=JSON.parse(r.contentItems[0].text);assert.deepEqual(f.lastImages,[full]);assert.equal(d.images[0].attachedInThisDelivery,true);r=await call('submit_analysis',{analysisId:d.analysisRequired.id,answer:'{}'});d=JSON.parse(r.contentItems[0].text);assert.deepEqual(f.lastImages,[full,crop]);assert.ok(d.images.every(i=>i.attachedInThisDelivery&&!i.alreadyProvided));await call('submit_analysis',{analysisId:d.analysisRequired.id,answer:'{}'});const preview=await call('software_operations',ops('preview',{fileIndex:0}));assert.deepEqual(f.lastImages,[full]);assert.ok(JSON.parse(preview.contentItems[0].text).items[0].result.images[0].attachedInThisDelivery);},async(tool,args,{task})=>{if(tool==='preview')return {images:[full]};for(const images of [[full],[full,crop,full]]){await task.analysisExchange.ask({prompt:'Full page plus details',images,outputSchema:{}});phases++;}return {checked:true};});f.a.start({request:'Inspect actual final full-page JPEG'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(phases,2);assert.equal(f.steers,3);assert.equal(f.starts,1);
});

test('a resumed native thread receives an updated template contract once without replaying prior scans',async t=>{
 let turns=0;const f=await fixture(t,async({call,params})=>{if(turns++===0)await call('software_operations',ops('workspace'));else{assert.match(params.input[0].text,/软件工具契约已更新/);assert.match(params.input[0].text,/templateKey/);assert.match(params.input[0].text,/giftSource/);assert.ok(!params.input[0].text.includes('old giant scan'));}},async()=>({scan:'old giant scan'}));
 f.a.start({request:'Retain source and approved SKU mappings'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;f.a.current.nativeSession.toolContractRevision='old-contract';closeNativeTask(f.a.current);f.a.followUp('Continue');await f.a.runPromise;assert.equal(f.resumes,1);assert.equal(f.tools,1);assert.equal(f.a.current.status,'completed');assert.equal(f.a.current.nativeSession.toolContractRevision,require('../services/agent-template-contract.cjs').revision);
});

test('native assistant receives missing template fields and corrects them in the same session without stale failure',async t=>{
 const scope={sourceFileId:'source',workbookFileId:'book',mappingId:'approved',fileIndex:0};let attempts=0;
 const f=await fixture(t,async({call})=>{
  const bad=await call('software_operations',ops('configure_product_template',scope));assert.equal(bad.success,false);
  const failure=JSON.parse(bad.contentItems[0].text).items[0].result;assert.equal(failure.code,'TOOL_ARGUMENTS');assert.ok(failure.missingFields.includes('templateFields'));assert.ok(failure.toolContract.configuration.multiple.includes('templateKey'));
  const good=await call('software_operations',ops('configure_product_template',{...scope,templates:[{templateKey:'gift',templateFileId:'template'}],boards:[{boardId:1}]}));assert.equal(good.success,true);await call('software_operations',ops('export_files',{fileIndex:0}));
 },async(tool)=>{if(tool==='read_batch')return {prepared:true};if(tool==='export_files')return {exported:true,qualityPassed:true,fileIndex:0};if(attempts++===0)throw Error('请明确模板价格字段与对象角色');return {changed:true,fileIndex:0};});
 f.a.start({request:'Use approved products and attached template'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(attempts,2);assert.equal(f.starts,1);assert.equal(f.a.current.history.filter(h=>h.type==='question').length,0);assert.equal(f.a.current.history.filter(h=>h.type==='tool_error').length,1);
});

test('mid-turn supplement resumes only undelivered events after acknowledged scan and approval, without losing original request',async t=>{
 let pass=0,executions=0;const prompts=[];
 const f=await fixture(t,async({call,params})=>{prompts.push(params.input[0].text);if(pass++===0){await call('software_operations',ops('workspace'));await call('software_operations',ops('attachments'));assert.ok(f.a.current.nativeSession.cursor>0,'receipt advances before turn completion');f.a.supplement('颜色也要对应');return;}assert.match(params.input[0].text,/Original approved scope/);assert.match(params.input[0].text,/颜色也要对应/);assert.doesNotMatch(params.input[0].text,/UNIQUE_SCAN_PAYLOAD|APPROVED_MAPPING_PAYLOAD/);assert.doesNotMatch(params.input[0].text,/工具目录：/);},async tool=>{executions++;return {data:tool==='workspace'?'UNIQUE_SCAN_PAYLOAD':'APPROVED_MAPPING_PAYLOAD'};});
 f.a.start({request:'Original approved scope'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;
 assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(f.resumes,1);assert.equal(executions,2);assert.ok(f.a.current.history.some(h=>h.result?.data==='APPROVED_MAPPING_PAYLOAD'));assert.ok(prompts[1].length<prompts[0].length);
});
test('supplement arriving inside a write is not swallowed by a later delivered result watermark',async t=>{
 let pass=0,writes=0;const f=await fixture(t,async({call,params})=>{if(pass++===0){await call('software_operations',ops('bind_copy'));return;}assert.match(params.input[0].text,/Keep pending color choice/);assert.doesNotMatch(params.input[0].text,/SETTLED_WRITE_UNIQUE/);},async()=>{writes++;f.a.supplement('Keep pending color choice');return {changed:true,receipt:'SETTLED_WRITE_UNIQUE'};});
 f.a.start({request:'Original text retained'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(writes,1);assert.equal(f.resumes,1);assert.equal(f.a.current.status,'completed',f.a.current.error);assert.ok(f.a.current.history.some(h=>h.result?.receipt==='SETTLED_WRITE_UNIQUE'));
});
test('unacknowledged settled write remains in resume delta and is never assumed delivered',async t=>{
 let pass=0,writes=0;const f=await fixture(t,async({call,task,params,options})=>{if(pass++===0){const p={threadId:task.nativeSession.threadId,turnId:'turn',tool:'software_operations',arguments:ops('bind_copy')};await options.onRequest('item/tool/call',p);f.a.supplement('Continue without repeating settled write');return;}assert.match(params.input[0].text,/UNACKNOWLEDGED_WRITE_RECEIPT/);assert.match(params.input[0].text,/Continue without repeating/);},async()=>{writes++;return {changed:true,receipt:'UNACKNOWLEDGED_WRITE_RECEIPT'};});
 f.a.start({request:'Approved original requirement'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(writes,1);assert.equal(f.a.current.status,'completed',f.a.current.error);
});
test('tool completion leaves accurate model-wait status and preserves pause, question and stop overlays',async()=>{
 const a=new AgentTask({execute:async()=>({checked:true}),think:async()=>complete});
 for(const flag of ['running','paused','question','stopping']){a.current={id:'phase',status:'running',history:[],revision:0};if(flag==='paused')a.current.paused=true;if(flag==='question')a.current.question={id:'pending',items:[]};if(flag==='stopping')a.current.stopping=true;
 // State can change while an already-started tool is settling.
 a.execute=async()=>{if(flag==='paused')a.current.paused=true;if(flag==='stopping')a.current.stopping=true;if(flag==='question')a.current.question={id:'pending',items:[]};return {checked:true}};a.current.paused=false;a.current.stopping=false;
 await a.performTool({tool:'workspace',args:{},message:'正在读取工作区'});assert.equal(a.current.currentTool,null);assert.equal(a.current.progress,null);if(flag==='running')assert.match(a.current.phase,/根据操作结果确定下一步/);if(flag==='paused')assert.equal(a.current.status,'paused');if(flag==='question')assert.equal(a.current.status,'waiting');if(flag==='stopping')assert.match(a.current.phase,/终止/);}
});
test('native response delivery hook fires after transport send and not when closed before response',async()=>{
 const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();const sent=[],received=[];child.stdin=new Writable({write(chunk,_encoding,done){sent.push(JSON.parse(chunk.toString()));done()}});child.kill=()=>{};
 let release;const s=new CodexAppSession({executable:'fixture',env:{},spawnFn:()=>child,onRequest:async()=>{await new Promise(r=>release=r);return {receipt:'done'}},onResponse:(_method,_params,result)=>{assert.deepEqual(sent.at(-1).result,result);received.push(result)}});
 s.receive({id:1,method:'item/tool/call',params:{}});await tick();release();await s.queue;assert.equal(received.length,1);
 s.receive({id:2,method:'item/tool/call',params:{}});await tick();s.close();release();await s.queue;assert.equal(received.length,1);
});

test('native delivery acknowledgement waits for stream write completion and keeps failed writes unacknowledged',async()=>{
 for(const fail of [false,true]){const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();let flush,acks=0;child.stdin=new Writable({write(_chunk,_encoding,done){flush=done}});child.kill=()=>{};
 const s=new CodexAppSession({executable:'fixture',env:{},spawnFn:()=>child,onRequest:async()=>({result:'settled'}),onResponse:()=>acks++});s.receive({id:1,method:'item/tool/call',params:{}});await tick();assert.equal(acks,0);flush(fail?Error('write failed'):undefined);await s.queue;assert.equal(acks,fail?0:1);s.close();}
});
test('interrupted native delta keeps unanswered questions and prior approved ledger while excluding delivered scans',async t=>{
 let pass=0;const f=await fixture(t,async({call,task,params})=>{if(pass++===0){await call('software_operations',ops('workspace'));task.question={id:'retained-question',items:[{id:'choice',title:'Which unmatched color?'}]};f.a.supplement('Only recheck color, keep saved mapping');task.nativeSession=JSON.parse(JSON.stringify(task.nativeSession));return;}const text=params.input[0].text;assert.match(text,/pendingQuestion.*retained-question/);assert.match(text,/Only recheck color/);assert.doesNotMatch(text,/EXACT_APPROVAL_AND_SCAN/);assert.equal(task.question.reviewRequested,true);f.a.answer({questionId:'retained-question',answers:{choice:'Keep unresolved SKU skipped'}});},async()=>({approvedMapping:'EXACT_APPROVAL_AND_SCAN'}));
 f.a.start({request:'Keep approved product correspondence'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.ok(f.a.current.history.some(h=>h.result?.approvedMapping==='EXACT_APPROVAL_AND_SCAN'));assert.ok(f.a.current.history.some(h=>h.type==='user_answer'));
});

for(const kind of ['complete','blocked'])for(const fails of [false,true])test(`early ${kind} waits for pending software ${fails?'error':'write'} and rejects stale final without replay`,async t=>{
 let entered,release,writes=0;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
 const f=await fixture(t,async({call,options,task})=>{
  const operation=call('software_operations',ops('bind_copy'));await ready;
  options.onEvent('item/completed',{threadId:task.nativeSession.threadId,item:{type:'agentMessage',text:JSON.stringify({...complete,kind,message:'Premature final'})}});
  options.onEvent('turn/completed',{threadId:task.nativeSession.threadId,turn:{id:'turn',status:'completed'}});
  await operation;
 },async()=>{entered();await hold;writes++;if(fails)throw Error('SETTLED_ERROR');return {changed:true,receipt:'SETTLED_ONCE'};});
 f.a.start({request:'Keep approved mappings and skipped boards'});f.a.current.history.push({type:'fixture'});await ready;await tick();await tick();
 assert.equal(writes,0);assert.equal(f.a.current.inTool,true);assert.equal(f.a.current.status,'running');
 release();await f.a.runPromise;assert.equal(writes,1);assert.equal(f.a.current.status,'failed');assert.match(f.a.current.error,/调用返回前结束/);
 assert.ok(f.a.current.history.some(h=>fails?h.type==='tool_error'&&h.error.includes('SETTLED_ERROR'):h.type==='tool_result'&&h.result.receipt==='SETTLED_ONCE'));
 assert.equal(f.starts,1);
});
test('session counts queued requests until actual response flush completes',async()=>{
 const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();let flush;child.stdin=new Writable({write(_chunk,_encoding,callback){flush=callback;}});child.kill=()=>{};
 const s=new CodexAppSession({executable:'fixture',env:{},spawnFn:()=>child,onRequest:async()=>({settled:true})});
 s.receive({id:1,method:'item/tool/call',params:{}});assert.equal(s.pendingRequests,1);await tick();assert.equal(s.pendingRequests,1);flush();await s.queue;assert.equal(s.pendingRequests,0);s.close();
});


test('large result reference survives native reconnect and fallback; legacy read route never rereads workspace',async t=>{
 let pass=0,marker,reads=0;
 const f=await fixture(t,async({call,params})=>{
  if(pass++===0){const r=JSON.parse((await call('software_operations',ops('workspace'))).contentItems[0].text);marker=r.items[0].result.layers;assert.ok(marker.resultReference);}
  else{assert.match(params.input[0].text,/Original approval/);const r=JSON.parse((await call('software_operations',ops('workspace',{readResult:{reference:marker.resultReference,jsonPointer:'/layers',start:53,count:1,fields:['id','text']}}))).contentItems[0].text);assert.deepEqual(JSON.parse(r.items[0].result.text),[{id:53,text:'Last product'}]);}
 },async()=>{reads++;return {layers:Array.from({length:54},(_,id)=>({id,text:id===53?'Last product':'First',engineRuns:'x'.repeat(2000)}))};},{resumeError:'thread unavailable'});
 f.a.start({request:'Original approval'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);const original=JSON.stringify(f.a.current.history.find(h=>h.type==='tool_result'&&h.tool==='workspace').result);closeNativeTask(f.a.current);f.a.followUp('Continue reading only');await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(reads,1);assert.equal(JSON.stringify(f.a.current.history.find(h=>h.type==='tool_result'&&h.tool==='workspace').result),original);assert.equal(f.a.current.runSteps,0);
});

test('persisted raw preview images can be reattached exactly without rendering again',async t=>{
 const image='data:image/png;base64,aGVsbG8=';let renders=0;
 const f=await fixture(t,async({call,task})=>{await call('software_operations',ops('preview'));const saved=task.history.find(h=>h.type==='native_result_saved');assert.ok(saved.reference);const r=await call('read_result',{reference:saved.reference,jsonPointer:'/items/0/result/images',includeImages:true});assert.equal(r.success,true);assert.deepEqual(f.lastImages,[image]);assert.equal(task.performance.imageDelivery.count,2);assert.equal(task.performance.imageDelivery.repeatedAcrossDeliveries,1);},async()=>{renders++;return {fileIndex:0,images:[image],stage:'current'};});f.a.start({request:'Look at current image again'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(renders,1);assert.equal(f.steers,2);
});

test('upgraded two-tool native receipt uses only registered legacy read route and receives workspace guidance once',async t=>{
 let pass=0,marker,reads=0;
 const f=await fixture(t,async({call,params})=>{const text=params.input[0].text;if(pass++===0){const r=JSON.parse((await call('software_operations',ops('workspace'))).contentItems[0].text);marker=r.items[0].result.layers;}else{assert.match(text,/本旧对话未注册read_result工具/);if(pass===2){assert.match(text,/软件读取接口已升级/);assert.match(text,/includePlan/);}else assert.doesNotMatch(text,/软件读取接口已升级/);const r=JSON.parse((await call('software_operations',ops('workspace',{readResult:{reference:marker.resultReference,jsonPointer:'/layers',start:0,count:1,fields:['id']}}))).contentItems[0].text);assert.deepEqual(JSON.parse(r.items[0].result.text),[{id:0}]);}},async()=>{reads++;return {layers:Array.from({length:200},(_,id)=>({id,engine:'x'.repeat(1000)}))};});f.a.start({request:'Keep approved task'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;delete f.a.current.nativeSession.resultContextRevision;delete f.a.current.nativeSession.contextContractRevision;closeNativeTask(f.a.current);f.a.followUp('Continue existing task');await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(f.a.current.nativeSession.resultContextRevision,0);closeNativeTask(f.a.current);f.a.followUp('Read next saved result');await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(reads,1);assert.equal(f.starts,3);assert.equal(f.resumes,2);
});

test('export audit lifecycle keeps the real maker session alive across successful and failed independent audits',async t=>{
 for(const fail of [false,true]){
  const {createAuditProvider}=require('../services/agent-audit-provider.cjs');let auditClosed=0,audits=0,exportCalls=0;
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'maker-audit-lifecycle-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const audit=createAuditProvider({directory,settings:()=>({get:async()=>({executable:'C:/codex.exe',localModel:'selected-local'})}),validate:async()=>{},prepareProject:async(_,p)=>p,createSession:o=>({queue:Promise.resolve(),initialize:async()=>{},close(){auditClosed++;},request:async(m,p)=>{
   if(m==='config/read'){assert.equal(f.sessionClosed,false);if(fail)throw Object.assign(Error('audit child exited'),{code:'CODEX_PROCESS_EXIT'});return {config:{}};}
   if(m==='thread/start')return {thread:{id:'audit',projectId:p.projectId}};
   if(m==='turn/start'){audits++;queueMicrotask(()=>{o.onEvent('item/completed',{threadId:'audit',item:{type:'agentMessage',text:'{"passed":true}'}});o.onEvent('turn/completed',{threadId:'audit',turn:{id:'a',status:'completed'}});});return {turn:{id:'a'}};}throw Error(m);
  }})});
  let f;f=await fixture(t,async({call,task})=>{const r=await call('software_operations',ops('export_files'));assert.equal(r.success,!fail);assert.equal(auditClosed,exportCalls);assert.equal(f.sessionClosed,false);},async(tool,args,{task})=>{if(tool!=='export_files')return {};exportCalls++;const r=await audit.run({...task,codexProject:{directory:'C:/project',projectId:'p',key:'p'}},{taskName:'design_page_audit',prompt:'Approved final JPG',images:['data:image/jpeg;base64,RklOQUw='],outputSchema:{type:'object',additionalProperties:false,properties:{passed:{type:'boolean'}},required:['passed']},validateAnswer:()=>{}},{forceReview:true});return {qualityPassed:JSON.parse(r).passed};});
  // Followup must reuse the same maker session after each audit child settles.
  f.a.start({request:'Export and audit'});await f.a.runPromise;assert.equal(f.a.current.status,fail?'failed':'completed');assert.equal(f.starts,1);f.a.followUp('Continue same task');await f.a.runPromise;assert.equal(f.starts,1);assert.equal(exportCalls,2);assert.equal(auditClosed,2);assert.equal(audits,fail?0:2);assert.equal(f.sessionClosed,false);
 }
});

test('maker initialization wrapper preserves original error code and actual startup phase',async t=>{
 for(const stage of ['config-read','project-prepare','thread-prepare']){
  let closed=0,turns=0;const f=await fixture(t,async()=>{},async()=>({}),{prepareProject:async(_,p)=>{if(stage==='project-prepare')throw Object.assign(Error('project connection closed'),{code:'CODEX_PROCESS_EXIT'});return p;},createSession:()=>({initialize:async()=>{},close(){closed++;},request:async method=>{if(method==='turn/start')turns++;if(method==='config/read'&&stage!=='config-read')return {config:{}};throw Object.assign(Error('connection closed'),{code:'CODEX_PROCESS_EXIT'});}})});
  f.a.start({request:'start',codexProject:{key:'p',projectId:'p',directory:'C:/project'}});await f.a.runPromise;const event=f.a.current.history.find(h=>h.type==='assistant_error');assert.equal(event.nativePhase,stage);assert.equal(event.code,'CODEX_PROCESS_EXIT');assert.equal(turns,0);assert.equal(closed,1);
 }
});

test('resume excludes historical turns and a closed resume never starts fallback work',async t=>{
 let calls=0,turns=0;
 const f=await fixture(t,async()=>{turns++;},undefined,{createSession:options=>{
   let app;app={closed:false,queue:Promise.resolve(),initialize:async()=>{},close(){this.closed=true;},request:async(method,params)=>{
    if(method==='config/read')return {config:{}};
    if(method==='thread/start'){calls++;return {thread:{id:'large-thread'}};}
    if(method==='thread/resume'){assert.equal(params.excludeTurns,true);app.closed=true;app.closeError=Object.assign(Error('oversized resume frame'),{code:'CODEX_FRAME_TOO_LARGE'});throw app.closeError;}
    if(method==='turn/start'){queueMicrotask(()=>{options.onEvent('item/completed',{threadId:'large-thread',item:{type:'agentMessage',text:JSON.stringify(complete)}});options.onEvent('turn/completed',{threadId:'large-thread',turn:{id:'turn',status:'completed'}});});return {turn:{id:'turn'}};}
    throw Error(method);
   }};return app;
 }});
 f.a.start({request:'Preserve original task'});await f.a.runPromise;closeNativeTask(f.a.current);f.a.followUp('Continue');await f.a.runPromise;
 assert.equal(calls,1);assert.equal(f.a.current.status,'failed');assert.match(f.a.current.error,/oversized resume frame/);assert.equal(f.a.current.history.some(h=>h.type==='native_session_fallback'),false);
});

test('reading saved result pages does not save new copies of each page or rerun the source tool',async t=>{
 let calls=0;const f=await fixture(t,async({call,task})=>{
  await call('software_operations',ops('workspace'));const saved=task.history.find(h=>h.type==='native_result_saved');
  const files=async()=>{const entries=await fs.readdir(path.join(f.directory,'result-context'),{recursive:true});return entries.filter(n=>n.endsWith('.json')).sort();};
  const before=await files();
  for(let offset=0;offset<5;offset++){const result=await call('read_result',{reference:saved.reference,jsonPointer:'/items/0/result/text',offset:offset*100,limit:100});assert.equal(result.success,true);assert.equal(JSON.parse(result.contentItems[0].text).text.length,100);}
  assert.deepEqual(await files(),before);
 },async()=>{calls++;return {text:'Exact complete data '.repeat(1000)};});
 f.a.start({request:'Read existing exact data'});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(calls,1);
});

test('native batches preflight all attachment references before writes and canonicalize a corrected short reference',async t=>{
 const {createAttachments}=require('../services/agent-attachments.cjs'),refs=require('../services/agent-attachment-references.cjs');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'native-refs-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));await fs.writeFile(path.join(dir,'source.ai'),'source');const store=createAttachments(),file=await store.register(path.join(dir,'source.ai'));const executed=[];
 const f=await fixture(t,async({call,task,params})=>{
  assert.match(params.input[0].text,/attachmentRef/);const ref=refs.attachmentRef(task,file);
  const rejected=await call('software_operations',{operations:[{tool:'edit_text',arguments:JSON.stringify({layerKey:'x',text:'approved'}),message:'First write'},{tool:'import_source',arguments:JSON.stringify({fileId:ref+'x'}),message:'Import'}]});
  const error=JSON.parse(rejected.contentItems[0].text);assert.equal(error.errorCode,'ATTACHMENT_REFERENCE_INVALID');assert.equal(executed.length,0);assert.equal(error.availableAttachments[0].attachmentRef,ref);
  await call('software_operations',{operations:[{tool:'import_source',arguments:JSON.stringify({fileId:ref}),message:'Import exact attachment'}]});assert.equal(executed.length,1);assert.equal(executed[0].args.fileId,file.id);
 },async(tool,args)=>{executed.push({tool,args});return {imported:true};},{prepareOperations:(operations,task)=>refs.prepareOperations(operations,task,(id,current)=>store.get(id,current))});
 f.a.start({request:'Use the registered source',files:[file]});f.a.current.history.push({type:'fixture'});await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);
});

test('old native thread can reach new image tools through existing workspace enum without replay or new thread',async t=>{let round=0;const calls=[];const f=await fixture(t,async({call,params})=>{if(round++===0)await call('software_operations',ops('workspace'));else{assert.match(params.input[0].text,/imageOperation/);await call('software_operations',ops('workspace',{imageOperation:{tool:'configure_image_replacement',fileIndex:0,boardId:1,objectId:'i:7',imageFileId:'att:old'}}));}},async(tool,args)=>{calls.push({tool,args});return {changed:false};},{prepareOperations:(operations,task)=>require('../services/agent-attachment-references.cjs').prepareOperations(operations,task,async id=>{assert.equal(id,'att:old');return {id:'original-image'}})});f.a.start({request:'Replace image on copied board'});await f.a.runPromise;const thread=f.a.current.nativeSession.threadId;f.a.current.nativeSession.contextContractRevision='old-revision';closeNativeTask(f.a.current);f.a.followUp('Continue with new capability');await f.a.runPromise;assert.equal(f.a.current.status,'completed',f.a.current.error);assert.equal(f.resumes,1);assert.equal(f.a.current.nativeSession.threadId,thread);assert.equal(calls.at(-1).tool,'configure_image_replacement');assert.equal(calls.at(-1).args.imageFileId,'original-image');});
