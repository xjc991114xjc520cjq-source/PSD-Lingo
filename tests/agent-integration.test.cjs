const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {installAgent}=require('../services/agent-integration.cjs');

test('combined image configuration renews nested preview RPC despite outer currentTool identity',async t=>{
 let now=0,next=0;const timers=new Map();
 const f=await fixture(t,{rpcOptions:{now:()=>now,setTimer:(fn,delay)=>{timers.set(++next,{fn,at:now+delay});return next;},clearTimer:id=>timers.delete(id)},onCommand:async(data,invoke)=>{
  if(data.tool==='configure_image_replacement')return {ok:true,value:{changed:true,fileIndex:0}};
  assert.equal(data.tool,'preview');
  for(let current=1;current<=5;current++){now+=10*60000;const r=await invoke('agent-tool-progress',{commandId:data.id,taskId:data.taskId,label:'Native preview',current,total:5});assert.equal(r.value,true);for(const [id,timer]of [...timers])if(timer.at<=now){timers.delete(id);timer.fn();}}
  return {ok:true,value:{evidence:[{stage:'current'}],images:['data:image/png;base64,YQ==']}};
 }});
 const image=path.join(f.directory,'asset.png');await fs.writeFile(image,'fixture');const files=(await f.invoke('agent-files',{paths:[image]})).value;
 f.steps.push({kind:'tool',tool:'configure_image_replacement',arguments:JSON.stringify({fileIndex:0,imageFileId:files[0].id,preview:true}),message:'Prepare copy preview',questions:[]});
 await f.invoke('agent-start',{request:'Replace image',fileIds:files.map(f=>f.id)});await finished(f);
 assert.equal(now,50*60000);assert.ok(!f.last.error.includes('长时间未返回'));assert.ok(f.last.history.some(h=>h.type==='tool_result'&&h.tool==='configure_image_replacement'&&h.result.preview));assert.equal(timers.size,0);
});
async function fixture(t,{output=true,importWorkbook,onCommand,onThink,productMappings,runArtboards,rpcOptions,shell,cancelAi,guard=()=>{}}={}){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'agent-integration-')),handlers={},events={};const file=path.join(directory,'copy.txt');await fs.writeFile(file,'Approved');let selected=[file],steps=[],last,exported=[],commands=[];
 const settings={credentials:async()=>({mode:'api',apiModel:'test',apiKey:'fixture-secret',apiProtocol:'responses',apiBaseUrl:'https://example.invalid/v1'}),get:async()=>({mode:'api',apiModel:'test',executable:'C:/codex.exe',localModel:'local-test'})};
 const safe=fn=>async(_,v)=>{try{return {ok:true,value:await fn(v)}}catch(e){return {ok:false,error:e.message}}};
 const invoke=(name,value)=>handlers[name]({},value);
 const webContents={send:(channel,data)=>{if(channel==='agent-state')last=require('../services/agent-state-publication.cjs').restoreStateFrame(data,last);if(channel==='agent-command'){commands.push(data);queueMicrotask(async()=>{let value;if(onCommand)value=await onCommand(data,invoke);else if(data.tool==='prepare_independent_task')value={ok:true,value:{prepared:true}};else if(data.tool==='export_files')value=await invoke('agent-export',{files:[]});else value={ok:true,value:{files:[]}};events['agent-command-result']({sender:webContents},{id:data.id,ok:value.ok,value:value.value,error:value.error,errorCode:value.errorCode,fileIndex:value.fileIndex});});}}};
 const service=installAgent({rpcOptions,shell,cancelAi,importWorkbook,productMappings,runArtboards,ipcMain:{handle:(n,f)=>handlers[n]=f,on:(n,f)=>events[n]=f},dialog:{showOpenDialog:async()=>({canceled:false,filePaths:selected})},window:()=>({webContents}),dataDirectory:()=>directory,settings:()=>settings,guard,isBusy:()=>false,localEnv:()=>process.env,safe,runPhotoshop:async(plan,dir)=>{exported.push(dir);return {saved:1,failed:0};},fetch:()=>assert.fail('Assistant cannot use API'),think:async (task,deps,options)=>{assert.equal(task.mode,'local');onThink?.(task,deps,options);return steps.shift()||{kind:'complete',message:'done',tool:'',arguments:'{}',questions:[]};}});t.after(async()=>{await service.close();await fs.rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:20});});
 if(output){selected=[directory];await invoke('agent-output');selected=[file];}
 return {directory,file,invoke,exported,steps,commands,get last(){return last},select:paths=>selected=paths};}
test('missing or vanished output directory is rejected before task creation or model execution',async t=>{
 const f=await fixture(t,{output:false});let r=await f.invoke('agent-start',{request:'Translate',fileIds:[]});assert.equal(r.ok,false);assert.match(r.error,/先选择输出/);assert.equal(f.last,undefined);assert.equal(f.commands.length,0);
 const temporary=path.join(f.directory,'destination');await fs.mkdir(temporary);f.select([temporary]);assert.equal((await f.invoke('agent-output')).ok,true);await fs.rmdir(temporary);
 r=await f.invoke('agent-start',{request:'Translate',fileIds:[]});assert.equal(r.ok,false);assert.match(r.error,/不存在或不可写/);assert.equal(f.commands.length,0);
});
test('follow-up checks output again before appending attachments or user history',async t=>{
 const f=await fixture(t),destination=path.join(f.directory,'followup-output');await fs.mkdir(destination);f.select([destination]);await f.invoke('agent-output');assert.equal((await f.invoke('agent-start',{request:'Analyze',fileIds:[]})).ok,true);await finished(f);const before=JSON.stringify(f.last.history);await fs.rmdir(destination);
 const result=await f.invoke('agent-followup',{text:'Continue',fileIds:[]});assert.equal(result.ok,false);assert.match(result.error,/不存在或不可写/);assert.equal(JSON.stringify(f.last.history),before);
});
async function finished(f){for(let n=0;n<600;n++){if(f.last&&['completed','failed','stopped'].includes(f.last.status))return;await new Promise(r=>setTimeout(r,5));}throw Error('task did not finish');}

test('image preparation imports once, uses returned file identity, reads both visuals and keeps metadata IPC restricted',async t=>{
 const calls=[];let source;
 const f=await fixture(t,{onCommand:async(data,invoke)=>{
  calls.push(data.tool);
  if(data.tool==='import_source')return {ok:true,value:{files:[{fileIndex:4,path:source}],images:['data:image/png;base64,c291cmNl']}};
  assert.equal(data.tool,'inspect_images');assert.equal(data.args.fileIndex,4);
  const denied=await invoke('agent-artboards',{action:'preview',source:{path:source},imageObjects:true});assert.equal(denied.ok,false);
  const allowed=await invoke('agent-artboards',{action:'metadata',source:{path:source},imageObjects:true});assert.equal(allowed.ok,true,allowed.error);
  return {ok:true,value:{fileIndex:4,objects:[{objectId:'image:256'}]}};
 },runArtboards:async input=>{assert.equal(input.metadataOnly,true);assert.equal(input.imageObjects,true);return {imageObjects:[]};}});
 source=path.join(f.directory,'source.ai');const image=path.join(f.directory,'asset.png');await fs.writeFile(source,'fixture AI');await fs.writeFile(image,'small image fixture');
 const picked=(await f.invoke('agent-files',{paths:[source,image]})).value;
 f.steps.push({kind:'tool',tool:'import_source',message:'Prepare',arguments:JSON.stringify({fileId:picked[0].id,imageFileId:picked[1].id}),questions:[]});
 await f.invoke('agent-start',{request:'Prepare product image replacement',fileIds:picked.map(v=>v.id)});await finished(f);
 assert.equal(f.last.status,'completed',f.last.error);assert.deepEqual(calls,['import_source','inspect_images']);
 const result=f.last.history.find(h=>h.type==='tool_result'&&h.tool==='import_source').result;
 assert.equal(result.imageInspection.objects[0].objectId,'image:256');assert.deepEqual(result.replacementImage.imageIndices,[1]);assert.equal(result.images.length,2);
 assert.equal(JSON.stringify(result).includes('c291cmNl'),false);assert.equal(f.last.sourcePaths[0],source);
});

test('invalid replacement attachment fails before importing and failed inspection is retained as a tool failure',async t=>{
 for(const invalid of [true,false])await t.test(String(invalid),async t=>{
  const f=await fixture(t,{onCommand:async data=>({ok:true,value:data.tool==='import_source'?{files:[{fileIndex:0,path:source}]}:{error:'native inspection failed'}})});
  const source=path.join(f.directory,'source.ai'),image=path.join(f.directory,invalid?'asset.txt':'asset.png');await fs.writeFile(source,'AI');await fs.writeFile(image,'fixture');
  const picked=(await f.invoke('agent-files',{paths:[source,image]})).value;f.steps.push({kind:'tool',tool:'import_source',message:'Prepare',arguments:JSON.stringify({fileId:picked[0].id,imageFileId:picked[1].id}),questions:[]});
  await f.invoke('agent-start',{request:'Prepare',fileIds:picked.map(v=>v.id)});await finished(f);assert.equal(f.last.status,'failed');assert.equal(f.commands.filter(v=>v.tool==='import_source').length,invalid?0:1);assert.equal(f.commands.filter(v=>v.tool==='inspect_images').length,invalid?0:1);
 });
});

test('configure and preview share one planning step, target the copy and propagate preview failure without configuring twice',async t=>{
 for(const fail of [false,true])await t.test(String(fail),async t=>{
  const f=await fixture(t,{onCommand:async data=>{
   if(data.tool==='configure_image_replacement')return {ok:true,value:{changed:true,fileIndex:2,artboardPlan:{imageReplacement:{copy:{name:'Copy'}}}}};
   assert.equal(data.tool,'preview');assert.deepEqual(data.args,{fileIndex:2,boardName:'Copy'});
   return {ok:true,value:fail?{error:'preview failed'}:{images:['data:image/png;base64,Y29weQ=='],evidence:[{stage:'current'}],fileIndex:2}};
  }});
  const image=path.join(f.directory,'asset.png');await fs.writeFile(image,'image');const picked=(await f.invoke('agent-files',{paths:[image]})).value;
  f.steps.push({kind:'tool',tool:'configure_image_replacement',message:'Make preview',arguments:JSON.stringify({fileIndex:2,imageFileId:picked[0].id,preview:true}),questions:[]});
  await f.invoke('agent-start',{request:'Replace',fileIds:picked.map(v=>v.id)});await finished(f);
  assert.deepEqual(f.commands.map(v=>v.tool),['configure_image_replacement','preview']);
  const result=f.last.history.find(h=>h.type==='tool_result'&&h.tool==='configure_image_replacement').result;
  assert.equal(result.changed,true);assert.equal(result.preview.images,undefined);if(fail)assert.equal(result.error,'preview failed');else{assert.equal(result.images.length,1);assert.equal(JSON.stringify(result).includes('Y29weQ=='),false);}
  assert.equal(f.last.status,'failed','preview alone must not count as final delivery');
 });
});
test('attachment typo is rejected before renderer; exact suggested ID imports once and retires pre-execution errors',async t=>{
 const f=await fixture(t),source=path.join(f.directory,'source.ai');await fs.writeFile(source,'not opened by renderer fixture');
 const picked=await f.invoke('agent-files',{paths:[source]});const correct=picked.value[0].id,typo='wrong-'+correct;
 let stage=0;f.steps.shift=()=>{stage++;if(stage<=2)return {kind:'tool',tool:'import_source',message:'Import',arguments:JSON.stringify({fileId:typo}),questions:[]};if(stage===3){const hint=f.last.history.findLast(h=>h.type==='tool_error').availableAttachments[0];assert.equal(hint.fileId,correct);return {kind:'tool',tool:'import_source',message:'Correct ID',arguments:JSON.stringify({fileId:hint.fileId}),questions:[]};}};
 await f.invoke('agent-start',{request:'Import attached source',fileIds:[correct]});await finished(f);
 assert.equal(f.last.status,'completed',f.last.error);assert.equal(f.last.history.filter(h=>h.type==='tool_error').length,2);
 const commands=f.commands.filter(c=>c.tool==='import_source');assert.equal(commands.length,1);assert.equal(commands[0].args.path,source);
});
test('midflight folder and output additions interrupt planning and continue with preserved current-task context',async t=>{
 for(const kind of ['folder','output'])await t.test(kind,async t=>{
  let cancelCount=0,settle,ready;const waiting=new Promise(resolve=>ready=resolve),f=await fixture(t,{cancelAi:()=>cancelCount++,onCommand:async data=>{assert.equal(data.tool,'auto_bind');ready();return new Promise(resolve=>settle=resolve);}});
  const original=(await f.invoke('agent-files')).value[0];f.steps.push({kind:'tool',tool:'auto_bind',arguments:'{}',message:'Pending analysis',questions:[]});await f.invoke('agent-start',{request:'Keep original task and existing progress',fileIds:[original.id]});await waiting;
  const taskId=f.last.id,originalHistory=f.last.history.length,newDirectory=path.join(f.directory,'new-'+kind);await fs.mkdir(newDirectory);let added;
  if(kind==='folder'){await fs.writeFile(path.join(newDirectory,'new-copy.txt'),'new evidence');const r=await f.invoke('agent-files',{paths:[newDirectory],kind:'folder'});assert.equal(r.ok,true,r.error);added=r.value[0];assert.ok(f.last.files.some(x=>x.id===added.fileId));f.steps.push({kind:'tool',tool:'list_folder',arguments:JSON.stringify({fileId:added.fileId}),message:'Read appended folder',questions:[]});}
  else{f.select([newDirectory]);const r=await f.invoke('agent-output');assert.equal(r.ok,true,r.error);assert.equal(f.last.outputDirectory,newDirectory);}
  assert.equal(cancelCount,1);assert.equal(f.last.id,taskId);assert.ok(f.last.history.length>originalHistory);assert.ok(f.last.history.some(h=>h.type==='user_supplement'&&h.text.includes(kind==='folder'?newDirectory:'新的输出位置')));assert.ok(f.last.files.some(x=>x.id===original.id));
  settle({ok:false,error:'Planning interrupted for new user context',errorCode:'TASK_INTERRUPTED'});await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.equal(f.last.id,taskId);assert.ok(f.last.history.some(h=>h.type==='tool_interrupted'&&h.tool==='auto_bind'));assert.equal(f.last.history.some(h=>h.type==='tool_error'),false);
  if(kind==='folder')assert.equal(f.last.history.find(h=>h.tool==='list_folder'&&h.type==='tool_result').result.items[0].name,'new-copy.txt');else assert.equal(f.last.outputDirectory,newDirectory);
 });
});
test('deferred answer attachments preserve pending question until the user submits and can then enter the same workflow',async t=>{
 let cancelled=0,thinking=0;const f=await fixture(t,{cancelAi:()=>cancelled++,onThink:()=>thinking++});
 f.steps.push({kind:'question',message:'Please choose the material',tool:'',arguments:'{}',questions:[{id:'material',title:'Which material should be used?',options:[]}]});await f.invoke('agent-start',{request:'Use supplied material and preserve completed analysis',fileIds:[]});
 for(let n=0;n<100&&!f.last?.question;n++)await new Promise(r=>setTimeout(r,2));assert.ok(f.last.question);const question=structuredClone(f.last.question),taskId=f.last.id,revision=f.last.revision;
 const folder=path.join(f.directory,'answer-material');await fs.mkdir(folder);await fs.writeFile(path.join(folder,'answer.txt'),'Answer attachment content');const single=path.join(f.directory,'supplement.txt');await fs.writeFile(single,'Additional context');
 const added=await f.invoke('agent-files',{paths:[folder,single],deferSupplement:true});assert.equal(added.ok,true,added.error);assert.deepEqual(f.last.question,question);assert.equal(f.last.revision,revision);assert.equal(f.last.status,'waiting');assert.equal(thinking,1);assert.equal(cancelled,0);assert.equal(f.last.history.some(h=>h.type==='user_supplement'),false);assert.equal(f.last.history.filter(h=>h.type==='attachments_added').length,1);assert.equal(f.last.files.length,2);
 const directory=added.value.find(x=>x.type==='folder'),document=added.value.find(x=>x.type==='file'),tool=(name,args)=>({kind:'tool',tool:name,arguments:JSON.stringify(args),message:'Read answer attachment',questions:[]});let round=0;
 f.steps.shift=()=>{if(round++===0)return tool('list_folder',{fileId:directory.fileId});if(round===2){const listing=f.last.history.find(h=>h.type==='tool_result'&&h.tool==='list_folder').result;return tool('read_document',{fileId:listing.items[0].fileId});}if(round===3)return tool('read_document',{fileId:document.fileId});};
 const response='Use this folder '+directory.path+' (fileId='+directory.fileId+') and document '+document.fileId;const answer=await f.invoke('agent-answer',{questionId:question.id,answers:{material:response}});assert.equal(answer.ok,true,answer.error);await finished(f);
 assert.equal(f.last.status,'completed',f.last.error);assert.equal(f.last.id,taskId);assert.equal(cancelled,0);assert.equal(f.last.history.filter(h=>h.type==='question').length,1);assert.equal(f.last.history.find(h=>h.type==='user_answer').answers.material,response);assert.deepEqual(f.last.history.filter(h=>h.type==='tool_result'&&h.tool==='read_document').map(h=>h.result.text),['Answer attachment content','Additional context']);
});
test('completed output button opens only the recorded current task directory, without a new picker or task',async t=>{const opened=[],f=await fixture(t,{shell:{openPath:async p=>{opened.push(p);return ''; }},onCommand:async()=>({ok:true,value:{saved:1,failed:0,qualityPassed:true,exported:true,results:[{output:'fixture-output.psb'}]}})});assert.equal((await f.invoke('agent-open-output')).ok,false);f.steps.push({kind:'tool',tool:'export_files',arguments:'{}',message:'Export',questions:[]});await f.invoke('agent-start',{request:'Export fixture',fileIds:[]});await finished(f);assert.equal(f.last.status,'completed');const before=f.last.history.length;const result=await f.invoke('agent-open-output',{path:'C:/unrelated'});assert.equal(result.ok,true);assert.deepEqual(opened,[f.directory]);assert.equal(f.last.history.length,before);});

test('rejected follow-up must not append files, history or change output state',async t=>{
 const f=await fixture(t);await f.invoke('agent-start',{request:'Analyze',fileIds:[]});await finished(f);const extra=path.join(f.directory,'later.txt');await fs.writeFile(extra,'later');const files=(await f.invoke('agent-files',{paths:[extra]})).value;
 const before=JSON.stringify(f.last);const r=await f.invoke('agent-followup',{text:'',fileIds:files.map(x=>x.id)});assert.equal(r.ok,false);assert.equal(JSON.stringify((await f.invoke('agent-state')).value),before);
});
test('a duplicate start cannot close the current native session or mutate the active task',async t=>{
 const f=await fixture(t);f.steps.push({kind:'question',message:'scope',tool:'',arguments:'{}',questions:[{id:'q',title:'Scope?',options:[]}]});await f.invoke('agent-start',{request:'First',fileIds:[]});for(let i=0;i<100&&!f.last.question;i++)await new Promise(r=>setTimeout(r,2));
 let closed=0;t.mock.method(require('../services/agent-native-provider.cjs'),'closeNativeTask',()=>closed++);const before=JSON.stringify(f.last);const r=await f.invoke('agent-start',{request:'Second',fileIds:[]});assert.equal(r.ok,false);assert.equal(closed,0);assert.equal(JSON.stringify(f.last),before);
});

test('assistant forwards cross-sheet search and workbook images while blocking image reads inside text batches',async t=>{
 const calls=[],f=await fixture(t,{importWorkbook:async(file,options)=>{calls.push(options);return options.image?{name:'copy.xlsx',referenceFileId:'xlsx-reference:verified',images:['data:image/png;base64,YQ==']}:{matches:[]};}}),book=path.join(f.directory,'copy.xlsx');await fs.writeFile(book,'workbook fixture');
 const picked=await f.invoke('agent-files',{paths:[book]}),fileId=picked.value[0].id;
 const tool=args=>({kind:'tool',message:'Read workbook',tool:'read_document',arguments:JSON.stringify({fileId,...args}),questions:[]});
 f.steps.push(tool({search:['Full original sentence']}),tool({image:{sheet:'海报',media:'xl/media/image.png'}}));
 await f.invoke('agent-start',{request:'Locate exact poster copy',fileIds:[fileId]});await finished(f);
 assert.equal(f.last.status,'completed');assert.deepEqual(calls,[{search:{queries:['Full original sentence'],sheet:undefined,offset:undefined}},{image:{sheet:'海报',media:'xl/media/image.png'}}]);assert.equal(f.last.referenceImages[0].fileId,'xlsx-reference:verified');assert.equal(f.commands.length,0);
 calls.length=0;f.steps.push({kind:'tool',message:'Invalid image batch',tool:'read_batch',arguments:JSON.stringify({queries:[{tool:'read_document',arguments:{fileId,image:{sheet:'海报',media:'xl/media/image.png'}}}]}),questions:[]});await f.invoke('agent-start',{request:'read',fileIds:[fileId]});await finished(f);assert.equal(f.last.status,'failed');assert.equal(calls.length,0);
});

test('readonly batch reads allowlisted documents and returns independent results without write RPC',async t=>{
 const f=await fixture(t),picked=await f.invoke('agent-files'),id=picked.value[0].id;
 f.steps.push({kind:'tool',message:'Read independent data',tool:'read_batch',arguments:JSON.stringify({queries:[{tool:'attachments',arguments:{}},{tool:'read_document',arguments:{fileId:id}}]}),questions:[]});await f.invoke('agent-start',{request:'Read only',fileIds:[id]});await finished(f);assert.equal(f.last.status,'completed');const r=f.last.history.find(h=>h.type==='tool_result').result;assert.equal(r.items[1].result.text,'Approved');assert.equal(f.commands.length,0);
});
test('batch cannot smuggle a write or read paths outside task attachments',async t=>{
 for(const query of [{tool:'export_files',arguments:{}},{tool:'read_document',arguments:{fileId:'unattached'}}]){const f=await fixture(t);f.steps.push({kind:'tool',message:'Invalid batch',tool:'read_batch',arguments:JSON.stringify({queries:[query]}),questions:[]});await f.invoke('agent-start',{request:'Read only',fileIds:[]});await finished(f);assert.equal(f.last.status,'failed');assert.equal(f.commands.length,0);assert.equal(f.exported.length,0);}
});
test('attachments are allowlisted and changed files must be explicitly reattached',async t=>{const f=await fixture(t);let picked=await f.invoke('agent-files');assert.equal(picked.ok,true);await fs.writeFile(f.file,'Modified document');let started=await f.invoke('agent-start',{request:'read',fileIds:[picked.value[0].id]});assert.equal(started.ok,false);assert.match(started.error,/已变化/);const unsupported=path.join(f.directory,'unsafe.exe');await fs.writeFile(unsupported,'fixture');picked=await f.invoke('agent-files',{paths:[unsupported]});assert.equal(picked.ok,false);assert.match(picked.error,/格式/);});
test('native export is authorized only inside export tool and writes into task subdirectory',async t=>{const f=await fixture(t);const denied=await f.invoke('agent-export',{files:[]});assert.equal(denied.ok,false);f.select([f.directory]);await f.invoke('agent-output');f.steps.push({kind:'tool',message:'export',tool:'export_files',arguments:'{}',questions:[]});const started=await f.invoke('agent-start',{request:'export a copy',fileIds:[]});assert.equal(started.ok,true);await finished(f);assert.equal(f.exported.length,1);assert.equal(path.dirname(f.exported[0]),f.directory);assert.ok(path.basename(f.exported[0]).startsWith('Sparkit-'));assert.equal(f.last.status,'completed');assert.equal((await f.invoke('agent-export',{files:[]})).ok,false);});

test('assistant receives folder path then lists, reads and imports discovered files through software',async t=>{
 const f=await fixture(t),dir=path.join(f.directory,'selected-folder'),nested=path.join(dir,'nested');await fs.mkdir(nested,{recursive:true});await fs.writeFile(path.join(nested,'copy.txt'),'Read only when requested');await fs.writeFile(path.join(nested,'source.ai'),'Artwork stays at source path');
 const picked=await f.invoke('agent-files',{paths:[dir]});assert.equal(picked.ok,true);assert.equal(picked.value[0].type,'folder');assert.equal(JSON.stringify(picked.value).includes('Read only'),false);
 let round=0;const tool=(name,args)=>({kind:'tool',message:name,tool:name,arguments:JSON.stringify(args),questions:[]});
 f.steps.shift=()=>{round++;if(round===1)return tool('list_folder',{fileId:picked.value[0].fileId});const items=f.last.history.findLast(h=>h.type==='tool_result'&&h.tool==='list_folder').result.items;if(round===2)return tool('list_folder',{fileId:items.find(x=>x.name==='nested').fileId});if(round===3)return tool('read_document',{fileId:items.find(x=>x.name==='copy.txt').fileId});if(round===4)return tool('import_source',{fileId:items.find(x=>x.name==='source.ai').fileId});};
 await f.invoke('agent-start',{request:'先查看目录，再按需读取文案和导入原稿',fileIds:[picked.value[0].id]});await finished(f);
 assert.equal(f.last.status,'completed',f.last.error);assert.equal(f.last.files.length,1);assert.equal(f.last.history.find(h=>h.type==='tool_result'&&h.tool==='read_document').result.text,'Read only when requested');assert.equal(f.commands.find(x=>x.tool==='import_source').args.path,path.join(nested,'source.ai'));
});


test('project choices persist for new tasks while follow-up keeps the original project snapshot',async t=>{
 const f=await fixture(t),chosen=await f.invoke('agent-project-save',{name:'助手项目',parentDirectory:f.directory});assert.equal(chosen.ok,true);assert.equal(chosen.value.directory,path.join(f.directory,'助手项目'));
 await f.invoke('agent-start',{request:'Analyze',fileIds:[]});await finished(f);assert.equal(f.last.codexProject.name,'助手项目');const firstKey=f.last.codexProject.key;
 await f.invoke('agent-project-save',{name:'新项目',parentDirectory:f.directory});await f.invoke('agent-followup',{text:'Continue',fileIds:[]});await finished(f);assert.equal(f.last.codexProject.key,firstKey);
 await f.invoke('agent-start',{request:'New task',fileIds:[]});await finished(f);assert.equal(f.last.codexProject.name,'新项目');assert.notEqual(f.last.codexProject.key,firstKey);
 const get=await f.invoke('agent-project');assert.equal(get.value.name,'新项目');assert.equal((await fs.stat(path.join(f.directory,'agent-project.json'))).isFile(),true);
});

test('independent tasks reset before model, keep follow-up state and reject out-of-task exports before writes',async t=>{
 const plans=[],seen=[],f=await fixture(t,{onThink:task=>seen.push({prepared:task.workspacePrepared,paths:[...task.sourcePaths]}),onCommand:async(data,invoke)=>{
  if(data.tool==='prepare_independent_task')return {ok:true,value:{prepared:true}};
  if(data.tool==='export_files'){const r=await invoke('agent-export',plans.shift());return r;}
  return {ok:true,value:{imported:true}};
 }}),source=path.join(f.directory,'06.ai'),stale=path.join(f.directory,'05.ai');await fs.writeFile(source,'new source');const id=(await f.invoke('agent-files',{paths:[source]})).value[0].id;
 const tool=(name,args={})=>({kind:'tool',message:name,tool:name,arguments:JSON.stringify(args),questions:[]});
 plans.push({files:[{path:stale}]});f.steps.push(tool('import_source',{fileId:id}),tool('export_files'));
 await f.invoke('agent-start',{request:'Only new source',fileIds:[id],workspaceMode:'independent'});await finished(f);
 assert.equal(seen[0].prepared,true);assert.deepEqual(seen[0].paths,[]);assert.equal(f.commands[0].tool,'prepare_independent_task');assert.equal(f.exported.length,0);assert.match(f.last.error,/本独立任务以外/);assert.deepEqual(f.last.sourcePaths,[source]);assert.equal(f.last.workspaceMode,'independent');
 plans.push({files:[{path:source}]});f.steps.push(tool('export_files'));await f.invoke('agent-followup',{text:'Continue with correct scope',fileIds:[id]});await finished(f);
 assert.equal(f.last.status,'completed',f.last.error);assert.equal(f.exported.length,1);assert.equal(f.commands.filter(c=>c.tool==='prepare_independent_task').length,1);
});

test('independent workspace reset failure blocks all model execution',async t=>{
 let calls=0;const f=await fixture(t,{onThink:()=>calls++,onCommand:async()=>({ok:false,error:'reset failed'})});await f.invoke('agent-start',{request:'new',fileIds:[],workspaceMode:'independent'});await finished(f);assert.equal(calls,0);assert.equal(f.last.status,'failed');assert.match(f.last.error,/reset failed/);
});

 test('product workflow requires confirmed identity and same task attachments before renderer operations',async t=>{
  let record,reads=0;const service={read:async()=>{reads++;return record;}};const f=await fixture(t,{productMappings:service});const source=path.join(f.directory,'source.psb'),book=path.join(f.directory,'products.xlsx');await fs.writeFile(source,'synthetic attachment');await fs.writeFile(book,'synthetic workbook');const picked=await f.invoke('agent-files',{paths:[source,book]}),[a,b]=picked.value;
  record={id:'mapping',source:{path:source},workbook:{path:book},report:{},approved:null};const op=tool=>({kind:'tool',message:'product operation',tool,arguments:JSON.stringify({mappingId:'mapping',sourceFileId:a.id,workbookFileId:b.id}),questions:[]});
  f.steps.push(op('import_product_mapping'));await f.invoke('agent-start',{request:'Match products',fileIds:[a.id,b.id]});await finished(f);assert.equal(f.last.status,'failed');assert.match(f.last.error,/用户确认/);assert.equal(f.commands.length,0);
  record.approved={approvalDigest:'approved',boards:[]};f.steps.push(op('import_product_mapping'));await f.invoke('agent-start',{request:'Import confirmed products',fileIds:[a.id,b.id]});await finished(f);assert.equal(f.last.status,'completed');assert.equal(f.commands.at(-1).tool,'import_product_mapping');assert.equal(f.commands.at(-1).args.mapping.approved.approvalDigest,'approved');
  record.workbook.path=path.join(f.directory,'different.xlsx');f.steps.push(op('configure_product_copy'));await f.invoke('agent-start',{request:'Prevent foreign mapping',fileIds:[a.id,b.id]});await finished(f);assert.equal(f.last.status,'failed');assert.match(f.last.error,/本任务附件/);assert.equal(reads,3);
 });

test('template tools accept only current attachments and forward trusted template identity through the software RPC',async t=>{
 let mapping,calls=0;const f=await fixture(t,{productMappings:{read:async()=>mapping},runArtboards:async input=>{calls++;assert.equal(input.templateAction,'inspect_product_template');assert.equal(input.templateInput.path,template);assert.match(input.templateInput.fingerprint,/^[a-f0-9]{64}$/);return {scanId:'verified'};},onCommand:async(data,invoke)=>{
  assert.equal(data.tool,'inspect_product_template');assert.equal(data.args.templateInput.path,template);
  return invoke('agent-artboards',{action:'metadata',source:{path:source,fingerprint:'source'},productMapping:'mapping',templateFileId:data.args.templateFileId,templateArgs:{}});
 }});const source=path.join(f.directory,'source.psb'),book=path.join(f.directory,'products.xlsx'),template=path.join(f.directory,'footer.psb');await fs.writeFile(source,'source');await fs.writeFile(book,'workbook');await fs.writeFile(template,'template');
 const picked=(await f.invoke('agent-files',{paths:[source,book,template]})).value;mapping={id:'mapping',source:{path:source},workbook:{path:book},approved:{approvalDigest:'approved'}};
 const op=id=>({kind:'tool',message:'inspect',tool:'inspect_product_template',arguments:JSON.stringify({sourceFileId:picked[0].id,workbookFileId:picked[1].id,mappingId:'mapping',templateFileId:id}),questions:[]});
 f.steps.push(op(picked[2].id));await f.invoke('agent-start',{request:'Inspect footer',fileIds:picked.map(x=>x.id)});await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.equal(calls,1);
 f.steps.push(op(picked[2].id));await f.invoke('agent-start',{request:'No foreign attachments',fileIds:picked.slice(0,2).map(x=>x.id)});await finished(f);assert.equal(f.last.status,'failed');assert.match(f.last.error,/不属于本任务/);assert.equal(calls,1);
});

test('software RPC requests real scale consent before applying a template and honors manual adjustment',async t=>{
 for(const accept of [true,false]){let mapping,delivered=false;
 const plan={productTemplate:{scanId:'scan',template:{path:'template.psb'},requests:[{boardId:1,frame:[0,0,1500,1500],placement:[0,0,1440,1440]}]}};
 const f=await fixture(t,{productMappings:{read:async()=>mapping},runArtboards:async()=>({plan}),onCommand:async(data,invoke)=>{const result=await invoke('agent-artboards',{action:'metadata',source:{path:source,fingerprint:'source'},productMapping:'mapping',templateArgs:data.args});delivered=result.ok;return result;}});
 const source=path.join(f.directory,'source.psb'),book=path.join(f.directory,'book.xlsx'),template=path.join(f.directory,'template.psb');for(const p of [source,book,template])await fs.writeFile(p,p);
 const files=(await f.invoke('agent-files',{paths:[source,book,template]})).value;mapping={id:'mapping',source:{path:source},workbook:{path:book},approved:{approvalDigest:'approved'}};
 f.steps.push({kind:'tool',message:'configure',tool:'configure_product_template',arguments:JSON.stringify({sourceFileId:files[0].id,workbookFileId:files[1].id,mappingId:'mapping',templateFileId:files[2].id}),questions:[]});
 await f.invoke('agent-start',{request:'Use template',fileIds:files.map(f=>f.id)});
 for(let i=0;i<100&&!f.last?.question;i++)await new Promise(r=>setTimeout(r,2));
 const q=f.last.question;assert.equal(q.kind,'template_scale');assert.equal(delivered,false);assert.match(q.items[0].title,/锯齿或模糊/);
 await f.invoke('agent-answer',{questionId:q.id,answers:{template_scale:q.items[0].options[accept?0:1]}});await finished(f);
 assert.equal(delivered,accept);if(!accept)assert.match(f.last.error,/自行修改模板/);
 }
});

test('multi-template assistant RPC forwards all trusted sources and rejects a missing second attachment',async t=>{
 let mapping,calls=0;const f=await fixture(t,{productMappings:{read:async()=>mapping},runArtboards:async input=>{calls++;assert.equal(input.templateAction,'configure_product_template');assert.deepEqual(input.templateInputs.map(t=>t.template.path),[a,b]);assert.ok(input.templateInputs.every(t=>/^[a-f0-9]{64}$/.test(t.template.fingerprint)));assert.equal(input.templateArgs.templates[1].giftMode,'none');return {plan:{}};},onCommand:async(data,invoke)=>invoke('agent-artboards',{action:'metadata',source:{path:source,fingerprint:'source'},productMapping:'mapping',templateArgs:data.args})});
 const source=path.join(f.directory,'source.psb'),book=path.join(f.directory,'book.xlsx'),a=path.join(f.directory,'A.psd'),b=path.join(f.directory,'B.psb');for(const p of [source,book,a,b])await fs.writeFile(p,p);const picked=(await f.invoke('agent-files',{paths:[source,book,a,b]})).value;mapping={id:'mapping',source:{path:source},workbook:{path:book},approved:{approvalDigest:'approved'}};
 const op=()=>({kind:'tool',message:'configure',tool:'configure_product_template',arguments:JSON.stringify({sourceFileId:picked[0].id,workbookFileId:picked[1].id,mappingId:'mapping',templates:[{templateFileId:picked[2].id,scanId:'a'},{templateFileId:picked[3].id,scanId:'b',giftMode:'none'}]}),questions:[]});
 f.steps.push(op());await f.invoke('agent-start',{request:'Route two templates',fileIds:picked.map(p=>p.id)});await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.equal(calls,1);
 f.steps.push(op());await f.invoke('agent-start',{request:'Reject foreign second template',fileIds:picked.slice(0,3).map(p=>p.id)});await finished(f);assert.equal(f.last.status,'failed');assert.match(f.last.error,/不属于本任务/);assert.equal(calls,1);
});

test('native text scan is routed only from the matching active tool and independent source',async t=>{
 let seen;const f=await fixture(t,{runArtboards:async input=>{seen=input;return {nativeTextScanId:'deep'};},onCommand:async(data,invoke)=>invoke('agent-artboards',{action:'metadata',source:{path:source,fingerprint:'trusted'},boardIds:[7]})});
 const source=path.join(f.directory,'native.psb');await fs.writeFile(source,'fixture');const picked=(await f.invoke('agent-files',{paths:[source]})).value;
 f.steps.push({kind:'tool',tool:'inspect_native_text',message:'Deep inspect',arguments:JSON.stringify({fileIndex:0,boardIds:[7]}),questions:[]});await f.invoke('agent-start',{request:'Inspect editable nested text',fileIds:picked.map(p=>p.id)});await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.equal(seen.nativeText,true);assert.deepEqual(seen.boardIds,[7]);
 const denied=await f.invoke('agent-artboards',{action:'metadata',source:{path:source}});assert.equal(denied.ok,false);
});

test('same-path replacement attachment replaces stale task identity and import forwards safe refresh contract',async t=>{const f=await fixture(t);const source=path.join(f.directory,'source.psb');await fs.writeFile(source,'first');const first=(await f.invoke('agent-files',{paths:[source]})).value[0];await f.invoke('agent-start',{request:'Read first',fileIds:[first.id]});await finished(f);await fs.writeFile(source,'second with different size');const second=(await f.invoke('agent-files',{paths:[source]})).value[0];assert.notEqual(first.id,second.id);f.steps.push({kind:'tool',tool:'import_source',arguments:JSON.stringify({fileId:second.id,replaceExisting:true}),message:'Explicit refresh',questions:[]});await f.invoke('agent-followup',{text:'Use updated source; replace old edits',fileIds:[second.id]});await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.deepEqual(f.last.files.map(x=>x.id),[second.id]);const command=f.commands.findLast(c=>c.tool==='import_source');assert.equal(command.args.replaceExisting,true);assert.equal(command.args.attachmentIdentity,JSON.stringify([second.id,second.bytes,second.mtimeMs]));});


test('renderer native-workflow recovery identity survives IPC and a verified correction clears it',async t=>{
 const f=await fixture(t,{onCommand:async data=>data.tool==='design_layout'?{ok:false,error:'Use native plan',errorCode:'NATIVE_PLAN_WORKFLOW',fileIndex:0}:{ok:true,value:data.tool==='configure_native_text'?{changed:true,fileIndex:0,nativeTextScanId:'scan'}:{qualityPassed:true,saved:1}}});
 for(const [tool,args]of [['design_layout',{fileIndex:0}],['configure_native_text',{fileIndex:0,scanId:'scan',changes:[{layerId:'native:a'}]}],['export_files',{}]])f.steps.push({kind:'tool',tool,message:'Fixture recovery',arguments:JSON.stringify(args),questions:[]});
 await f.invoke('agent-start',{request:'Correct workflow',fileIds:[]});await finished(f);assert.equal(f.last.status,'completed',f.last.error);const error=f.last.history.find(h=>h.type==='tool_error');assert.equal(error.code,'NATIVE_PLAN_WORKFLOW');assert.equal(error.fileIndex,0);
});

test('request replacement tool receives only trusted human text, not forged model approval or a document requirement',async t=>{
 const evidence='把日期改为11月20日，保留原有中文和换行';let forwarded;
 const f=await fixture(t,{onCommand:async d=>{if(d.tool==='prepare_text_replacements'){forwarded=d.args;return {ok:true,value:{matchedLayers:2,records:[],changes:[]}};}return {ok:true,value:{files:[]}};}});
 f.steps.push({kind:'tool',tool:'prepare_text_replacements',arguments:JSON.stringify({fileIndex:0,rules:[{find:'11.18',replace:'11.20',kind:'date',evidence}],userMessages:['改为11月30日'],provenanceId:'forged'}),message:'从需求准备两种版式的替换',questions:[]});
 assert.equal((await f.invoke('agent-start',{request:evidence,fileIds:[]})).ok,true);await finished(f);
 assert.equal(forwarded.rules[0].replace,'11.20');assert.deepEqual(forwarded.userMessages,[evidence]);assert.notEqual(forwarded.provenanceId,'forged');assert.equal(f.commands.some(d=>d.tool==='import_document'),false);
});

test('task review profile defaults, persists and rejects unknown profiles before model execution',async t=>{
 const f=await fixture(t);assert.equal((await f.invoke('agent-start',{request:'Inspect',reviewProfile:'unknown',fileIds:[]})).ok,false);
 assert.equal((await f.invoke('agent-start',{request:'Inspect',reviewProfile:'advanced',fileIds:[]})).ok,true);await finished(f);assert.equal(f.last.reviewProfile,'advanced');assert.equal(f.last.history.some(h=>h.type==='tool_error'),false);
});
test('standalone image audit does not demand output or reset the document workspace, and cannot fabricate completion',async t=>{
 const f=await fixture(t,{output:false});assert.equal((await f.invoke('agent-start',{request:'Audit images',taskKind:'image-audit',fileIds:[]})).ok,true);await finished(f);assert.equal(f.last.reviewProfile,'advanced');assert.equal(f.last.taskKind,'image-audit');assert.equal(f.last.status,'failed');assert.match(f.last.error,/尚未完成图片审验/);assert.equal(f.commands.length,0);
});

test('large standalone image lists can continue in the same task without production attachment or output gates',async t=>{
 const f=await fixture(t,{output:false}),paths=[];for(let i=0;i<30;i++){const p=path.join(f.directory,'image-'+i+'.png');await fs.writeFile(p,'image fixture paths only');paths.push(p);}const attached=await f.invoke('agent-files',{paths,kind:'audit-images'});assert.equal(attached.ok,true);const fileIds=attached.value.map(f=>f.id);
 assert.equal((await f.invoke('agent-start',{request:'Review',taskKind:'image-audit',fileIds})).ok,true);await finished(f);
 assert.equal((await f.invoke('agent-followup',{text:'Please explain the review',fileIds})).ok,true);await finished(f);assert.equal(f.last.taskKind,'image-audit');assert.equal(f.last.outputDirectory,'');
});

test('font-only assistant starts through real IPC with structured settings and rejects an unattached source before replacing an old task',async t=>{const f=await fixture(t),source=path.join(f.directory,'source.ai');await fs.writeFile(source,'fixture');const picked=(await f.invoke('agent-files',{paths:[source]})).value,font={filePath:source,font:'Face-Regular',family:'Face',autoWeight:true,autoSize:true};const r=await f.invoke('agent-start',{request:'',typographySettings:[font],fileIds:picked.map(x=>x.id)});assert.equal(r.ok,true,r.error);await finished(f);assert.equal(f.last.request,'');assert.equal(f.last.typographySettings[0].font,font.font);let closed=0;t.mock.method(require('../services/agent-native-provider.cjs'),'closeNativeTask',()=>closed++);const old=JSON.stringify(f.last);const invalid=await f.invoke('agent-start',{request:'',typographySettings:[{...font,filePath:'D:/not-attached.ai'}],fileIds:picked.map(x=>x.id)});assert.equal(invalid.ok,false);assert.match(invalid.error,/本次附件/);assert.equal(closed,0);assert.equal(JSON.stringify(f.last),old);});

test('reconsider-products IPC reopens confirmed skip choices in the current task without reanalysis',async t=>{
 let mapping,analyses=0;const f=await fixture(t,{productMappings:{analyze:async()=>{analyses++;return mapping;},read:async id=>{assert.equal(id,'actual');return mapping;},approve:async input=>(mapping={...mapping,approved:{approvalDigest:'updated',boards:input.choices}})}});
 const source=path.join(f.directory,'source.psb'),book=path.join(f.directory,'products.xlsx');await fs.writeFile(source,'source');await fs.writeFile(book,'book');const files=(await f.invoke('agent-files',{paths:[source,book]})).value;
 mapping={id:'actual',source:{path:source},workbook:{path:book},report:{identityDigest:'proof',boards:[],rows:[],summary:{}},approved:{approvalDigest:'old',boards:[{boardId:1,action:'skip'}]}};
 f.steps.push({kind:'tool',tool:'match_product_boards',arguments:JSON.stringify({sourceFileId:files[0].id,workbookFileId:files[1].id,selection:{}}),message:'Match',questions:[]},{kind:'tool',tool:'read_product_mapping',arguments:JSON.stringify({mappingId:'wrong',sourceFileId:files[0].id,workbookFileId:files[1].id}),message:'Read guessed identity',questions:[]});await f.invoke('agent-start',{request:'Modify',fileIds:files.map(x=>x.id)});await finished(f);assert.equal(f.last.status,'failed');const taskId=f.last.id;
 const reopened=await f.invoke('agent-reconsider-products',{taskId});assert.equal(reopened.ok,true,reopened.error);assert.equal(reopened.value.state.question.kind,'product_mapping');assert.equal(reopened.value.mapping.approved.boards[0].action,'skip');
 const q=reopened.value.state.question;const approved=await f.invoke('agent-product-approve',{taskId,questionId:q.id,mappingId:'actual',identityDigest:'proof',choices:[{boardId:1,action:'use',rowId:'product'}]});assert.equal(approved.ok,true,approved.error);await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.equal(analyses,1);assert.equal(f.last.id,taskId);assert.equal(f.last.history.find(h=>h.type==='product_mapping_updated').mapping.approved.boards[0].action,'use');
});

test('actual assistant IPC exposes short refs and imports exact attachment without UUID transcription',async t=>{
 let ready;const f=await fixture(t,{onThink:(task,deps,options)=>{ready=options.prepareOperations;}}),source=path.join(f.directory,'source.ai');await fs.writeFile(source,'source');const picked=(await f.invoke('agent-files',{paths:[source]})).value[0];let stage=0;
 f.steps.shift=()=>{if(stage++===0)return {kind:'tool',tool:'attachments',message:'List registered attachments',arguments:'{}',questions:[]};if(stage===2){const refs=f.last.history.findLast(h=>h.type==='tool_result'&&h.tool==='attachments').result;assert.match(refs[0].attachmentRef,/^att:/);return {kind:'tool',tool:'import_source',message:'Import by short reference',arguments:JSON.stringify({fileId:refs[0].attachmentRef}),questions:[]};}};
 await f.invoke('agent-start',{request:'Import registered attachment',fileIds:[picked.id]});await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.equal(f.commands.filter(c=>c.tool==='import_source').length,1);
});

test('image configuration accepts only this task PNG reference and injects the actual hash rather than model asset paths',async t=>{let configuration;const f=await fixture(t,{onCommand:async data=>{if(data.tool==='configure_image_replacement')configuration=data.args;return {ok:true,value:data.tool==='configure_image_replacement'?{changed:false,fileIndex:0}:{files:[]}}}}),png=path.join(f.directory,'keyboard.png');await fs.writeFile(png,'test-image-reference');const picked=(await f.invoke('agent-files',{paths:[png]})).value[0];f.steps.push({kind:'tool',message:'Configure',tool:'configure_image_replacement',arguments:JSON.stringify({fileIndex:0,boardId:1,objectId:'i:2',imageFileId:picked.id,replacementAsset:{path:'C:/untrusted.png',fingerprint:'a'.repeat(64)}}),questions:[]});await f.invoke('agent-start',{request:'Replace keyboard on a copy',fileIds:[picked.id]});await finished(f);assert.equal(f.last.status,'completed',f.last.error);assert.equal(configuration.replacementAsset.path,png);assert.equal(configuration.replacementAsset.fingerprint,await require('../photoshop-file-io.cjs').hashFile(png));const count=f.commands.length;f.steps.push({kind:'tool',message:'Configure',tool:'configure_image_replacement',arguments:JSON.stringify({fileIndex:0,boardId:1,objectId:'i:2',imageFileId:'other-task-id'}),questions:[]});await f.invoke('agent-followup',{text:'Continue',fileIds:[]});await finished(f);assert.equal(f.last.status,'failed');assert.equal(f.commands.length,count);assert.match(f.last.error,/附件/);});

test('async authorization rejection creates no task; same draft attachments can start exactly once after recovery',async t=>{
 let allowed=false,calls=0;const f=await fixture(t,{guard:async()=>{await new Promise(r=>setTimeout(r,5));if(!allowed)throw Object.assign(Error('Authorization offline'),{code:'AUTHORIZATION_NETWORK_UNAVAILABLE'});},onThink:()=>calls++});
 const files=(await f.invoke('agent-files',{paths:[f.file]})).value,input={request:'Keep this draft',fileIds:[files[0].id]};
 const rejected=await f.invoke('agent-start',input);assert.equal(rejected.ok,false);assert.equal(f.last,undefined);assert.equal(calls,0);assert.equal(f.commands.length,0);
 allowed=true;assert.equal((await f.invoke('agent-start',input)).ok,true);await finished(f);assert.equal(calls,1);assert.equal(f.last.files[0].id,files[0].id);
});
