const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const moduleCode=require('esbuild').buildSync({entryPoints:[path.resolve(__dirname,'../renderer/work-action-sessions.js')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,m={exports:{}};vm.runInNewContext(moduleCode,{module:m,exports:m.exports,structuredClone});
const {createWorkActionSessions}=m.exports;
const gate=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
function fixture({beginHook=async()=>{},finishHook=async()=>{}}={}){let state='initial',serial=0;const starts=[],ends=[];const actions=createWorkActionSessions({snapshot:()=>({state}),clone,begin:async o=>{const id=++serial;starts.push({id,...clone(o)});await beginHook(id);return id;},finish:async(id,o)=>{ends.push({id,...clone(o)});await finishHook(id);}});return {actions,starts,ends,set:v=>{state=v;}};}
test('save finish held while immediate open completes: each operation and final snapshot retain their owner',async()=>{
 const saved=gate(),opening=gate(),saveFinish=gate(),f=fixture({finishHook:async id=>{if(id===1){saved.resolve();await saveFinish.promise;}}});
 const a=f.actions.run(async()=>{await f.actions.track('saveProject',{path:'save'},async()=>{f.set('saved');return 'saved-file';});},{action:'saveProject'});
 await saved.promise;assert.equal(f.actions.active,false);
 const b=f.actions.run(async()=>{f.set('opening');opening.resolve();const value=await f.actions.track('loadProject',{path:'open'},async()=>({file:'loaded'}));f.set('restored');return value;},{action:'openProject'});
 await opening.promise;await b;saveFinish.resolve();await a;
 assert.equal(f.starts.length,2);assert.deepEqual(f.ends.map(e=>[e.id,e.snapshot.state,e.result.operations.map(o=>o.method)]),[[1,'saved',['saveProject']],[2,'restored',['loadProject']]]);assert.equal(f.starts[1].before.state,'saved');
});
test('distinct UI actions serialize their bodies, keep input/result snapshots and survive reverse journal completion',async()=>{
 const first=gate(),started=gate(),journals=[gate(),gate()],f=fixture({finishHook:id=>journals[id-1].promise}),input={path:'original'},result={path:'output'};
 const a=f.actions.run(async()=>{started.resolve();await f.actions.track('saveProject',input,()=>first.promise);f.set('first');},{action:'same'});await started.promise;
 const b=f.actions.run(async()=>{await f.actions.track('loadProject',{path:'second'},async()=>{f.set('second');return 'second';});},{action:'same'});
 assert.equal(f.starts.length,1);input.path='changed';first.resolve(result);while(f.ends.length!==2)await new Promise(r=>setImmediate(r));result.path='changed-later';journals[1].resolve();await b;journals[0].resolve();await a;
 assert.equal(f.starts.length,2);assert.equal(f.ends[0].result.operations[0].input.path,'original');assert.equal(f.ends[0].result.operations[0].result.path,'output');assert.equal(f.ends[0].snapshot.state,'first');assert.equal(f.ends[1].snapshot.state,'second');
});
test('synchronous nested composition shares one record; outstanding calls settle before the owner closes',async()=>{
 const late=gate(),launched=gate(),f=fixture();const running=f.actions.run(async()=>{await f.actions.run(async()=>{void f.actions.track('saveProject',{},()=>late.promise);launched.resolve();},{action:'nested'});f.set('body-done');},{action:'outer'});await launched.promise;assert.equal(f.ends.length,0);late.resolve('late-result');await running;assert.equal(f.starts.length,1);assert.equal(f.ends[0].result.operations[0].result,'late-result');
});
test('sync and async operation errors remain on their original record and do not block later actions',async()=>{
 for(const asyncError of [false,true]){const f=fixture();await assert.rejects(f.actions.run(async()=>{await f.actions.track('saveProject',{},()=>{if(asyncError)return Promise.reject(Error('failed'));throw Error('failed');});},{action:'save'}),/failed/);await f.actions.run(async()=>{await f.actions.track('loadProject',{},async()=>null);},{action:'open'});assert.equal(f.ends[0].error,'failed');assert.equal(f.ends[0].result.operations[0].error,'failed');assert.equal(f.ends[1].result.operations[0].method,'loadProject');}
 const f=fixture();await assert.rejects(f.actions.run(()=>{throw Error('callback failure');},{action:'save'}),/callback failure/);assert.equal(f.ends[0].error,'callback failure');assert.equal(f.actions.active,false);
});
test('begin and journal failures release the body lane without repeating a completed business operation',async()=>{
 for(const phase of ['begin','finish']){let calls=0;const f=fixture({beginHook:async id=>{if(phase==='begin'&&id===1)throw Error('begin failure');},finishHook:async id=>{if(phase==='finish'&&id===1)throw Error('finish failure');}});await assert.rejects(f.actions.run(()=>{calls++;},{action:'first'}),/failure/);await f.actions.run(()=>{calls++;},{action:'second'});assert.equal(calls,phase==='begin'?1:2);assert.equal(f.actions.active,false);}
});
