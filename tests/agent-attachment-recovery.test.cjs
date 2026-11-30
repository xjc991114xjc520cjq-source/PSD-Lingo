const test=require('node:test'),assert=require('node:assert/strict');
const {AgentTask}=require('../services/agent-task.cjs');
const complete={kind:'complete',message:'Checked',tool:'',arguments:'{}',questions:[]};
const correct='dc898ea0-9b30-4f19-b057-9b1f1da88662',typo='dc898ea0-9b30-4f19-b057-1b9f1da88662';
test('restored task can correct exact legacy rejected attachment IDs without obsolete errors blocking completion',async()=>{
 for(const code of [undefined,'ATTACHMENT_REFERENCE_INVALID'])for(const correction of ['same-tool','other-tool','failed','native-error']){
  const history=[{type:'tool_start',tool:'import_source',args:{fileId:typo}},{type:'tool_error',tool:'import_source',error:correction==='native-error'?'Native file failed to decode':'只能读取用户已附加的文件或文件夹',...(correction==='native-error'?{}:code?{code}:{})}];
  let step=0;const a=new AgentTask({think:async()=>step++===0?{kind:'tool',tool:correction==='other-tool'?'read_document':'import_source',message:'Use exact current ID',arguments:JSON.stringify({fileId:correct}),questions:[]}:complete,execute:async()=>{if(correction==='failed')throw Error('Native failure');return {fileIndex:0,files:[]};}});
  a.restoreContinuation({id:'prior',mode:'local',request:'Preserve task',status:'failed',history,files:[{id:correct}]});a.followUp('Continue');await a.runPromise;
  assert.equal(a.current.status,correction==='same-tool'?'completed':'failed',code+' '+correction);
  assert.equal(a.current.history.filter(h=>h.type==='tool_error').length,correction==='failed'?2:1);
 }
});
