const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createArtboardOperations}=require('../services/agent-artboards.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
test('more than three representative variants remain pageable without creating or hiding extra work',async()=>{let runs=0;const plan={operation:'edit',boards:Array.from({length:5},(_,i)=>({name:'SKU'+i,mode:'duplicate',templateId:i,changes:[]})),productTemplate:{templates:Array.from({length:5},(_,i)=>({templateFileId:'t'+i,scanId:'s'+i,template:{path:'template'+i}})),requests:Array.from({length:5},(_,i)=>({boardId:i,templateFileId:'t'+i,scanId:'s'+i,actions:[]}))}},operate=createArtboardOperations({directory:()=>'.',visual:async(_r,input)=>({boardName:input.boardName}),run:async({prepared,previewBoardIds})=>{if(prepared)return prepared;runs++;return {partial:true,boards:plan.boards.filter(b=>previewBoardIds.includes(b.templateId)),boardReuse:previewBoardIds.map(boardId=>({boardId,key:'key'+boardId}))};}}),input={source:{path:'source',fingerprint:'original'},plan,action:'preview'},task={id:'representatives'};const first=await operate(input,task);assert.deepEqual(first.shownBoards,['SKU0','SKU1','SKU2']);assert.equal(first.nextOffset,3);const second=await operate({...input,offset:first.nextOffset},task);assert.deepEqual(second.shownBoards,['SKU3','SKU4']);assert.equal(second.nextOffset,null);assert.equal(runs,1);});
test('actual operation routing samples two of nine, completes seven, then rebuilds only four changed template boards',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'incremental-operations-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const policy=require('../services/template-board-work.cjs'),trace=[];
 const plan={operation:'edit',documentName:'Delivery',boards:Array.from({length:9},(_,i)=>({name:'SKU'+i,templateId:i,mode:'duplicate',box:[i*100,0,100,100],changes:[]})),productTemplate:{templates:[0,1].map(i=>({templateFileId:'t'+i,scanId:'s'+i,template:{path:'template'+i,fingerprint:'h'+i}})),requests:Array.from({length:9},(_,i)=>({boardId:i,templateFileId:'t'+i%2,scanId:'s'+i%2,actions:[],priceStructure:[]}))}};
 const source={path:'original.psb',fingerprint:'original'},task={id:'task1',outputDirectory:dir};
 const operate=createArtboardOperations({directory:()=>path.join(dir,'cache'),requireOutput:async()=>{},visual:async(_r,input)=>({boardName:input.boardName}),run:async({source,plan,directory,prepared,previewBoardIds,reusableBoards})=>{
  if(prepared)return {...prepared,reused:true};const valid=await policy.validBoardWork(source,plan,reusableBoards,hashFile),selected=plan.boards.filter(b=>!previewBoardIds||previewBoardIds.includes(b.templateId));
  trace.push({made:selected.filter(b=>!valid.some(r=>r.boardId===b.templateId)).map(b=>b.name),reused:valid.filter(r=>selected.some(b=>b.templateId===r.boardId)).map(r=>r.boardId)});
  await fs.mkdir(directory,{recursive:true});const output=path.join(directory,'result.psb');await fs.writeFile(output,JSON.stringify(selected));const fingerprint=await hashFile(output),boards=[];for(const b of selected){const image=path.join(directory,b.name+'.jpg');await fs.writeFile(image,b.name);boards.push({...b,image});}
  return {format:'PSB',output,fingerprint,boards,partial:!!previewBoardIds,delivery:{reopened:true,verified:true},boardReuse:selected.map(b=>({boardId:b.templateId,key:policy.boardWorkKey(source,plan,b),output,fingerprint,nativeRecord:{templateCheck:{}}}))};
 }});
 const input={source,plan,action:'preview'},preview=await operate(input,task);assert.deepEqual(preview.shownBoards,['SKU0','SKU1']);assert.equal(preview.remainingBoards.length,7);assert.equal(trace[0].made.length,2);
 const delivery=await operate({...input,action:'export'},task);assert.equal(delivery.boards.length,9);assert.equal(trace[1].made.length,7);assert.equal(trace[1].reused.length,2);
 const changed=structuredClone(plan);changed.productTemplate.requests.filter(r=>r.templateFileId==='t1').forEach(r=>r.actions.push({mode:'layout',x:10}));await operate({...input,plan:changed,action:'export'},task);assert.equal(trace[2].made.length,4);assert.equal(trace[2].reused.length,5);
 await operate({...input,plan:changed,action:'export'},task);assert.equal(trace.length,3,'repeat export must not recompose');
 const snapshot=JSON.parse(JSON.stringify(operate.capture(task.id)));operate.restore(snapshot);await operate({...input,plan:changed,action:'export'},{...task,id:'continued',executionScope:task.id});assert.equal(trace.length,3,'history continuation must preserve prepared copy');
 await operate({...input,action:'export'},{...task,id:'task2'});assert.equal(trace[3].made.length,9,'independent tasks cannot borrow old results');
});
test('invalid output and verification before delivery stop before expensive native work',async()=>{
 let runs=0;const operate=createArtboardOperations({run:async()=>{runs++;return {boards:[{name:'One'}]};},directory:()=>'.',requireOutput:async()=>{throw Error('输出位置不可用');}}),input={source:{path:'fixture.psb',fingerprint:'h'},plan:{},action:'export'},task={id:'isolated'};
 await assert.rejects(operate(input,task),/输出位置/);assert.equal(runs,0);
 // Preview validates inputs before the view selection, so it establishes the
 // prepared cache even though this deliberately empty visual is invalid.
 await assert.rejects(operate({...input,action:'preview',boardName:'Missing'},task),/画板名称/);assert.equal(runs,1);
 await assert.rejects(operate({...input,action:'verify'},task),/尚未导出/);assert.equal(runs,1);
});
test('artboard export reuses native work without overwriting another result, verifies delivered bytes, and isolates tasks',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'artboard-export-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));let nativeRuns=0;const source=path.join(dir,'source.psb');await fs.writeFile(source,'original');const sourceFingerprint=await hashFile(source);
 const run=async({source:s,prepared,directory})=>{assert.equal(await hashFile(s.path),s.fingerprint,'source fingerprint must still match');if(prepared)return {...prepared,reused:true};nativeRuns++;await fs.mkdir(directory,{recursive:true});const output=path.join(directory,'draft.psd'),image=path.join(directory,'board.jpg');await fs.writeFile(output,'editable output');await fs.writeFile(image,'proof bytes');return {output,fingerprint:await hashFile(output),format:'PSD',boards:[{name:'One',box:[0,0,100,100],image}],delivery:{verified:true,reopened:true}};};
 const operate=createArtboardOperations({run,directory:()=>path.join(dir,'cache'),requireOutput:async d=>assert.equal(d,dir)}),input={action:'export',source:{path:source,fingerprint:sourceFingerprint},plan:{documentName:'Named'}},task={id:'task-one',outputDirectory:dir};
 const first=await operate(input,task);assert.equal(nativeRuns,1);assert.equal(path.basename(first.output),'Named.psd');assert.equal(first.delivery.boards[0].image,first.boards[0].image);const repeat=await operate(input,task);assert.equal(repeat.reused,true);assert.equal(nativeRuns,1);assert.equal(repeat.output,first.output);assert.equal((await operate({...input,action:'verify'},task)).verified,true);
 await fs.writeFile(first.boards[0].image,'changed proof');await assert.rejects(operate({...input,action:'verify'},task),/交付文件已变化/);await assert.rejects(operate(input,task),/未覆盖/);assert.equal(await fs.readFile(first.boards[0].image,'utf8'),'changed proof');
 await assert.rejects(operate({...input,action:'verify'},{...task,id:'task-two'}),/缓存已失效/);const second=await operate(input,{...task,id:'task-two'});assert.equal(nativeRuns,2);assert.notEqual(second.output,first.output);await fs.writeFile(source,'source changed');await assert.rejects(operate(input,task),/source fingerprint/);
});

test('template preview keeps source identity across output renumbering, cache and restore',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'source-output-board-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const {selectBoard,boardFields}=require('../board-identity.cjs');
 const artboards=[1,2,3].map((id,i)=>({id,name:'Same',box:[i*350,0,300,250]}));
 const plan={operation:'edit',documentName:'Deleted-first',boards:artboards.slice(1).map(b=>({name:b.name,templateId:b.id,mode:'duplicate',box:b.box,changes:[]})),productTemplate:{templates:[{templateFileId:'t',scanId:'s',template:{path:'template'}}],requests:[{boardId:2,templateFileId:'t',scanId:'s',actions:[]}]}};
 let runs=0;const visual=async(entry,q)=>{const b=selectBoard(entry.boards,q);return {...boardFields(b),sourceBoardId:b.sourceBoardId,image:b.image,bytes:await fs.readFile(b.image,'utf8')};};
 const deps={directory:()=>dir,requireOutput:async()=>{},visual,run:async({prepared,directory,previewBoardIds})=>{
  runs++;if(prepared)return {...prepared,reused:true};await fs.mkdir(directory,{recursive:true});const output=path.join(directory,'result.ai');await fs.writeFile(output,'native');
  const boards=[];for(const [i,b]of plan.boards.entries()){if(previewBoardIds&&!previewBoardIds.includes(b.templateId))continue;const image=path.join(directory,`source-${b.templateId}.jpg`);await fs.writeFile(image,`source-${b.templateId}`);boards.push({name:b.name,boardId:i+1,boardKey:'id:'+(i+1),sourceBoardId:b.templateId,box:b.box,crop:b.box,image});}
  return {boards,partial:!!previewBoardIds,boardReuse:boards.map(b=>({boardId:b.sourceBoardId,key:'reuse-'+b.sourceBoardId})),output,fingerprint:await hashFile(output),format:'AI'};
 }};
 let operate=createArtboardOperations(deps);const input={source:{path:'source.ai',fingerprint:'original'},plan,artboards,action:'preview'},task={id:'source-output',outputDirectory:dir};
 const assertMissing=async()=>{const before=runs;await assert.rejects(operate({...input,boardId:1},task),/未找到/);await assert.rejects(operate({...input,boardKey:'id:1'},task),/未找到/);await assert.rejects(operate({...input,boardName:'Same'},task),/不唯一/);assert.equal(runs,before,'invalid source must fail before native work');};
 await assertMissing();
 let r=await operate({...input,boardId:2},task);assert.equal(r.visuals[0].sourceBoardId,2);assert.equal(r.visuals[0].boardId,1);assert.equal(r.visuals[0].bytes,'source-2');await assertMissing();
 r=await operate({...input,boardKey:'id:3'},task);assert.equal(r.visuals[0].sourceBoardId,3);assert.equal(r.visuals[0].boardId,2);await assertMissing();
 const exported=await operate({...input,action:'export'},task);assert.deepEqual(exported.boards.map(b=>[b.sourceBoardId,b.boardId]),[[2,1],[3,2]]);
 for(let restored=0;restored<2;restored++){
  if(restored){const snapshot=JSON.parse(JSON.stringify(operate.capture(task.id)));operate=createArtboardOperations(deps);operate.restore(snapshot);}
  await assertMissing();
  const outputPreview=await operate({...input,boardScope:'output',boardId:1},task);assert.equal(outputPreview.visuals[0].sourceBoardId,2);
  const collision=await operate({...input,boardScope:'output',boardId:2},task);assert.equal(collision.visuals[0].sourceBoardId,3);
  await assertMissing();
  for(const source of [2,3]){const preview=await operate({...input,boardId:source},task);assert.equal(preview.visuals[0].sourceBoardId,source);assert.equal(preview.visuals[0].bytes,'source-'+source);const v=await operate({...input,action:'visual',boardId:source-1},task);assert.equal(v.sourceBoardId,source);assert.equal(v.image,exported.boards[source-2].image);assert.equal(v.bytes,'source-'+source);}
  await assert.rejects(operate({...input,action:'visual',boardName:'Same'},task),/不唯一/);
  await assert.rejects(operate({...input,action:'visual',boardScope:'source',boardId:2},task),/输出画板身份/);
 }
});
test('native operation paths stay flat while task caches remain isolated and restorable',async()=>{
 const root=path.resolve('work','long-profile-'+'x'.repeat(80),'artboard-compositions'),dirs=[];
 const deps={directory:()=>root,visual:async()=>({}),run:async({directory,prepared})=>{dirs.push(directory);return prepared||{boards:[{name:'One',boardId:1,box:[0,0,10,10]}]};}};
 let op=createArtboardOperations(deps);const input={source:{path:'source.ai',fingerprint:'hash'},plan:{},action:'preview'};
 await op(input,{id:'first'});const saved=JSON.parse(JSON.stringify(op.capture('first')));await op(input,{id:'second'});
 assert.equal(saved.cache.length,1);assert.equal(op.capture('second').cache.length,1);
 op=createArtboardOperations(deps);op.restore(saved);await op(input,{id:'first'});
 assert.equal(op.capture('first').cache.length,1);assert.equal(new Set(dirs).size,3);
 for(const d of dirs){assert.equal(path.dirname(d),root);assert.match(path.basename(d),/^op-[a-f0-9-]{36}$/);assert(d.length<root.length+41);}
});
test('image replacement cache upgrade does not reuse an older appearance result',async()=>{
 const crypto=require('node:crypto'),scope='old-image-task',source={path:'source.ai',fingerprint:'h'},plan={imageReplacement:{}};
 const oldKey=crypto.createHash('sha256').update(JSON.stringify([0,scope,source.path,source.fingerprint,plan])).digest('hex');let seen;
 const op=createArtboardOperations({directory:()=>'.',visual:async()=>({}),run:async({prepared})=>{seen=prepared;return {boards:[{name:'One',boardId:1,box:[0,0,10,10]}]};}});
 op.restore({schema:1,scope,cache:[[oldKey,{boards:[{name:'Old',boardId:1}],reused:true}]]});await op({source,plan,action:'preview'},{id:scope});assert.equal(seen,undefined);
});
