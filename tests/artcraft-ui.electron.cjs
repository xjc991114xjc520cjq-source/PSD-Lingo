// Real renderer/preload + real Craft processes. File pickers use synthetic inputs.
const {app,BrowserWindow,ipcMain,nativeImage}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
const {hashFile}=require('../photoshop-file-io.cjs');
const root=path.resolve(__dirname,'..'),out=path.resolve('work/evidence/ui-'+Date.now());
const multiBoard=/^boards/.test(process.env.ARTCRAFT_UI_SCENARIO||''),duplicateBoards=process.env.ARTCRAFT_UI_SCENARIO==='boards-duplicate';
app.setPath('userData',path.join(out,'profile'));app.on('window-all-closed',()=>{});
let window,current,saved,exported,plan,records,workflow,fontRequests=[];
const fontWorkflow=require('../services/typography-workflow.cjs').createTypographyWorkflow({directory:()=>path.join(out,'font-previews'),runArtboards:()=>assert.fail('Craft typography must not invoke Adobe'),runPhotoshop:async(p,d)=>require('../native-runner.cjs').runNativePlan(p,{isArtcraft:()=>true,artcraft:p=>workflow.run(p,d)})});
const backendSettings=new (require('../services/artcraft/settings.cjs').BackendSettings)(path.join(out,'settings'));
const errors=[],safe=fn=>async(_e,arg)=>{try{return {ok:true,value:await fn(arg)}}catch(error){errors.push(error.message);return {ok:false,error:error.message};}};
for(const [name,fn]of Object.entries({
 'load-codex-settings':()=>({mode:'local'}),'service-ready':()=>true,'agent-state':()=>null,'layout-memory-status':()=>({}),'diagnostic-status':()=>({}),
 'load-backend-settings':()=>backendSettings.get(),'save-backend-settings':v=>backendSettings.save(v),
 'status':()=>({active:true,version:'artcraft-fixture',authorization:{active:true},updates:{}}),
 'import-psd':async()=>{assert.equal((await backendSettings.get()).backend,'artcraft');return [await workflow.read(current)];},
 'import-document':()=>({records,name:'approved.txt',path:path.join(out,'approved.txt'),fingerprint:'fixture-approved'}),
 'preview-background':p=>workflow.background(p.path,p.ids,p),
 'installed-fonts':p=>workflow.fonts(p.format==='AI'?'vectorcraft':'photocraft',{refresh:p.refresh}),
 'typography-workflow':p=>{fontRequests.push({action:p.action,boardKey:p.boardKey,boardId:p.boardId,boardName:p.boardName});return fontWorkflow(p);},
 'sku-choose-output':()=>path.join(out,'fonts-output'),
 'save-project':async p=>{saved=structuredClone(p);await fs.writeFile(path.join(out,'project.json'),JSON.stringify(saved,null,2));return path.join(out,'project.json');},
 'load-project':async()=>({...saved,files:await Promise.all(saved.files.map(async f=>{assert.equal(f.backend,'artcraft');return {...f,...await workflow.read(f.path)};}))}),
 'run-photoshop':async p=>{plan=p;exported=await require('../native-runner.cjs').runNativePlan(p,{isArtcraft:()=>true,artcraft:p=>workflow.run(p,path.join(out,'output')),illustrator:()=>assert.fail('Adobe must not be called'),photoshop:()=>assert.fail('Adobe must not be called')});return exported;}
}))ipcMain.handle(name,safe(fn));
const workRecords=require('../services/work-records.cjs').installWorkRecords({ipcMain,safe,dataDirectory:()=>out,version:'fixture',shell:{showItemInFolder(){}},hydrateProject:async p=>p,isBusy:()=>false});
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});await fs.writeFile(path.join(out,'approved.txt'),'Updated');
 records=[{id:'r',key:'1',target:'Updated',digest:require('../core.cjs').hash('Updated'),source:'approved.txt'}];
 const evidence=[];
 for(const kind of (multiBoard?['vectorcraft']:['photocraft','vectorcraft'])){
  try{
  const dir=path.join(out,kind);await fs.mkdir(dir,{recursive:true});await fs.mkdir(path.join(out,'fonts-output'),{recursive:true});workflow=new ArtcraftWorkflow({directory:path.join(dir,'sessions'),nativeImage,executables:{photocraft:process.env.SPARKIT_PHOTOCRAFT_EXE}});
  current=path.join(dir,kind==='photocraft'?'source.psd':'source.ai');
  const seed=await workflow.document(kind,current);
  try{await seed.session.execute('file.new',{width:480,height:320,name:'UI fixture'});await seed.session.execute(kind==='photocraft'?'type.create':'text.create',{x:35,y:110,text:'Original',font:'Arial',size:26});
   if(multiBoard){await seed.session.execute('artboard.setProps',{index:0,name:duplicateBoards?'Same':'Left'});await seed.session.execute('artboard.new',{x:540,y:40,width:360,height:240,name:duplicateBoards?'Same':'Right'});await seed.session.execute('text.create',{x:570,y:120,text:'Secondary',font:'Arial',size:26});}
   const staged=path.join(seed.directory,path.basename(current));await seed.save(staged);await fs.copyFile(staged,current);
  }finally{seed.close();}
  const sourceHash=await hashFile(current);saved=exported=plan=null;fontRequests=[];
  window=new BrowserWindow({show:false,width:1400,height:960,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,backgroundThrottling:false}});
  const js=code=>window.webContents.executeJavaScript(code),wait=condition=>js(`new Promise((resolve,reject)=>{const start=Date.now(),timer=setInterval(()=>{if(${condition}){clearInterval(timer);resolve()}else if(Date.now()-start>15000){clearInterval(timer);reject(Error(${JSON.stringify(condition)}))}},25)})`);
  await window.loadFile(path.join(root,'renderer/index.html'));await js(`window.fixtureToasts=[];new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.textContent)window.fixtureToasts.push(node.textContent)}).observe(document.getElementById('toast'),{childList:true,subtree:true})`);await wait(`document.getElementById('importPsd')?.onclick&&window.sparkitStartup&&!document.documentElement.classList.contains('spark-booting')`);await js(`window.sparkitStartup.skip();document.querySelector('.spark-sidebar [data-route="settings"]').click()`);
  await wait(`document.getElementById('settingsDialog').open&&document.getElementById('documentBackendStatus').textContent!=='正在读取…'`);
  await js(`document.getElementById('documentBackend').closest('details').open=true;document.getElementById('documentBackend').value='artcraft';document.getElementById('documentBackend').dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('saveDocumentBackend').click()`);
  await wait(`document.getElementById('documentBackendStatus').textContent.includes('已保存')`);await js(`Promise.all(document.getElementById('settingsDialog').getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})))`);await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);await fs.writeFile(path.join(dir,'settings.png'),(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
  await js(`document.getElementById('closeSettings').click()`);await wait(`!document.getElementById('settingsDialog').open`);await js(`document.querySelector('.spark-home [data-action="import"]').click()`);
  await wait(`document.querySelector('#toast').textContent.includes('已读取 1 份')`);
  await wait(`document.body.dataset.sparkRoute==='editor'`);
  await js(`document.getElementById('importDoc').click()`);await wait(`document.querySelector('#records .record')`);
  await js(`document.querySelector('#records .record').click();document.getElementById('confirmBinding').click()`);
  if(multiBoard)await js(`document.querySelectorAll('#layers .layer-card')[1].click();document.querySelector('#records .record').click();document.getElementById('confirmBinding').click()`);
  await js(`document.getElementById('saveProject').click()`);
  await wait(`document.querySelector('#toast').textContent.includes('项目已保存')`);assert.equal(saved.files[0].backend,'artcraft');assert.equal(saved.files[0].engine,kind);
  await js(`document.getElementById('openProject').click()`);await wait(`window.fixtureToasts.some(text=>text.includes('项目已恢复'))`);
  await js(`document.getElementById('run').click()`);await wait(`document.getElementById('confirmActionAccept')`);await js(`document.getElementById('confirmActionAccept').click()`);
  await wait(`document.querySelector('#toast').textContent.includes('已保存 1 份')||document.querySelector('#toast').textContent.includes('失败 1 份')`);
  assert.equal(exported?.failed,0,JSON.stringify({exported,errors}));assert.equal(exported.saved,1);assert.ok(plan.files[0].jobs[0].previewLayout);
  const receipt=exported.results[0],jpg=await fs.readFile(multiBoard?receipt.delivery.boards[0].path:receipt.jpg),decoded=nativeImage.createFromBuffer(jpg);assert.equal(decoded.isEmpty(),false);assert.deepEqual(decoded.getSize(),{width:480,height:320});assert.equal(await hashFile(current),sourceHash);
  if(multiBoard){assert.equal(plan.files[0].jobs.length,2);assert.equal(receipt.delivery.verified,true);assert.deepEqual(receipt.delivery.boards.map(b=>[b.width,b.height]),[[480,320],[360,240]]);}
  await wait(`!document.getElementById('settingsDialog').open&&!document.getElementById('appConfirmDialog')`);await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
  await fs.writeFile(path.join(dir,'ui.png'),(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());await fs.writeFile(path.join(dir,'plan.json'),JSON.stringify(plan,null,2));await fs.writeFile(path.join(dir,'receipt.json'),JSON.stringify(exported,null,2));
  evidence.push({kind,sourceHash,importedByButton:true,boundByButton:true,projectSaveRestore:true,exportByButton:true,decodedJpg:decoded.getSize(),visualAcceptance:'pending'});
  await js(`document.getElementById('openTypography').click()`);
  await wait(`document.getElementById('typographyFontStatus').dataset.state==='ready'`);
  await js(`const family=document.getElementById('typographyFamily');family.value='Arial';family.dispatchEvent(new Event('change',{bubbles:true}));const face=document.getElementById('typographyFace');face.value=[...face.options].find(o=>o.textContent.startsWith('Bold · ')).value;face.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('typographyPreview').click()`);
  await wait(`!document.getElementById('typographyPreview').disabled&&document.getElementById('typographyStatus').textContent.length>0`);
  const fontStatus=await js(`document.getElementById('typographyStatus').textContent`);assert.ok(fontStatus.includes('已配置'),fontStatus);
  if(multiBoard){
   const options=await js(`({current:document.getElementById('typographyBoard').value,values:[...document.getElementById('typographyBoard').options].map(o=>o.value)})`);
   assert.equal(options.values.length,2);assert.equal(new Set(options.values).size,2,'each board option needs a unique identity');
   const initial=options.current,alternate=options.values.find(v=>v!==initial),width=key=>saved.files[0].artboards.find(b=>'id:'+b.id===key).box[2];
   await js(`document.getElementById('typographyBoard').value=${JSON.stringify(alternate)};document.getElementById('typographyBoard').dispatchEvent(new Event('change',{bubbles:true}))`);
   await wait(`document.getElementById('typographyPreview').disabled===false&&document.querySelector('.typography-proof figure:nth-of-type(2) img').naturalWidth===${width(alternate)}`);
   await js(`Promise.all([...document.querySelectorAll('.typography-proof img')].map(image=>image.decode())).then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))`);
   await fs.writeFile(path.join(dir,'typography-alternate.png'),(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
   assert.equal(fontRequests.at(-1).boardKey,alternate,'lazy request uses selected identity');const count=fontRequests.length;
   await js(`document.getElementById('typographyBoard').value=${JSON.stringify(initial)};document.getElementById('typographyBoard').dispatchEvent(new Event('change',{bubbles:true}))`);
   await wait(`document.getElementById('typographyPreview').disabled===false&&document.querySelector('.typography-proof figure:nth-of-type(2) img').naturalWidth===${width(initial)}`);
   assert.equal(fontRequests.length,count,'return to first board reuses cached actual image');
  }
  await js(`document.getElementById('typographySave').click()`);
  await wait(`document.getElementById('typographyStatus').textContent.includes('已另存')||document.getElementById('typographyStatus').textContent.includes('失败')`);
  assert.ok((await js(`document.getElementById('typographyStatus').textContent`)).includes('已另存'));
  await fs.writeFile(path.join(dir,'typography.png'),(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
  await fs.writeFile(path.join(dir,'font-preview-requests.json'),JSON.stringify(fontRequests,null,2));evidence.at(-1).typographyPanel={catalogLoaded:true,actualBoldSelected:true,preview:true,save:true,...(multiBoard?{boards:2,selectedSecondBoard:true}:{}),visualAcceptance:'pending'};assert.equal(await hashFile(current),sourceHash);
  window.destroy();window=null;
  }catch(error){errors.push(kind+': '+error.message);if(window&&!window.isDestroyed()){await fs.writeFile(path.join(out,kind,'failure-state.json'),JSON.stringify(await window.webContents.executeJavaScript(`({toast:document.getElementById('toast').textContent,history:window.fixtureToasts,status:document.getElementById('typographyStatus')?.textContent,board:document.getElementById('typographyBoard')?.value})`),null,2));await fs.writeFile(path.join(out,kind,'failure.png'),(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());window.destroy();window=null;}}
 }
 await fs.writeFile(path.join(out,'verified.json'),JSON.stringify({evidence,errors},null,2));console.log('Evidence:',out);assert.deepEqual(errors,[]);
}).catch(async error=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(path.join(out,'error.txt'),error.stack);if(window&&!window.isDestroyed()){const status=await window.webContents.executeJavaScript(`({status:document.getElementById('typographyStatus')?.textContent,toast:document.getElementById('toast')?.textContent,body:document.body.innerText.slice(-4000)})`);await fs.writeFile(path.join(out,'failure-state.json'),JSON.stringify({status,errors},null,2));console.error(status);await fs.writeFile(path.join(out,'failure.png'),(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());}console.error(error);process.exitCode=1;}).finally(async()=>{await workRecords.flush();window?.destroy();app.exit(process.exitCode||0);});
