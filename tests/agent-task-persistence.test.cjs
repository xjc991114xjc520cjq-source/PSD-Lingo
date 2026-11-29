const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createTaskPersistence}=require('../services/agent-task-persistence.cjs');
const tick=()=>new Promise(r=>setImmediate(r));
test('progress checkpoints coalesce while terminal flush preserves complete history and latest progress',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'checkpoint-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const writes=[],p=createTaskPersistence({directory,interval:1000,writeFile:async(_file,data)=>writes.push(JSON.parse(data)),rename:async()=>{}}),task={id:'one',history:[{type:'tool_result',result:'原始结果'.repeat(10000)}]};
 await p.enqueue(task,{...task,status:'running',progress:0},{immediate:true});
 let pending;for(let i=1;i<=100;i++){pending=p.enqueue(task,{...task,status:'running',progress:i});await tick();}
 assert.equal(writes.length,1);task.history.push({type:'user_answer',text:'Do not weaken quality'});
 await p.enqueue(task,{...task,status:'completed',progress:100},{immediate:true});await pending;
 assert.equal(writes.length,2);assert.equal(writes.at(-1).status,'completed');assert.equal(writes.at(-1).progress,100);assert.deepEqual(writes.at(-1).history,task.history);
});
test('pending checkpoint is awaitable without a terminal event; writes arriving during a flush settle',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'checkpoint-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const writes=[];
 let p,added=false;const task={id:'one'},persistence=createTaskPersistence({directory,interval:10,writeFile:async(_file,data)=>{writes.push(JSON.parse(data));if(!added){added=true;p=persistence.enqueue(task,{status:'running',progress:2});}},rename:async()=>{}});
 await persistence.enqueue(task,{status:'running',progress:1},{immediate:true});await p;assert.deepEqual(writes.map(v=>v.progress),[1,2]);
});
test('substantive events bypass checkpoint delay and failure remains visible',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'checkpoint-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));let writes=0;const p=createTaskPersistence({directory,interval:60000,writeFile:async()=>{writes++;if(writes===2)throw Error('disk failure');},rename:async()=>{}}),task={id:'one'};
 await p.enqueue(task,{history:[]},{immediate:true});await p.enqueue(task,{history:[{type:'user_answer'}]},{immediate:true});assert.equal(writes,2);assert.equal(task.persistenceError,'disk failure');
});
