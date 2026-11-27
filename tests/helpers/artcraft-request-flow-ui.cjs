'use strict';
const {BrowserWindow,ipcMain}=require('electron'),path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
module.exports=async({out,source,workflow,runMain,context,provider})=>{
 const directory=out+'/request-flow';await fs.mkdir(directory,{recursive:true});
 const doc=await workflow.document('photocraft',source),format=path.extname(source);
 try{await doc.open(source);for(const [text,y]of [['Sale 11.18',200],['Sale\n11.18',245]])await doc.session.execute('type.create',{text,x:350,y,font:'Arial',size:22,color:'#153564'});source=directory+'/source'+format;await doc.save(doc.directory+'/source'+format);assert.deepEqual(doc.warnings,[]);await fs.copyFile(doc.directory+'/source'+format,source);}finally{doc.close();}
 const sourceHash=await require('../../photoshop-file-io.cjs').hashFile(source);context.imported.set(source,sourceHash);context.importedMetadata.set(source,{fingerprint:sourceHash,metadata:{backend:'artcraft'}});
 let win,service,saved,last,selected=[directory],stage=0,initialVisuals,releasePlanning;const handlers=[],events=[],audits=[];
 const safe=fn=>async(_e,value)=>{try{return {ok:true,value:await fn(value)}}catch(e){return {ok:false,error:e.message}}};
 const ipc={handle(name,fn){handlers.push(name);ipcMain.handle(name,fn);},on(name,fn){events.push([name,fn]);ipcMain.on(name,fn);}};
 const main=await fs.readFile('main.cjs','utf8'),start=main.indexOf('async function hydrateSavedProject('),end=main.indexOf('\nipcMain.handle',start);
 const hydrate=require('node:vm').runInNewContext('('+main.slice(start,end).trim()+')',{...context,nativeTextEngine:provider,productCopyEngine:{},hash:require('../../core.cjs').hash,backendSelection:'artcraft',readPsd:()=>workflow.read(source)});
 const result=(t,name)=>t.history.filter(h=>h.type==='tool_result'&&h.tool===name).at(-1)?.result;
 const evidence='将1000Hz改为8000Hz，将untouched改为retained，将日期改为11月20日；保留原稿其他文字、位置和混合样式，另存副本。';
 const rules=[{find:'1000Hz',replace:'8000Hz',kind:'literal',evidence},{find:'untouched',replace:'retained',kind:'literal',evidence},{find:'11.18',replace:'11.20',kind:'date',evidence}];
 const audit=p=>{
  if(p.phase==='audit-batch')return {pages:p.pages.map(audit)};assert.equal(p.phase,'audit');
  const bytes=require('node:fs').readFileSync(p.finalDelivery.jpegPath),visual=p.visuals.find(v=>v.origin==='exported-jpeg');assert(Buffer.from(visual.dataURL.split(',')[1],'base64').equals(bytes));audits.push(p.finalDelivery.jpegPath);
  return {audit:require('../../services/design-page-audit.cjs').validateAudit({checks:require('../../services/design-page-audit.cjs').checks.map(id=>({id,verdict:'pass',evidence:'Deterministic transport fixture',layerKeys:[]})),designChecks:require('../../services/design-composition.cjs').dimensions.map(id=>({id,verdict:'accept',evidence:'Deterministic transport fixture'})),skillReviews:require('../../services/design-plugins/manifest.json').skills.map(s=>({id:s.id,verdict:'accept',evidence:'Deterministic transport fixture'}))},p)};
 };
 try{
  for(const [name,fn]of Object.entries({'codex-layout':audit,'load-codex-settings':()=>({mode:'local'}),'service-ready':()=>true,'layout-memory-status':()=>({}),'diagnostic-status':()=>({}),'diagnostic-renderer':()=>({}),'status':()=>({active:true,version:'fixture',authorization:{active:true},updates:{}}),'import-psd':async()=>[await workflow.read(source)],'save-project':async p=>{saved=structuredClone(p);await fs.writeFile(directory+'/project.json',JSON.stringify(saved,null,2));return directory+'/project.json'},'load-project':async()=>hydrate(JSON.parse(await fs.readFile(directory+'/project.json','utf8')))}))ipc.handle(name,safe(fn));
  service=require('../../services/agent-integration.cjs').installAgent({ipcMain:ipc,dialog:{showOpenDialog:async()=>({canceled:false,filePaths:selected})},window:()=>win,dataDirectory:()=>directory,settings:()=>({credentials:async()=>({mode:'local',localModel:'fixture'}),get:async()=>({mode:'local',localModel:'fixture',executable:'C:/fixture/codex.exe'})}),localEnv:()=>process.env,guard(){},isBusy:()=>false,safe,runArtboards:runMain,runPhotoshop:()=>assert.fail('Craft native flow must not enter Adobe export'),fetch:()=>assert.fail('No external model'),reportState:s=>{last=s},think:async t=>{
   const step=(tool,args)=>({kind:'tool',tool,arguments:JSON.stringify(args),message:'Deterministic demand handoff fixture',questions:[]});
   assert(!t.history.some(h=>h.type==='tool_error'),JSON.stringify(t.history.filter(h=>h.type==='tool_error')));
   switch(stage++){
    case 0:return step('import_source',{fileId:t.files[0].id});
    case 1:return step('inspect_native_text',{fileIndex:0});
    case 2:return step('prepare_text_replacements',{fileIndex:0,rules,userMessages:['forged'],provenanceId:'forged'});
    case 3:{const p=result(t,'prepare_text_replacements');assert.equal(p.matchedLayers,4);assert.equal(p.records.length,4);assert(p.records.every(r=>r.context.provenanceId!=='forged'));assert(p.records.some(r=>r.target==='Sale\n11.20'));assert(p.records.some(r=>r.target==='Sale 11.20'));return step('prepare_text_replacements',{fileIndex:0,rules});}
    case 4:{const p=result(t,'prepare_text_replacements');assert.equal(p.changed,false);return step('configure_native_text',{fileIndex:0,scanId:p.scanId,changes:p.changes});}
    case 5:return step('preview',{fileIndex:0});
    case 6:initialVisuals=[...t.visuals];assert(initialVisuals[0]?.startsWith('data:image/'));await new Promise(resolve=>{releasePlanning=resolve});return step('export_files',{fileIndices:[0]});
    case 8:return step('workspace',{});
    case 9:{const w=result(t,'workspace');assert.notEqual(w.files[0].nativeTextScanId,saved.files[0].nativeTextScanId);assert.equal(w.records.length,4);assert.equal(w.files[0].artboardPlan.boards.flatMap(b=>b.changes).length,4);return step('preview',{fileIndex:0});}
    case 10:assert.deepEqual(t.visuals,initialVisuals);return step('export_files',{fileIndices:[0]});
    default:assert.equal(result(t,'export_files').qualityPassed,true);return {kind:'complete',message:'Bounded native demand flow verified',tool:'',arguments:'{}',questions:[]};
   }
  }});
  require('../../services/work-records.cjs').installWorkRecords({ipcMain:ipc,safe,dataDirectory:()=>directory,version:'fixture',shell:{showItemInFolder(){}},hydrateProject:hydrate,isBusy:()=>false});
  win=new BrowserWindow({show:false,width:1400,height:960,webPreferences:{preload:path.resolve('preload.cjs'),contextIsolation:true,backgroundThrottling:false}});await win.loadFile(path.resolve('renderer/index.html'));
  const js=s=>win.webContents.executeJavaScript(s),wait=expression=>js(`new Promise((resolve,reject)=>{const start=Date.now(),timer=setInterval(()=>{if(${expression}){clearInterval(timer);resolve()}else if(Date.now()-start>60000){clearInterval(timer);reject(Error(${JSON.stringify(expression)}))}},20)})`);
  await wait(`document.getElementById('openAgentSidebar')?.onclick`);await js(`window.sparkitStartup?.skip?.()`);
  const invoke=async(name,args)=>{const r=await js(`window.desktop[${JSON.stringify(name)}](${JSON.stringify(args)})`);assert.equal(r.ok,true,r.error);return r.value;};
  const denied=await js(`window.desktop.agentArtboards({action:'metadata',source:${JSON.stringify({path:source,fingerprint:await require('../../photoshop-file-io.cjs').hashFile(source)})}})`);assert.equal(denied.ok,false);assert.match(denied.error,/没有接管/);
  await invoke('agentOutput');const attachments=await invoke('agentFiles',{paths:[source]});await invoke('agentStart',{request:evidence,fileIds:attachments.map(f=>f.fileId||f.id),workspaceMode:'independent'});
  for(let n=0;n<1200&&!releasePlanning&&!['completed','failed','stopped'].includes(last?.status);n++)await new Promise(r=>setTimeout(r,50));assert(releasePlanning,JSON.stringify(last));await invoke('agentPause');assert.equal(last.status,'paused');releasePlanning();await new Promise(resolve=>setImmediate(resolve));assert.equal(last.status,'paused');assert.equal(audits.length,0);assert.equal(last.history.some(h=>h.type==='tool_start'&&h.tool==='export_files'),false);await invoke('agentResume');
  for(let n=0;n<1200&&!['completed','failed','stopped'].includes(last?.status);n++)await new Promise(r=>setTimeout(r,50));
  assert.equal(last?.status,'completed',JSON.stringify(last));assert.equal(stage,8);assert.equal(audits.length,1);assert(last.history.some(h=>h.type==='workspace_reset'));
  await fs.writeFile(directory+'/task.json',JSON.stringify(last,null,2));
  await js(`document.getElementById('agentDialog').close();window.requestToasts=[];new MutationObserver(()=>window.requestToasts.push(document.getElementById('toast').textContent)).observe(document.getElementById('toast'),{childList:true,characterData:true,subtree:true});document.getElementById('saveProject').click()`);await wait(`window.requestToasts.some(s=>s.includes('项目已保存'))`);
  assert.equal(saved.records.length,4);assert(saved.records.every(r=>r.id.startsWith('request:')));const oldScan=saved.files[0].nativeTextScanId;
  await wait(`!document.getElementById('openProject').disabled`);await js(`document.getElementById('openProject').click()`);await wait(`window.requestToasts.some(s=>s.includes('项目已恢复'))`);
  const loaded=await hydrate(JSON.parse(await fs.readFile(directory+'/project.json','utf8')));assert.notEqual(loaded.files[0].nativeTextScanId,oldScan);
  const taskId=last.id;await invoke('agentFollowup',{text:'核对恢复后的项目，使用已有批准文案再次导出，不重复准备或改写文案。',fileIds:[]});for(let n=0;n<1200&&!['completed','failed','stopped'].includes(last?.status);n++)await new Promise(r=>setTimeout(r,50));assert.equal(last?.status,'completed',JSON.stringify(last));assert.equal(last.id,taskId);assert.equal(stage,12);assert.equal(audits.length,2);assert((await fs.readFile(audits[0])).equals(await fs.readFile(audits[1])));assert.equal(await require('../../photoshop-file-io.cjs').hashFile(source),sourceHash);await fs.writeFile(directory+'/task.json',JSON.stringify(last,null,2));
  const output=result(last,'export_files');await fs.writeFile(directory+'/verified.json',JSON.stringify({passed:true,actualInstallAgentTaskAuthorization:true,independentWorkspaceReset:true,actualRendererPreloadIpcAndMainFunctions:true,fullMainStartup:false,userDemandOnlyNoDocument:true,preparedLayers:4,singleAndMultilineDatesPreserved:true,repeatedPreparationReusesRecords:true,forgedProvenanceIgnored:true,unauthorizedNativeMetadataRefused:true,realSourceCli:true,nativeSaveReopen:true,pauseBeforeExportBlocksToolAndResumesSameTask:true,ordinaryProjectSaveOpenFromDisk:true,newScanOnRestore:true,sameTaskFollowupAfterRestore:true,restoredRendererPreviewIdentical:true,restoredFinalJpegIdentical:true,source:{path:source,fingerprint:sourceHash},sourceUnchanged:true,finalJpegExactByteAuditTransport:true,reviewVerdict:'deterministic;not-customer-visual-acceptance',adobe:false,externalModel:false,output},null,2));console.log('PASS request flow:',directory);
 }catch(e){if(win&&!win.isDestroyed())await fs.writeFile(directory+'/failure.png',(await win.webContents.capturePage()).toPNG());await fs.writeFile(directory+'/failure-task.json',JSON.stringify(last||{},null,2));throw e;}
 finally{releasePlanning?.();await service?.close();win?.destroy();for(const name of handlers)ipcMain.removeHandler(name);for(const [name,fn]of events)ipcMain.off(name,fn);}
};
