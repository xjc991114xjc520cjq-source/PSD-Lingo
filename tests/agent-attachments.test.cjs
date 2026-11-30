const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createAttachments}=require('../services/agent-attachments.cjs');
const {errorDetails,restoreError}=require('../services/operation-error.cjs');
async function fixture(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'agent-folder-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return {dir,store:createAttachments()};}
test('invalid attachment reference gives exact current-task IDs without guessing, reading or exposing other tasks',async t=>{
 const {dir,store}=await fixture(t);await fs.writeFile(path.join(dir,'source.ai'),'unread artwork');await fs.writeFile(path.join(dir,'other.ai'),'other task');
 const source=await store.register(path.join(dir,'source.ai')),other=await store.register(path.join(dir,'other.ai')),task={files:[source]};
 for(const typo of ['dc898ea0-9b30-4f19-b057-1b9f1da88662',undefined])await assert.rejects(store.get(typo,task),e=>{
  for(let i=0;i<3;i++)e=restoreError(JSON.parse(JSON.stringify({error:e.message,...errorDetails(e)})));
  assert.equal(e.code,'ATTACHMENT_REFERENCE_INVALID');assert.equal(e.totalAttachments,1);assert.deepEqual(e.availableAttachments,[{fileId:source.id,name:'source.ai',type:'file'}]);assert.equal(e.recovery.tool,'attachments');
  assert.equal(e.message.includes(dir),false);assert.equal(e.message.includes(other.id),false);assert.equal(e.message.includes('unread artwork'),false);return true;
 });
 await assert.rejects(store.get(other.id,task),/不属于本任务/);assert.equal((await store.get(source.id,task)).id,source.id);
 await assert.rejects(store.get('unknown'),e=>{assert.deepEqual(e.availableAttachments,[]);return true;});
});
test('folder registration passes only a path, then discovers nested originals on demand',async t=>{
 const {dir,store}=await fixture(t);await fs.mkdir(path.join(dir,'nested'));const source=path.join(dir,'nested','source.ai');await fs.writeFile(source,'PRIVATE ARTWORK CONTENT');
 const root=await store.register(dir),task={files:[root]};assert.equal(root.type,'folder');assert.equal(root.bytes,0);assert.equal(JSON.stringify(root).includes('PRIVATE'),false);assert.equal(root.items,undefined);
 assert.equal(root.fileId,root.id);const first=await store.list({fileId:root.fileId},task);assert.equal(first.fileId,root.fileId);const nested=first.items[0];assert.equal(nested.type,'folder');const second=await store.list({fileId:nested.fileId},task);assert.equal(second.items[0].fileId,second.items[0].id);assert.equal(second.items[0].path,source);assert.equal(second.items[0].rootId,root.id);assert.equal((await store.get(second.items[0].fileId,task)).path,source);
 await assert.rejects(store.get(second.items[0].id,{files:[]}),/不属于本任务/);
});
test('directory contents stay fresh, changed files require fresh references, pagination is bounded',async t=>{
 const {dir,store}=await fixture(t),root=await store.register(dir),task={files:[root]};await fs.writeFile(path.join(dir,'a.txt'),'old');await fs.writeFile(path.join(dir,'b.txt'),'second');
 const page=await store.list({fileId:root.id,limit:1},task);assert.equal(page.total,2);assert.equal(page.nextOffset,1);assert.equal((await store.list({fileId:root.id,offset:1,limit:1},task)).items[0].name,'b.txt');
 await fs.writeFile(path.join(dir,'a.txt'),'updated content');await assert.rejects(store.get(page.items[0].id,task),/已变化/);assert.notEqual((await store.list({fileId:root.id},task)).items[0].id,page.items[0].id);
 await assert.rejects(store.list({fileId:root.id,limit:101},task),/分页/);
});
test('folder browsing does not follow junctions or grant unsupported binaries',async t=>{
 const {dir,store}=await fixture(t);await fs.mkdir(path.join(dir,'real'));await fs.symlink(path.join(dir,'real'),path.join(dir,'linked'),'junction');await fs.writeFile(path.join(dir,'unsafe.exe'),'binary');
 const root=await store.register(dir),list=await store.list({fileId:root.id},{files:[root]});for(const name of ['linked','unsafe.exe']){const entry=list.items.find(x=>x.name===name);assert.equal(entry.readable,false);assert.equal(entry.id,undefined);}
});

test('restart continuation restores original attachment and nested IDs without widening access',async t=>{
 const {dir,store}=await fixture(t);await fs.writeFile(path.join(dir,'copy.txt'),'Approved');const root=await store.register(dir),listing=await store.list({fileId:root.id},{files:[root]}),child=listing.items[0];const restarted=createAttachments();await restarted.restore([root],[{type:'tool_result',result:listing}]);assert.equal((await restarted.get(child.id,{files:[root]})).path,child.path);await assert.rejects(restarted.get(child.id,{files:[]}),/不属于/);
 await fs.writeFile(child.path,'Changed copy');await assert.rejects(createAttachments().restore([root],[{result:listing}]),/已变化/);
 const outside=path.join(path.dirname(dir),path.basename(dir)+'-outside.txt');await fs.writeFile(outside,'Outside');t.after(()=>fs.rm(outside,{force:true}));const stat=await fs.stat(outside);await assert.rejects(createAttachments().restore([root],[{id:'escape',path:outside,rootId:root.id,type:'file',bytes:stat.size,mtimeMs:stat.mtimeMs}]),/移出授权/);
});

test('discovered template and gift directory remain usable after restoring the folder-only task',async t=>{
 const {dir,store}=await fixture(t);await fs.mkdir(path.join(dir,'gifts'));await fs.writeFile(path.join(dir,'template.psb'),'template');await fs.writeFile(path.join(dir,'gifts','gift.png'),'gift');
 const root=await store.register(dir),task={files:[root]},listing=await store.list({fileId:root.fileId},task),template=listing.items.find(x=>x.name==='template.psb'),gifts=listing.items.find(x=>x.name==='gifts');
 const restored=createAttachments();await restored.restore(task.files,[{result:listing}]);const file=(id,current)=>restored.get(id,current),{resolveTemplateInputs,validateTemplateAttachments}=require('../services/agent-template-inputs.cjs');
 const input=await resolveTemplateInputs({templateFileId:template.fileId,gifts:{directoryFileId:gifts.fileId}},file,task,{hashInputs:false});assert.equal(input.templateInput.path,template.path);assert.equal(input.args.gifts.directory,gifts.path);
 await validateTemplateAttachments({template:input.templateInput,decisions:{templateFileId:template.fileId,gifts:input.args.gifts}},file,task);
 const giftListing=await restored.list({fileId:gifts.fileId},task);assert.equal((await file(giftListing.items[0].fileId,task)).name,'gift.png');await assert.rejects(resolveTemplateInputs({templateFileId:template.fileId},file,{files:[]},{hashInputs:false}),/不属于本任务/);
});
