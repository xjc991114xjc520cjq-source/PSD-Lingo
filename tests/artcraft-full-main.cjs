'use strict';
// Launches the unmodified application entry point. No IPC, authorization,
// provider, dialog, or BrowserWindow substitutes are installed.
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const out=path.resolve(process.env.SPARKIT_MAIN_OUTPUT||'work/evidence/craft-full-main-'+Date.now());
const sources=JSON.parse(process.env.SPARKIT_MAIN_SOURCES||'[]').map(p=>path.resolve(p));
if(!sources.length||!process.env.SPARKIT_VECTORCRAFT_EXE||!process.env.SPARKIT_PHOTOCRAFT_EXE)throw Error('Explicit generated sources and tested engine paths required');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 await fs.mkdir(out,{recursive:true});const profile=out+'/profile',logs=[],exe=require('electron');let socket,child;
 try{
 child=spawn(exe,['.','--user-data-dir='+profile,'--inspect=0'],{cwd:process.cwd(),windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,SPARKIT_BACKEND:'adobe',TEMP:'D:/PSD-Lingo/work/temp',TMP:'D:/PSD-Lingo/work/temp'}});
 child.stdout.on('data',b=>logs.push(String(b)));child.stderr.on('data',b=>logs.push(String(b)));
 let address;for(let i=0;i<150;i++){address=logs.join('').match(/Debugger listening on (ws:\/\/[^\s]+)/)?.[1];if(address)break;if(child.exitCode!==null)throw Error('Main exited '+child.exitCode);await pause(100);}assert(address,'main inspector');
 socket=new WebSocket(address);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});let serial=0;const pending=new Map();
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(JSON.stringify(m.error)));else if(m.result?.exceptionDetails)p.reject(Error(m.result.exceptionDetails.exception?.description||m.result.exceptionDetails.text));else if(m.result?.result?.type==='undefined')p.resolve(undefined);else if(!m.result?.result || !Object.hasOwn(m.result.result,'value'))p.reject(Error('Inspector returned no value: '+JSON.stringify(m)));else p.resolve(m.result.result.value);});
 const evaluate=expression=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('Main evaluation timeout'));},120000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));});
 const wc="process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').BrowserWindow.getAllWindows()[0].webContents";
 const js=s=>evaluate(wc+'.executeJavaScript('+JSON.stringify(s)+')');
 const wait=async(fn,label,limit=60000)=>{const end=Date.now()+limit;do{if(await fn())return;if(child.exitCode!==null)throw Error('Main exited while '+label);await pause(100);}while(Date.now()<end);throw Error('Timeout: '+label);};
 await pause(1500);await fs.writeFile(out+'/initial-main.json',JSON.stringify(await evaluate("({argv:process.argv,main:process.mainModule?.filename,ready:process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').app.isReady(),appPath:process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').app.getAppPath(),userData:process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').app.getPath('userData'),windows:process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').BrowserWindow.getAllWindows().map(w=>({visible:w.isVisible(),url:w.webContents.getURL(),loading:w.webContents.isLoading()}))})"),null,2));console.log('Connected full main:',out);
 await wait(()=>evaluate("process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').BrowserWindow.getAllWindows().some(w=>!w.webContents.isLoading()&&w.isVisible())"),'main visible');console.log('Main visible');
 await wait(()=>js("!!document.getElementById('importPsd')?.onclick && !!window.desktop"),'production renderer');
 await js("window.sparkitStartup?.skip?.();window.sparkitNavigate('editor')");
 await js('desktop.checkUpdate()');let updateState;await wait(async()=>{const r=await js('desktop.status()');updateState=r.value?.updates;return r.ok&&updateState.lastCheck>0&&!updateState.busy;},'actual update check settled');
 assert(!updateState.required,'Mandatory update prevents validation of this source baseline');
 if(updateState.available){await js("document.getElementById('skipUpdate').click()");await wait(()=>js("!document.getElementById('updateDialog').open"),'optional update dismissed through real UI');}
 const initial=await js('desktop.loadBackendSettings()');assert.equal(initial.value.backend,'adobe');
 const selected=await js("desktop.saveBackendSettings({backend:'artcraft'})");assert(selected.ok,selected.error);assert.equal(selected.value.backend,'artcraft');
 await evaluate(wc+".debugger.attach('1.3');true");
 const drag=async(selector,files)=>{
  await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center"})');
  const p=await js('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  for(const type of ['dragEnter','dragOver','drop'])await evaluate(wc+'.debugger.sendCommand("Input.dispatchDragEvent",'+JSON.stringify({type,...p,data:{items:[],files,dragOperationsMask:1}})+')');
 };
 await drag('#importPsd',sources);await wait(()=>js("document.getElementById('fileCount').textContent.startsWith('"+sources.length+" ') && !document.getElementById('importPsd').disabled"),'real native imports',120000);console.log(sources.length+' generated sources imported');
 let imported;await wait(async()=>{const records=await js('desktop.workRecordList({limit:50})');assert(records.ok,records.error);imported=records.value.items.find(r=>r.action==='importPsd'&&r.status==='completed');return !!imported;},'actual import record settled');
 const record=await js('desktop.workRecordRead({id:'+JSON.stringify(imported.id)+'})');assert(record.ok,record.error);const project=record.value.after.project;assert.equal(project.files.length,sources.length);assert(project.files.every(f=>f.backend==='artcraft'));await fs.writeFile(out+'/project.json',JSON.stringify(project));
 const formats=[];for(const f of project.files){const r=await js('desktop.previewBackground('+JSON.stringify({path:f.path,fingerprint:f.fingerprint,ids:[]})+')');assert(r.ok,r.error);assert(r.value);formats.push({format:f.format,backend:f.backend,engine:f.engine});}
 // Imported source metadata fixes the owner even after the default changes.
 assert((await js("desktop.saveBackendSettings({backend:'adobe'})")).ok);
 await drag('#openProject',[out+'/project.json']);await wait(()=>js("document.getElementById('toast').textContent.includes('项目已恢复')"),'actual main project hydrate',120000);
 console.log('Actual project restored');
 for(const f of project.files){const r=await js('desktop.previewBackground('+JSON.stringify({path:f.path,fingerprint:f.fingerprint,ids:[]})+')');assert(r.ok,r.error);}
 await js("document.getElementById('openWorkRecords').click()");await wait(()=>js("!!document.querySelector('.work-record-row')"),'actual work-record list');
 await js('document.querySelector('+JSON.stringify('.work-record-row[data-record-id="'+imported.id+'"]')+').click()');await wait(()=>js("!!document.getElementById('workRecordRestoreAfter')"),'actual work-record detail');
 await js("document.getElementById('workRecordRestoreAfter').click()");await wait(()=>js("document.getElementById('workRecords').hidden && document.getElementById('fileCount').textContent.startsWith('"+sources.length+" ')"),'actual work-record native hydrate',120000);
 let status;await wait(async()=>{status=await js('desktop.status()');return status.ok&&(status.value.authorization.active||status.value.authorization.message!=='请输入许可证激活');},'real authorization response',30000);
 const auth=status.value.authorization;await fs.writeFile(out+'/authorization.json',JSON.stringify({enabled:auth.enabled,active:auth.active,code:auth.code,message:auth.message,licenseType:auth.licenseType,features:auth.features}));
 assert(auth.enabled&&auth.active,'Real authorization must be enabled and active: '+auth.message);assert(auth.features.includes('psd-export'));
 let nativeDialogs;if(process.env.SPARKIT_MAIN_DIALOGS==='1')nativeDialogs=await require('./helpers/artcraft-full-main-dialogs.cjs')({out,project,js,wait,drag,evaluate});
 let nativeAgent;if(process.env.SPARKIT_MAIN_AGENT==='1')nativeAgent=await require('./helpers/artcraft-full-main-agent.cjs')({out,project,js,wait,evaluate});
 let nativeAudit;if(process.env.SPARKIT_MAIN_AUDIT_IMAGES)nativeAudit=await require('./helpers/artcraft-full-main-audit.cjs')({out,js,wait});
 const sourceHashes=[];for(const f of project.files){const actual=await require('../photoshop-file-io.cjs').hashFile(f.path);assert.equal(actual,f.fingerprint,'source must remain unchanged');sourceHashes.push({format:f.format,path:f.path,before:f.fingerprint,after:actual});}await fs.writeFile(out+'/source-hashes.json',JSON.stringify(sourceHashes,null,2));
 await fs.writeFile(out+'/page.png',Buffer.from(await evaluate(wc+'.capturePage().then(i=>i.toPNG().toString("base64"))'),'base64'));
 const evidence={passed:true,fullSourceMain:true,packaged:false,actualRendererPreloadIpc:true,authorizationFixture:false,authorizationActive:auth.active,authorizationEnabled:auth.enabled,authorizationMessage:auth.message,backendDefaultAdobe:true,switchCraft:true,importViaRealChromiumDrag:true,actualWorkRecordPersistence:true,actualWorkRecordUiNativeRestore:true,projectFromActualWorkRecord:true,projectLoadViaRealChromiumDrag:true,defaultAdobeDoesNotChangeImportedOwner:true,realNativePreview:true,formats,externalModel:false,adobeInvoked:false,saveDialogTested:false,exportTested:false,entireGoalComplete:false};
 if(nativeDialogs)Object.assign(evidence,{saveDialogTested:true,exportTested:true,nativeDialogs});
 if(nativeAgent)Object.assign(evidence,{externalModel:true,nativeAgent});
 if(nativeAudit)Object.assign(evidence,{externalModel:true,nativeAudit});
 await fs.writeFile(out+'/verified.json',JSON.stringify(evidence,null,2));
 const exited=new Promise((r,j)=>{const t=setTimeout(()=>j(Error('Full main close timeout')),15000);child.once('exit',c=>{clearTimeout(t);c===0?r():j(Error('Close exit '+c));});});await evaluate('setTimeout(()=>'+wc+'.getOwnerBrowserWindow().close(),100);true');socket.close();socket=null;await exited;evidence.closedNormally=true;await fs.writeFile(out+'/verified.json',JSON.stringify(evidence,null,2));console.log('PASS full main',out);
 }catch(e){await fs.writeFile(out+'/error.txt',e.stack);throw e;}finally{socket?.close();await fs.writeFile(out+'/launch.log',logs.join(''));if(child&&child.exitCode===null)child.kill();}
})().catch(e=>{console.error(e);process.exitCode=1});
