const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createResultContext}=require('../services/agent-result-context.cjs');
async function fixture(t){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'result-context-')),task={id:'original-task'};t.after(()=>fs.rm(directory,{recursive:true,force:true}));return {directory,task,context:createResultContext({directory,task})};}
test('large Unicode result is losslessly paged and selectively addressed without executing production',async t=>{
 const {context,task}=await fixture(t),raw={fileIndex:2,rows:Array.from({length:900},(_,i)=>({id:i,text:'键帽😀白色/'.repeat(12)})),saved:1};const before=JSON.stringify(raw),p=await context.project(raw,{tool:'workspace'});
 assert.equal(p.fileIndex,2);assert.equal(p.saved,1);assert.equal(p.rows.itemCount,900);assert.ok(JSON.stringify(p).length<1000);let offset=0,text='';do{const page=await context.read({reference:p.rows.resultReference,jsonPointer:p.rows.jsonPointer,offset,limit:173});text+=page.text;offset=page.nextOffset;}while(offset!==null);assert.deepEqual(JSON.parse(text),raw.rows);
 const selected=await context.read({reference:p.rows.resultReference,jsonPointer:'/rows/899/text'});assert.equal(JSON.parse(selected.text),raw.rows[899].text);assert.equal(JSON.stringify(raw),before);assert.ok(task.performance.contextDelivery.byTool.workspace.fields['tool:/rows'].rawBytes>100000);
});
test('results survive new context instance and continuation lineage, reject unrelated tasks and tampering',async t=>{
 const {context,directory,task}=await fixture(t),raw={layers:['x'.repeat(30000)]},p=await context.project(raw),ref=p.layers.resultReference;
 const restored=createResultContext({directory,task:{id:'continued-task',executionScope:task.id}});assert.ok((await restored.read({reference:ref,jsonPointer:'/layers/0'})).text.startsWith('"xxx'));
 await assert.rejects(createResultContext({directory,task:{id:'independent-task'}}).read({reference:ref}),/不属于/);
 const [scope,digest]=ref.split(':');await fs.writeFile(path.join(directory,'result-context',scope,digest+'.json'),'{}');await assert.rejects(restored.read({reference:ref}),/摘要不符/);
});
test('analysis, approvals, failures and images remain complete while ordinary siblings become references',async t=>{
 const {context}=await fixture(t),full='完整要求'.repeat(10000),raw={analysisRequired:{prompt:full,outputSchema:{description:full},images:[full]},approved:{recordId:'A',target:full},errors:[{message:full}],layers:['x'.repeat(40000)]};const p=await context.project(raw);assert.deepEqual(p.analysisRequired,raw.analysisRequired);assert.deepEqual(p.approved,raw.approved);assert.deepEqual(p.errors,raw.errors);assert.ok(p.layers.resultReference);
 const nested=await context.project({rows:[{id:1,approval:{target:full},geometry:'y'.repeat(40000)}]});assert.equal(nested.rows[0].approval.target,full);assert.ok(nested.rows[0].geometry.resultReference);
});
test('history retains every user event, question and analysis answer with original ledger unchanged',async t=>{
 const {context}=await fixture(t),history=[{event:0,type:'user_supplement',text:'要求'.repeat(10000)},{event:1,type:'user_answer',answers:{a:'批准'.repeat(10000)}},{event:2,type:'tool_error',error:'错误'.repeat(10000)},{event:3,type:'analysis_answer',answer:'内容'.repeat(10000)},{event:4,type:'tool_result',tool:'workspace',result:{layers:['x'.repeat(30000)]}}],data={originalRequest:'不得遗漏',history},snapshot=structuredClone(data);const p=await context.taskData(data);assert.deepEqual(p.history.slice(0,4),history.slice(0,4));assert.ok(p.history[4].result.layers.resultReference);assert.deepEqual(data,snapshot);
});
test('JSON pointer rejects absent/inherited keys, bad pagination, cross task path and missing blobs',async t=>{
 const {context}=await fixture(t),{reference}=await context.capture({'a/b':{'~key':'😀'.repeat(7000)}});const p=await context.read({reference,jsonPointer:'/a~1b/~0key',limit:2});assert.equal(p.nextOffset,3);await assert.rejects(context.read({reference,jsonPointer:'/constructor'}),/不存在/);await assert.rejects(context.read({reference,jsonPointer:'/a~2b'}),/无效/);await assert.rejects(context.read({reference,limit:12001}),/无效/);await assert.rejects(context.read({reference,offset:-1}),/无效/);await assert.rejects(context.read({reference:'../../x'}),/不属于/);await assert.rejects(context.read({reference:reference.slice(0,65)+'0'.repeat(64)}),/不存在/);
});
test('content identity and byte metrics are deterministic, refs never replace small controls',async t=>{
 const {context,task}=await fixture(t),raw={fileIndex:0,qualityPassed:true,failed:0,layers:Array.from({length:3000},(_,id)=>({id,name:'layer '+id,box:[id,0,30,20]}))};const a=await context.project(raw,{tool:'preview'}),b=await context.project(raw,{tool:'preview'});assert.deepEqual(a,b);assert.equal(a.qualityPassed,true);assert.equal(a.failed,0);const m=task.performance.contextDelivery;assert.equal(m.unit,'utf8-bytes');assert.equal(m.rawBytes,2*Buffer.byteLength(JSON.stringify(raw)));assert.equal(m.deliveredBytes,2*Buffer.byteLength(JSON.stringify(a)));assert.ok(m.deliveredBytes<m.rawBytes/100);
});
test('field and item selection omits internal trees on delivery, original remains exactly retrievable',async t=>{
 const {context}=await fixture(t),raw={layers:Array.from({length:54},(_,id)=>({id,text:'产品 '+id,boardKey:'id:'+id,box:[id,0,10,20],engineNode:{raw:'x'.repeat(30000)}}))},p=await context.project(raw);
 const page=await context.read({reference:p.layers.resultReference,jsonPointer:'/layers',start:40,count:10,fields:['id','text','boardKey','box']});assert.equal(page.nextArrayOffset,50);assert.equal(page.totalItems,54);assert.deepEqual(JSON.parse(page.text),raw.layers.slice(40,50).map(({id,text,boardKey,box})=>({id,text,boardKey,box})));assert.ok(!page.text.includes('engineNode'));
 const original=await context.read({reference:p.layers.resultReference,jsonPointer:'/layers/49/engineNode/raw',offset:29995});assert.equal(original.text,'xxxxxx"');await assert.rejects(context.read({reference:p.layers.resultReference,jsonPointer:'/layers',fields:['id','id']}),/无效/);await assert.rejects(context.read({reference:p.layers.resultReference,jsonPointer:'/layers',start:0,count:201}),/无效/);
});
test('separate Node process can retrieve persisted results after restart using original task lineage',async t=>{
 const {context,directory,task}=await fixture(t),{reference}=await context.capture({text:'重启后保留😀',fileIndex:0});
 const {execFile}=require('node:child_process'),{promisify}=require('node:util');const script="const {createResultContext}=require(process.argv[1]);createResultContext({directory:process.argv[2],task:{id:'new',executionScope:process.argv[3]}}).read({reference:process.argv[4],jsonPointer:'/text'}).then(v=>process.stdout.write(v.text)).catch(e=>{console.error(e.message);process.exitCode=1});";
 const result=await promisify(execFile)(process.execPath,['-e',script,path.resolve(__dirname,'../services/agent-result-context.cjs'),directory,task.id,reference],{windowsHide:true,shell:false});assert.equal(JSON.parse(result.stdout),'重启后保留😀');
});
test('concurrent content-addressed captures publish only a complete immutable blob',async t=>{
 const {directory,task,context}=await fixture(t),raw={layers:['x'.repeat(900000)]};const refs=await Promise.all(Array.from({length:16},()=>createResultContext({directory,task}).capture(raw)));assert.equal(new Set(refs.map(r=>r.reference)).size,1);const selected=await context.read({reference:refs[0].reference,jsonPointer:'/layers/0',offset:899997});assert.equal(selected.text,'xxxx"');
});
test('production old-task/new-task directories share stable owner storage and migrate prior layout without moving originals',async t=>{
 const {directory}=await fixture(t),{createNativeResultContext}=require('../services/agent-result-context.cjs'),oldTask={id:'old-task'},oldDirectory=path.join(directory,'agent-context',oldTask.id),legacy=createResultContext({directory:oldDirectory,task:oldTask}),stored=await legacy.capture({text:'原结果😀'});
 const newTask={id:'new-task',executionScope:'old-task',continuedFrom:'old-task'},restored=createNativeResultContext({directory:path.join(directory,'agent-context',newTask.id),task:newTask});assert.equal(JSON.parse((await restored.read({reference:stored.reference,jsonPointer:'/text'})).text),'原结果😀');
 const [scope,digest]=stored.reference.split(':');assert.equal(await fs.readFile(path.join(oldDirectory,'result-context',scope,digest+'.json'),'utf8'),stored.json);assert.equal(await fs.readFile(path.join(directory,'agent-context/result-context',scope,digest+'.json'),'utf8'),stored.json);
 const next=createNativeResultContext({directory:path.join(directory,'agent-context/third-task'),task:{id:'third-task',executionScope:'old-task',continuedFrom:'new-task'}});assert.equal((await next.read({reference:stored.reference})).complete,true);await assert.rejects(createNativeResultContext({directory:path.join(directory,'agent-context/independent'),task:{id:'independent'}}).read({reference:stored.reference}),/不属于/);
});
