// Actual bulk renderer + browser controls + preload/IPC; synthetic backend only.
const {app,BrowserWindow,ipcMain,nativeImage}=require('electron');
const fs=require('fs/promises'),path=require('path'),assert=require('assert/strict'),esbuild=require('esbuild');
const root=path.resolve(__dirname,'..'),out=path.join(root,'work/bulk-edit-conflicts-ui');let w;
app.setPath('userData',out+'/profile');
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});await fs.rm(out+'/error.txt',{force:true});
 const calls=[],checks=[],errors=[];let releasePreview,previewStarted;
 const image='data:image/png;base64,'+nativeImage.createFromBitmap(Buffer.alloc(200*100*4,255),{width:200,height:100}).toPNG().toString('base64');
 const items=[0,1].map(i=>({key:'text'+i,name:'Text '+i,original:'Old',box:[i*100+10,20,60,20],board:{id:i+1,name:'Board '+i,box:[i*100,0,100,100]},depth:0,source:'fixture',issues:[]}));
 ipcMain.handle('bulk-test',async(_e,method,payload)=>{calls.push({method,payload});if(method==='saveProject'){await fs.writeFile(out+'/project.json',JSON.stringify(payload));return true;}if(method==='loadProject'){const saved=JSON.parse(await fs.readFile(out+'/project.json','utf8'));for(const f of saved.files){f.preview=image;f.metadata={bitsPerChannel:8,colorMode:3,width:200,height:100,layers:[{id:1,original:'Old',box:[10,20,60,20],size:20}],containers:[]};}return saved;}if(method==='bulkScan')return {scanId:payload.path,width:200,height:100,items,issues:[],dependencies:[],preview:image};if(method==='bulkPreview'){if(releasePreview){previewStarted();await releasePreview.promise;}return {preview:image};}if(method==='bulkExport')return {output:'synthetic.psd'};throw Error(method);});
 const preload=out+'/preload.cjs';await fs.writeFile(preload,`const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('testBridge',{call:(m,p)=>ipcRenderer.invoke('bulk-test',m,p)});`);
 await fs.writeFile(out+'/fixture.html',`<html><head><link rel="stylesheet" href="${require('url').pathToFileURL(root+'/renderer/style.css').href}"></head><body><button id="openBatch">Batch</button><button id="saveProject">Save</button></body></html>`);
 w=new BrowserWindow({show:false,width:1440,height:960,webPreferences:{preload,contextIsolation:true,backgroundThrottling:false}});w.webContents.on('console-message',(_e,l,m)=>{if(l>=3)errors.push(m)});await w.loadFile(out+'/fixture.html');
 const js=s=>w.webContents.executeJavaScript(s),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`);
 const code=esbuild.buildSync({stdin:{contents:`import {installBulkReplace} from './renderer/bulk-replace.js';window.installBulkReplace=installBulkReplace;`,resolveDir:root},bundle:true,format:'iife',write:false}).outputFiles[0].text;await js(code);
 await js(`window.state={files:[]};window.controller=installBulkReplace({state,file:()=>state.files[0],layer:()=>state.files[0]?.layers[0],call:testBridge.call,toast:s=>window.lastToast=s,$:id=>document.getElementById(id)});true;`);
 const source=n=>({path:'fixture'+n+'.psd',name:'Fixture '+n,fingerprint:'unchanged',layers:[{id:1,original:'Old'}]});
 async function reset(files=[source(1)]){await js(`if(controller.dialog.open)controller.dialog.close();state.files=${JSON.stringify(files)};window.lastToast='';document.getElementById('bulkStatus').textContent='';document.getElementById('openBulkReplace').click();`);}
 const idle=()=>js(`new Promise((resolve,reject)=>{const start=Date.now(),t=setInterval(()=>{if(!controller.isBusy()){clearInterval(t);resolve()}else if(Date.now()-start>15000){clearInterval(t);reject(Error('bulk task timed out'))}},10)})`);
 async function failWithoutCalls(action){const count=calls.length,before=await js('JSON.stringify(state.files)');await click(action);await idle();assert.equal(calls.length,count,action+' must stop before IPC');assert.equal(await js('JSON.stringify(state.files)'),before,'workspace unchanged');assert.match(await js('window.lastToast'),/已有|先|原稿已变化/);}
 const cases=[
  ['bound',{layers:[{id:1,original:'Old',recordId:'r'}]}],
  ['containers',{containerEdits:[{layerId:2}]}],['extracted',{extractedContainers:[{id:-1}]}],
  ['artboards',{artboardPlan:{operation:'edit'}}],['mixed',{mixedTextEdits:[{layerId:1}]}],
  ['font',{layers:[{id:1,original:'Old',typography:{font:'New'}}]}],['font-plan',{typographyEdits:[{layerId:1}]}],
  ['created',{layers:[{id:-1,original:'New',nativeCreation:{}}]}],
  ['hidden',{layers:[{id:1,original:'Old',nativeDisposition:'hidden'}]}],['clear',{layers:[{id:1,original:'Old',nativeDisposition:'clear'}]}],
  ['artwork',{artworkHides:[{objectId:'shape:2'}]}],['manual',{layers:[{id:1,original:'Old',manual:{enabled:true,size:20}}]}],
  ['position',{layers:[{id:1,original:'Old',position:{x:10,y:20}}]}],['paragraph',{layers:[{id:1,original:'Old',textLayout:{}}]}],
 ];
 // Regression: a plan used to pass scan, which reads disk and omits workspace edits.
 for(const [name,patch]of cases){await reset([{...source(1),...patch}]);assert.equal(await js('controller.dialog.open'),false,name+' blocked at entry');const before=calls.length;await click('bulkScan');await idle();assert.equal(calls.length,before,name+' scan must not ignore existing edits');assert.match(await js('window.lastToast'),/已有/);checks.push(name+' blocked');}
 // Cached scans must not bypass the check for a later workspace edit.
 for(const [name,patch]of cases){await reset();await click('bulkScan');await idle();await js(`Object.assign(state.files[0],${JSON.stringify(patch)});document.getElementById('bulkTarget').value='New'`);await failWithoutCalls('bulkTrial');checks.push(name+' cached trial blocked');}
 // Independent bulk state and read-only scan metadata are allowed.
 const clean={...source(1),nativeTextScanId:'read-only',productCopyScanId:'read-only',containers:[{id:9}],typographySettings:{font:'Old'}};
 await reset([clean]);await click('bulkScan');await idle();await js(`document.getElementById('bulkTarget').value='New'`);await click('bulkTrial');await idle();assert.equal(await js('state.files[0].bulkState.edits.length'),1);
 await click('bulkApply');await idle();assert.equal(await js('state.files[0].bulkState.edits.length'),2);
 await js(`state.files[0].artboardPlan={operation:'edit'}`);await failWithoutCalls('bulkUndo');await failWithoutCalls('bulkReset');await failWithoutCalls('bulkExport');await js(`delete state.files[0].artboardPlan`);
 await click('bulkUndo');await idle();assert.equal(await js('state.files[0].bulkState.edits.length'),1);await js(`state.files[0].artworkHides=[{objectId:'shape:2'}]`);await failWithoutCalls('bulkRedo');await js(`delete state.files[0].artworkHides`);
 await click('bulkRedo');await idle();assert.equal(await js('state.files[0].bulkState.edits.length'),2);await click('bulkExport');await idle();assert.equal(calls.at(-1).method,'bulkExport');checks.push('clean scan trial apply undo redo export preserved; later conflicts block undo redo reset export');
 // A conflict on the second file must be detected before the first expensive call.
 await reset([source(1),{...source(2),artboardPlan:{operation:'edit'}}]);await failWithoutCalls('bulkScanAll');checks.push('scan-all preflight atomic');
 await reset([source(1),source(2)]);await click('bulkScanAll');await idle();await click('bulkScan');await idle();await js(`document.getElementById('bulkScope').value='all';document.getElementById('bulkTarget').value='New'`);await click('bulkTrial');await idle();await js(`state.files[1].artworkHides=[{objectId:'shape:2'}]`);await failWithoutCalls('bulkApply');checks.push('multi-file apply preflight before first preview');
 const pending={edits:[{key:'text0',original:'Old',target:'New'}]};await reset([{...source(1),bulkState:pending},{...source(2),bulkState:pending,artworkHides:[{objectId:'shape:2'}]}]);await failWithoutCalls('bulkExport');checks.push('export preflight before first output');
 const count=calls.length;await assert.rejects(js(`controller.prepareReplay('bulkExport')`));assert.equal(calls.length,count);checks.push('replay preflight');
 // Use actual save/open handlers and parseImported, crossing preload/IPC and disk JSON.
 const appSource=await fs.readFile(root+'/renderer/app.js','utf8');
 const parseCode=appSource.slice(appSource.indexOf('async function parseImported('),appSource.indexOf('\nfunction render()'));
 const projectCode=appSource.slice(appSource.indexOf("$('saveProject').onclick=task("),appSource.indexOf("$('openProject').onclick="));
 const recovery=esbuild.buildSync({stdin:{contents:`import {restoreExtractedContainers} from './renderer/extracted-container-state.js';import {validateArtworkHides} from './artwork-visibility.cjs';import {validateMixedEdits} from './mixed-text.cjs';import {validateCreation} from './native-text-objects.cjs';const $=id=>document.getElementById(id),call=testBridge.call,task=fn=>fn,layer=()=>state.files[0]?.layers[0],render=()=>{},fitView=()=>{},toast=s=>window.lastToast=s;${parseCode};${projectCode};window.parseRecovery=parseImported;window.openRecovery=openSavedProject;`,resolveDir:root},bundle:true,format:'iife',write:false}).outputFiles[0].text;
 await js(`for(const id of ['magneticSnap','alignmentTarget']){const n=document.createElement('input');n.id=id;document.body.append(n);}state.records=[];`);await js(recovery);
 await reset();await click('bulkScan');await idle();await js(`document.getElementById('bulkTarget').value='New'`);await click('bulkTrial');await idle();
 await js(`document.getElementById('saveProject').onclick()`);const savedBulk=JSON.parse(await fs.readFile(out+'/project.json','utf8'));assert.equal(savedBulk.files[0].bulkState.edits.length,1);
 await js(`state.files=[];openRecovery()`);assert.equal(await js(`Object.hasOwn(state.files[0].layers[0],'copyAdjustment')`),false,'ordinary saved text must not gain a phantom adjustment');await click('openBulkReplace');assert.equal(await js('controller.dialog.open'),true);await click('bulkScan');await idle();await click('bulkExport');await idle();assert.equal(calls.at(-1).method,'bulkExport');checks.push('actual save/open bulk state remains reusable');
 const restoredItem={...savedBulk.files[0],preview:image,metadata:{bitsPerChannel:8,colorMode:3,width:200,height:100,layers:[{id:1,original:'Old',box:[10,20,60,20],size:20}],containers:[]}};
 for(const adjustment of [undefined,null,{},[],{text:undefined},{text:9},{text:'Different'}]){const input=structuredClone(restoredItem);input.layers[0].copyAdjustment=adjustment;const result=await js(`parseRecovery(${JSON.stringify(input)})`);assert.equal(Object.hasOwn(result.layers[0],'copyAdjustment'),false);}
 const valid=structuredClone(restoredItem);valid.layers[0].customText='New';valid.layers[0].copyAdjustment={text:'New',ruleId:'price-role-label',before:'Old',sourceDigest:'digest',recordId:'r'};const parsed=await js(`parseRecovery(${JSON.stringify(valid)})`);assert.deepEqual(parsed.layers[0].copyAdjustment,valid.layers[0].copyAdjustment);await reset([parsed]);assert.equal(await js('controller.dialog.open'),false);await failWithoutCalls('bulkScan');checks.push('matching real adjustment restored and blocked; absent malformed or mismatched adjustment omitted');
 // Do not apply an in-flight preview if a new workspace edit appears during the await.
 await reset();await click('bulkScan');await idle();let release;releasePreview={promise:new Promise(r=>release=r)};const started=new Promise(r=>previewStarted=r);await js(`document.getElementById('bulkTarget').value='New';document.getElementById('bulkTrial').click()`);await started;await js(`state.files[0].artworkHides=[{objectId:'shape:2'}]`);release();await idle();releasePreview=null;assert.equal(await js('state.files[0].bulkState'),undefined);assert.match(await js('window.lastToast'),/已有/);checks.push('in-flight conflicting preview discarded');
 await fs.writeFile(out+'/page.png',(await w.webContents.capturePage()).toPNG());assert.deepEqual(errors.filter(e=>!e.includes('Content-Security-Policy')),[]);await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,checks,calls: calls.map(c=>c.method),errors,adobeInvoked:false,craftInvoked:false,externalModelInvoked:false,syntheticBackend:true},null,2));
}).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);if(w)await fs.writeFile(out+'/failure.png',(await w.webContents.capturePage()).toPNG());process.exitCode=1;}).finally(()=>{w?.destroy();app.exit(process.exitCode||0)});
