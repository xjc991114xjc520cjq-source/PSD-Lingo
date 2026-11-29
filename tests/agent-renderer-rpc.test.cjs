const {test}=require('node:test'),assert=require('node:assert/strict');
const {startRendererRpc,settleRendererRpc}=require('../services/agent-renderer-rpc.cjs');

test('real changing progress across multi-batch audit exceeds total deadline and settles exactly once',async()=>{
 const pending=new Map(),latePending=new Map();let time=0,id,timer;
 const promise=startRendererRpc({pending,latePending,task:{id:'t'},tool:'export_files',args:{},send:m=>id=m.id,now:()=>time,setTimer:fn=>(timer=fn,1),clearTimer:()=>{}});
 const entry=pending.get(id);for(let batch=1;batch<=9;batch++){time+=10*60*1000;entry.touch({label:'独立审验',current:batch,total:9});timer();assert.equal(pending.size,1);}
 assert.equal(time,90*60*1000);assert.equal(settleRendererRpc({pending,latePending,id,currentTaskId:'t',result:{ok:true,value:{saved:1}},clearTimer:()=>{}}),true);assert.deepEqual(await promise,{saved:1});assert.equal(settleRendererRpc({pending,latePending,id,currentTaskId:'t',result:{ok:true,value:{saved:2}}}),false);
});
test('identical heartbeat does not mask a stall; late result is retained under original task without replay',async()=>{
 const pending=new Map(),latePending=new Map(),late=[];let time=0,id,timer,sends=0;
 const promise=startRendererRpc({pending,latePending,task:{id:'original'},tool:'export_files',args:{},onLate:r=>late.push(r),send:m=>{id=m.id;sends++;},now:()=>time,setTimer:fn=>(timer=fn,1),clearTimer:()=>{}});
 const rejection=assert.rejects(promise,e=>e.uncertain===true&&!e.message.includes('Adobe'));const entry=pending.get(id);entry.touch({label:'审验'});time=20*60*1000;assert.equal(entry.touch({label:'审验'}),false);time=30*60*1000;timer();await rejection;assert.equal(latePending.size,1);
 assert.equal(settleRendererRpc({pending,latePending,id,currentTaskId:'new-task',result:{ok:true,value:{saved:1}},clearTimer:()=>{}}),false);assert.equal(late[0].taskId,'original');assert.equal(late[0].value.saved,1);assert.equal(sends,1);assert.equal(pending.size,0);assert.equal(latePending.size,0);
});
test('task switch retains old result and cannot resolve a new task operation',async()=>{
 const pending=new Map(),latePending=new Map(),late=[];let id;
 const p=startRendererRpc({pending,latePending,task:{id:'old'},tool:'preview',args:{},send:m=>id=m.id,onLate:r=>late.push(r),setTimer:()=>1,clearTimer:()=>{}});const rejected=assert.rejects(p,e=>e.uncertain===true);
 assert.equal(settleRendererRpc({pending,latePending,id,currentTaskId:'different',result:{ok:true,value:{images:['old']}},clearTimer:()=>{}}),false);await rejected;assert.equal(late[0].taskId,'old');assert.equal(pending.size,0);
});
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
