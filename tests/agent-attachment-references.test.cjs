const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createAttachments}=require('../services/agent-attachments.cjs');
const {attachmentRef,prepareOperations}=require('../services/agent-attachment-references.cjs');
async function fixture(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'attachment-refs-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const store=createAttachments();await fs.writeFile(path.join(dir,'source.ai'),'source');const f=await store.register(path.join(dir,'source.ai'));const task={id:'old-task',executionScope:'original-scope',files:[f]};return {dir,store,f,task};}
test('short refs remain exact across order, supplements and restored task directories; another task cannot use them',async t=>{
 const {dir,store,f,task}=await fixture(t),ref=attachmentRef(task,f);assert.match(ref,/^att:[a-f0-9]{12}$/);assert.equal((await store.get(ref,task)).id,f.id);
 await fs.writeFile(path.join(dir,'other.ai'),'other');const other=await store.register(path.join(dir,'other.ai'));task.files.unshift(other);assert.equal((await store.get(ref,task)).id,f.id);
 const restored=createAttachments(),continued={...task,id:'new-task'};await restored.restore(task.files);assert.equal((await restored.get(ref,continued)).id,f.id);
 await assert.rejects(store.get(ref,{...task,id:'another-task',executionScope:'another-scope'}),e=>e.code==='ATTACHMENT_REFERENCE_INVALID');
 await assert.rejects(store.get(ref,{...task,files:[other]}));await assert.rejects(store.get(ref));
});
test('batch preflight canonicalizes every reference before any operation; wrong later ref prevents earlier write',async t=>{
 const {store,f,task}=await fixture(t),ref=attachmentRef(task,f);let executed=0;
 const input=[{tool:'edit_text',args:{layerKey:'existing',text:'Approved'}},{tool:'import_source',args:{fileId:ref.slice(0,-1)+'x'}}];
 await assert.rejects((async()=>{const ready=await prepareOperations(input,task,(id,current)=>store.get(id,current));for(const op of ready)executed++;})(),e=>e.code==='ATTACHMENT_REFERENCE_INVALID');assert.equal(executed,0);
 const ready=await prepareOperations([{tool:'configure_product_template',args:{sourceFileId:ref,workbookFileId:ref,templates:[{templateFileId:ref,gifts:{directoryFileId:ref}}]}}],task,(id,current)=>store.get(id,current));assert.equal(ready[0].args.sourceFileId,f.id);assert.equal(ready[0].args.templates[0].gifts.directoryFileId,f.id);
 assert.equal(input[1].args.fileId.endsWith('x'),true);
});
test('folder discovery and resume preserve refs; stale files still reject; identical names never merge',async t=>{
 const {dir,store,task,f}=await fixture(t);await fs.mkdir(path.join(dir,'folder'));await fs.writeFile(path.join(dir,'folder','source.ai'),'second');const root=await store.register(path.join(dir,'folder'));task.files.push(root);
 const listing=await store.list({fileId:attachmentRef(task,root)},task),child=listing.items[0];assert.ok(child.attachmentRef);assert.notEqual(child.attachmentRef,attachmentRef(task,f));assert.equal((await store.get(child.attachmentRef,task)).id,child.id);
 const resumed=createAttachments();await resumed.restore(task.files,[{result:listing}]);assert.equal((await resumed.get(child.attachmentRef,{...task,id:'next'})).id,child.id);
 await fs.writeFile(child.path,'changed bytes');await assert.rejects(resumed.get(child.attachmentRef,task),/已变化/);
});
test('read batches use same validation and error hints survive IPC without unrelated file details',async t=>{
 const {store,f,task}=await fixture(t),ref=attachmentRef(task,f),get=(id,current)=>store.get(id,current);
 const ready=await prepareOperations([{tool:'read_batch',args:{queries:[{tool:'read_document',arguments:{fileId:ref}}]}}],task,get);assert.equal(ready[0].args.queries[0].arguments.fileId,f.id);
 try{await get('bad',task);assert.fail();}catch(e){const details=require('../services/operation-error.cjs').errorDetails(e);assert.equal(details.availableAttachments[0].attachmentRef,ref);assert.equal(details.availableAttachments[0].path,undefined);}
});

test('missing required reference also prevents earlier operations without guessing from one attachment',async t=>{
 const {store,task}=await fixture(t);let executed=0;await assert.rejects((async()=>{const ready=await prepareOperations([{tool:'edit_text',args:{layerKey:'x'}},{tool:'import_source',args:{}}],task,(id,current)=>store.get(id,current));executed+=ready.length;})(),e=>e.code==='ATTACHMENT_REFERENCE_INVALID');assert.equal(executed,0);
});
