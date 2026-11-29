const {test}=require('node:test'),assert=require('node:assert/strict');
const {startRendererRpc}=require('../services/agent-renderer-rpc.cjs');
function fixture(tool='inspect_product_template'){
 const pending=new Map(),task={id:'task',currentTool:tool,progress:{label:'核对表格'},reviewProfile:'design'},sent=[];let timeout,time=100,interval,cleared=0;
 const promise=startRendererRpc({pending,task,tool,args:{fileIndex:0},send:m=>sent.push(m),now:()=>time,setTimer:(fn,ms)=>{timeout=fn;interval=ms;return 7;},clearTimer:()=>cleared++});
 return {pending,task,sent,promise,get interval(){return interval},get cleared(){return cleared},expire(){time+=30*60*1000;timeout();}};
}
test('renderer timeout retains finite deadline and last real stage with backend-neutral uncertain advice',async()=>{
 const f=fixture(),entry=[...f.pending.values()][0];entry.lastProgress={label:'检查嵌套模板对象'};assert.equal(f.interval,1800000);
 const rejection=assert.rejects(f.promise,e=>e.uncertain===true&&/检查模板/.test(e.message)&&/检查嵌套模板对象/.test(e.message)&&/1800 秒/.test(e.message)&&e.message.includes(f.sent[0].id)&&!/Adobe/.test(e.message));
 f.expire();await rejection;assert.equal(f.pending.size,0);
 // A late result cannot resurrect or settle the timed-out RPC.
 entry.resolve({saved:1});assert.equal(f.pending.size,0);assert.equal(f.sent.length,1);
});
test('timeout does not borrow a subsequent tools progress',async()=>{
 const f=fixture();f.task.currentTool='export_files';f.task.progress={label:'unrelated'};const rejection=assert.rejects(f.promise,e=>/尚未收到/.test(e.message)&&!/unrelated/.test(e.message));f.expire();await rejection;
});
test('normal RPC resolves once and expired timer cannot affect the next operation',async()=>{
 const f=fixture('export_files'),id=f.sent[0].id,entry=f.pending.get(id);assert.equal(f.sent[0].args.reviewProfile,'design');f.pending.delete(id);entry.resolve({saved:1});assert.deepEqual(await f.promise,{saved:1});f.expire();assert.equal(f.pending.size,0);
});
test('send failure clears pending timer and does not claim unknown execution',async()=>{
 let cleared=0;const pending=new Map();await assert.rejects(startRendererRpc({pending,task:{id:'task'},tool:'preview',args:{},send:()=>{throw Error('window unavailable')},setTimer:()=>42,clearTimer:id=>{assert.equal(id,42);cleared++;}}),e=>e.message==='window unavailable'&&!e.uncertain);assert.equal(cleared,1);assert.equal(pending.size,0);
});
