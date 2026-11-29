const {test}=require('node:test'),assert=require('node:assert/strict');
const {errorDetails,restoreError}=require('../services/operation-error.cjs');
const {AgentTask}=require('../services/agent-task.cjs');
const issue={role:'gift-caption',objectId:'note:2',boardKey:'id:2',coordinateSpace:'object-document',actualBox:[10,20,90,18],approvedBox:[10,20,80,16],slotIndex:1};
const failure=()=>Object.assign(Error('新增赠品说明实际字形越出批准局部区域'),{code:'GEOMETRY_BOUNDS',fileIndex:0,geometryIssues:[issue],details:issue,recovery:{kind:'adjust-layout',tool:'configure_product_template',fileIndex:0,retryable:true},secret:'do not transmit',stack:'private'});
test('safe IPC and renderer RPC roundtrips keep controlled geometry and recovery without arbitrary Error fields',()=>{
 let e=failure();for(let i=0;i<3;i++)e=restoreError(JSON.parse(JSON.stringify({ok:false,error:e.message,...errorDetails(e)})));
 assert.equal(e.code,'GEOMETRY_BOUNDS');assert.deepEqual(e.geometryIssues,[issue]);assert.deepEqual(e.details,issue);assert.equal(e.recovery.tool,'configure_product_template');assert.equal(e.secret,undefined);
 const wire=errorDetails({...failure(),geometryIssues:[{...issue,actualBox:[0,NaN,1,2],token:'private'}],recovery:{tool:'shell',kind:'execute',command:'private'}});
 assert.equal(wire.geometryIssues[0].actualBox,undefined);assert.equal(wire.geometryIssues[0].token,undefined);assert.equal(wire.recovery,undefined);
});
test('analysis validation and available file hints survive IPC with exact schema issues',()=>{
 const contractIssues=[{path:'$.page0',rule:'required',expected:'object'},{path:'$.choice',rule:'enum',expected:['a','b']}];
 const e=restoreError({error:'invalid',...errorDetails({code:'TOOL_ARGUMENTS',contractIssues,missingFields:['box'],totalFiles:1,availableFiles:[{fileIndex:0,name:'source.ai',format:'AI',secret:'private'}]})});
 assert.deepEqual(e.contractIssues,contractIssues);assert.deepEqual(e.missingFields,['box']);assert.deepEqual(e.availableFiles,[{fileIndex:0,name:'source.ai',format:'AI'}]);
});
const complete={kind:'complete',message:'Done',tool:'',arguments:'{}',questions:[]};
test('AgentTask preserves geometry in returned tool data and history; only successful same-file preview retires error',async()=>{
 for(const correctedFile of [0,1]){
  let first=true;const a=new AgentTask({think:async()=>complete,execute:async()=>{if(first){first=false;throw restoreError({error:failure().message,...errorDetails(failure())});}return {fileIndex:correctedFile};}});
  a.restoreContinuation({id:'old',request:'Keep approvals',status:'failed',mode:'local',history:[]});
  const result=await a.performTool({tool:'preview',args:{fileIndex:0}});
  assert.deepEqual(result.geometryIssues,[issue]);assert.equal(result.code,'GEOMETRY_BOUNDS');assert.deepEqual(a.current.history.find(h=>h.type==='tool_error').geometryIssues,[issue]);
  await a.performTool({tool:'preview',args:{fileIndex:correctedFile}});await a.run();
  assert.equal(a.current.status,correctedFile===0?'completed':'failed');assert.equal(a.current.history.filter(h=>h.type==='tool_error').length,1);
 }
});
test('restored font discovery failures clear only after explicit successful correction; native and valid other-file errors stay',async()=>{
 for(const mode of ['missing','negative','unavailable','other-file','native']){
  const args=mode==='missing'?{}:{fileIndex:mode==='negative'?-1:mode==='unavailable'?99:1};
  const history=[{type:'tool_start',tool:mode==='native'?'preview':'typography_fonts',args},{type:'tool_error',tool:mode==='native'?'preview':'typography_fonts',error:mode==='native'?'native geometry failure':'字体目录需要明确fileIndex；当前可用文件索引：[]。请用workspace核对，不猜当前文件。',totalFiles:mode==='unavailable'?1:2}];
  let i=0;const a=new AgentTask({think:async()=>i++===0?{kind:'tool',tool:'typography_fonts',arguments:'{"fileIndex":0}',message:'Correct file',questions:[]}:complete,execute:async()=>({fileIndex:0,fonts:[]})});
  a.restoreContinuation({id:'old',request:'Keep task',status:'failed',mode:'local',history});a.followUp('Continue');await a.runPromise;
  assert.equal(a.current.status,['other-file','native'].includes(mode)?'failed':'completed',mode);assert.equal(a.current.history.filter(h=>h.type==='tool_error').length,1);
 }
});
