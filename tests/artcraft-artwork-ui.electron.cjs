'use strict';
// Real renderer, preload, IPC, VectorCraft, project persistence and delivery.
const {app,BrowserWindow,ipcMain,nativeImage}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const root=path.resolve('.'),out=path.resolve('work/evidence/artwork-ui-'+Date.now());let win,saved,exported,submitted,inspections=0;
const colorCount=(image,color)=>{const bytes=image.toBitmap();let count=0;for(let i=0;i<bytes.length;i+=4)if(bytes[i+(color==='red'?2:0)]>180&&bytes[i+1]<80&&bytes[i+(color==='red'?0:2)]<80&&bytes[i+3]>200)count++;return count;};
app.setPath('userData',out+'/profile');app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const source=out+'/source.ai',workflow=new ArtcraftWorkflow({directory:out+'/sessions',nativeImage}),seed=await workflow.document('vectorcraft',source);
 try{
  await seed.session.execute('file.new',{width:600,height:400});await seed.session.execute('artboard.setProps',{index:0,name:'Same'});await seed.session.execute('artboard.new',{x:650,y:0,width:600,height:400,name:'Same'});
  for(let board=0;board<2;board++){
   const ids=[];for(let i=0;i<2;i++){ids.push((await seed.session.execute('shape.rectangle',{x:40+650*board+i*25,y:50,width:15,height:20})).id);await seed.session.execute('paint.setFill',{color:board?'#0000ff':'#ff0000'});await seed.session.execute('paint.setStroke',{none:true});}
   await seed.session.execute('select.set',{ids});await seed.session.execute('object.group',{});await seed.session.execute('text.create',{x:40+650*board,y:150,text:'Keep source '+board,font:'Arial',size:20,color:'#223344'});
  }
  const staged=seed.directory+'/source.ai';await seed.save(staged);await fs.copyFile(staged,source);
 }finally{seed.close();}
 const imported=await workflow.read(source),errors=[];
 const safe=fn=>async(_e,v)=>{try{return {ok:true,value:await fn(v)}}catch(e){return {ok:false,error:e.message}}};
 for(const [name,fn]of Object.entries({
  'load-codex-settings':()=>({mode:'local'}),'service-ready':()=>true,'layout-memory-status':()=>({}),'diagnostic-status':()=>({}),'record-layout-sample':()=>({}),'status':()=>({active:true,version:'fixture',authorization:{active:true},updates:{}}),
  'import-psd':()=>workflow.read(source).then(f=>[f]),'preview-background':p=>workflow.background(p.path,p.ids,p),
  'inspect-artwork':p=>{assert.equal(p.path,source);assert.equal(p.fingerprint,imported.fingerprint);inspections++;return workflow.inspectArtwork(p.path,p);},
  'save-project':async p=>{saved=structuredClone(p);await fs.writeFile(out+'/project.json',JSON.stringify(saved));return out+'/project.json'},
  'load-project':async()=>({...saved,files:await Promise.all(saved.files.map(async f=>({...f,...await workflow.read(f.path)})))}),
  'run-photoshop':async p=>{submitted=p;exported=await require('../native-runner.cjs').runNativePlan(p,{isArtcraft:()=>true,artcraft:p=>workflow.run(p,out+'/output'),photoshop:()=>assert.fail('Adobe forbidden'),illustrator:()=>assert.fail('Adobe forbidden')});return exported;}
 }))ipcMain.handle(name,safe(fn));
 require('../services/work-records.cjs').installWorkRecords({ipcMain,safe,dataDirectory:()=>out,version:'fixture',shell:{showItemInFolder(){}},hydrateProject:async p=>p,isBusy:()=>false});
 win=new BrowserWindow({show:false,width:1400,height:960,webPreferences:{preload:root+'/preload.cjs',contextIsolation:true}});win.webContents.on('console-message',(_e,l,m)=>{if(l>=3&&!m.includes('Content-Security-Policy'))errors.push(m)});
 await win.loadFile(root+'/renderer/index.html');const js=s=>win.webContents.executeJavaScript(s),wait=expression=>js(`new Promise((resolve,reject)=>{const start=Date.now(),t=setInterval(()=>{if(${expression}){clearInterval(t);resolve()}else if(Date.now()-start>60000){clearInterval(t);reject(Error(${JSON.stringify(expression)}))}},20)})`);
 await wait(`document.getElementById('openAgentSidebar')?.onclick`);await js(`window.sparkitStartup?.skip?.();window.fixtureToasts=[];new MutationObserver(rs=>{for(const r of rs)for(const n of r.addedNodes)if(n.textContent)window.fixtureToasts.push(n.textContent)}).observe(document.getElementById('toast'),{childList:true,subtree:true})`);
 const task={id:'artwork-ui',status:'running',revision:0,history:[],files:[],performance:{},eventVersion:1};let version=1,serial=0;
 const status=value=>win.webContents.send('agent-state',{...task,status:value,eventVersion:++version});status('running');
 async function command(tool,args={}){const id='command-'+(++serial);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ipcMain.off('agent-command-result',listener);reject(Error('Timeout '+tool))},60000),listener=(_e,r)=>{if(r.id!==id)return;clearTimeout(timer);ipcMain.off('agent-command-result',listener);r.ok?resolve(r.value):reject(Error(r.error))};ipcMain.on('agent-command-result',listener);win.webContents.send('agent-command',{id,taskId:task.id,tool,args,model:'fixture'});});}
 await command('import_source',{path:source});const catalogue=await command('artwork_objects',{fileIndex:0});assert.equal(catalogue.objects.filter(o=>o.kind==='outline-candidate').length,2);
 const object=catalogue.objects.find(o=>o.kind==='outline-candidate'&&o.box[0]<600),args={fileIndex:0,objectId:object.objectId,hidden:true,reason:'Synthetic local comparison confirms complete red group'};
 await assert.rejects(command('set_artwork_visibility',args),/inspect_artwork/);const inspected=await command('inspect_artwork',args);assert.equal(inspections,1);assert.equal(inspected.images.length,2);
 await command('set_artwork_visibility',args);assert.equal((await command('artwork_objects',{fileIndex:0})).objects.find(o=>o.objectId===object.objectId).hidden,true);
 status('completed');await js(`document.getElementById('agentDialog').close();document.getElementById('undoEdit').click()`);status('running');assert.equal((await command('artwork_objects',{fileIndex:0})).objects.find(o=>o.objectId===object.objectId).hidden,false);
 status('completed');await js(`document.getElementById('redoEdit').click()`);status('running');assert.equal((await command('artwork_objects',{fileIndex:0})).objects.find(o=>o.objectId===object.objectId).hidden,true);
 await command('set_artwork_visibility',{...args,hidden:false});await command('set_artwork_visibility',args);
 status('completed');await js(`document.getElementById('saveProject').click()`);await wait(`window.fixtureToasts.some(s=>s.includes('项目已保存'))`);assert.equal(saved.files[0].artworkHides.length,1);
 await js(`document.getElementById('openProject').click()`);await wait(`window.fixtureToasts.some(s=>s.includes('项目已恢复'))`);status('running');assert.equal((await command('artwork_objects',{fileIndex:0})).objects.find(o=>o.objectId===object.objectId).hidden,true);
 const preview=await command('preview',{fileIndex:0,boardKey:object.boardKey,boardId:object.boardId});assert.ok(preview.images.length);const current=preview.evidence.findIndex(e=>e.stage==='current');assert.ok(current>=0);const previewImage=nativeImage.createFromDataURL(preview.images[current]);assert.equal(colorCount(previewImage,'red'),0);await fs.writeFile(out+'/current-preview.png',previewImage.toPNG());
 status('completed');await js(`document.getElementById('run').click()`);await wait(`document.getElementById('confirmActionAccept')`);await js(`document.getElementById('confirmActionAccept').click()`);await wait(`window.fixtureToasts.some(s=>s.includes('已保存 1 份')||s.includes('失败 1 份'))`);
 assert.equal(exported.failed,0,JSON.stringify(exported));assert.equal(exported.saved,1);assert.equal(submitted.files[0].artworkHides[0].sourceIdentity,object.sourceIdentity);assert.equal(exported.results[0].delivery.boards.length,2);assert.equal(exported.results[0].delivery.verified,true);
 const jpgs=exported.results[0].delivery.boards.map(b=>nativeImage.createFromPath(b.path));assert.equal(colorCount(jpgs[0],'red'),0);assert.ok(colorCount(jpgs[1],'blue')>400);
 assert.equal(await hashFile(source),imported.fingerprint);assert.deepEqual(errors,[]);await fs.writeFile(out+'/page.png',(await win.webContents.capturePage()).toPNG());await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,realRendererPreloadIpc:true,realVectorCraft:true,adobeInvoked:false,inspectBeforeHideEnforced:true,undoRedo:true,projectRecovery:true,sourceUnchanged:true,errors,receipt:exported.results[0],visualAcceptance:'pending'},null,2));console.log('PASS VectorCraft artwork UI:',out);
}).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);if(win&&!win.isDestroyed()){await fs.writeFile(out+'/failure.png',(await win.webContents.capturePage()).toPNG());await fs.writeFile(out+'/failure-state.json',JSON.stringify(await win.webContents.executeJavaScript('({toast:document.getElementById("toast").textContent,toasts:window.fixtureToasts,dialogs:[...document.querySelectorAll("dialog[open]")].map(d=>d.textContent)})')));}console.error(e);process.exitCode=1;}).finally(()=>{win?.destroy();app.exit(process.exitCode||0)});
