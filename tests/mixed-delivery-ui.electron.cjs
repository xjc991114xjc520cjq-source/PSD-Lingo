// Real bundled renderer, preload and IPC; synthetic source, no native app or model.
const {app,BrowserWindow,ipcMain,nativeImage}=require('electron');
const fs=require('fs/promises'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'work/mixed-delivery-ui');let w,saved,submitted;
app.setPath('userData',out+'/profile');
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});await fs.rm(out+'/error.txt',{force:true});
 const errors=[],preview='data:image/png;base64,'+nativeImage.createFromBitmap(Buffer.alloc(600*400*4,255),{width:600,height:400}).toPNG().toString('base64');
 const layer={id:1,name:'Mixed title',original:'1亿次',font:'ArialMT',size:40,minSize:20,box:[20,30,200,80],alignment:'left',color:'#000000',tracking:0,leading:48,supported:false,issues:[require('../mixed-text.cjs').mixedIssue],visible:true,boardNames:['Page'],boardBox:[0,0,600,400],mixedStyleRuns:[{start:0,end:1,text:'1',font:'ArialMT',size:40},{start:1,end:3,text:'亿次',font:'ArialMT',size:20}]};
 const input={name:'mixed.ai',path:out+'/mixed.ai',format:'AI',fingerprint:'synthetic-mixed',metadata:{width:600,height:400,bitsPerChannel:8,colorMode:3,layers:[layer],containers:[],boards:[{name:'Page',box:[0,0,600,400]}]},preview};
 const records=[{id:'r',target:'100 Million',digest:require('../core.cjs').hash('100 Million')}];
 const safe=fn=>async(_e,v)=>{try{return {ok:true,value:await fn(v)}}catch(e){return {ok:false,error:e.message}}};
 for(const [name,fn]of Object.entries({
  'load-codex-settings':()=>({mode:'local'}),'service-ready':()=>true,'layout-memory-status':()=>({}),
  status:()=>({active:true,version:'fixture',authorization:{active:true},updates:{}}),
  'import-psd':()=>[input],'import-document':()=>({records,name:'approved.txt',fingerprint:'approved'}),
  'save-project':v=>{saved=structuredClone(v);return out+'/project.json'},
  'load-project':()=>({...saved,files:saved.files.map(f=>({...f,metadata:input.metadata,preview}))}),
  'preview-background':()=>preview,'run-photoshop':v=>{submitted=v;return {saved:1,failed:0,results:[]}},
 }))ipcMain.handle(name,safe(fn));
 w=new BrowserWindow({show:false,width:1400,height:960,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,backgroundThrottling:false}});
 w.webContents.on('console-message',(_e,l,m)=>{if(l>=3)errors.push(m)});
 await w.loadFile(path.join(root,'renderer/index.html'));const js=s=>w.webContents.executeJavaScript(s);
 const wait=expression=>js(`new Promise((resolve,reject)=>{let start=Date.now(),t=setInterval(()=>{if(${expression}){clearInterval(t);resolve()}else if(Date.now()-start>15000){clearInterval(t);reject(Error(${JSON.stringify(expression)}))}},20)})`);
 await wait(`document.getElementById('openAgentSidebar')?.onclick && window.sparkitNavigate`);await js(`window.sparkitStartup?.skip?.();window.sparkitNavigate('editor')`);
 await js(`Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))`);
 const task={id:'mixed-fixture',status:'running',revision:0,history:[],files:[],performance:{},eventVersion:1};w.webContents.send('agent-state',task);
 let serial=0;async function command(tool,args={}){const id='mixed-'+(++serial);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ipcMain.off('agent-command-result',listener);reject(Error('Timeout '+tool))},30000);const listener=(_e,r)=>{if(r.id!==id)return;clearTimeout(timer);ipcMain.off('agent-command-result',listener);r.ok?resolve(r.value):reject(Error(r.error))};ipcMain.on('agent-command-result',listener);w.webContents.send('agent-command',{id,taskId:task.id,tool,args,model:'fixture'});});}
 const states=[];async function buttons(label,disabled){const value=await js(`({run:document.getElementById('run').disabled,export:document.getElementById('export').disabled})`);assert.deepEqual(value,{run:disabled,export:disabled},label);states.push({label,...value});}
 await command('import_source',{path:input.path});await command('import_document',{path:out+'/approved.txt'});await buttons('no edits',true);
 await command('edit_mixed_text',{layerKey:'0:0',recordId:'r',spans:[{text:'100',sourceStart:0},{text:' Million',sourceStart:1}],scale:1.25,anchor:'right',reason:'Approved mixed-only fixture'});
 await buttons('mixed only',false);await js(`document.getElementById('undoEdit').click()`);await buttons('undo',true);
 await js(`document.getElementById('redoEdit').click()`);await buttons('redo',false);
 await js(`document.getElementById('saveProject').click()`);await wait(`document.getElementById('toast').textContent.includes('项目已保存')`);assert.equal(saved.files[0].mixedTextEdits.length,1);
 await js(`document.getElementById('openProject').click()`);await wait(`document.getElementById('toast').textContent.includes('项目已恢复')`);await buttons('project restored',false);
 await js(`document.getElementById('run').click()`);await wait(`document.getElementById('appConfirmDialog')?.open`);await js(`document.getElementById('confirmActionAccept').click()`);
 await wait(`document.getElementById('toast').textContent.includes('已保存 1 份')`);
 assert.equal(submitted.files.length,1);assert.equal(submitted.files[0].jobs.length,0);assert.deepEqual(submitted.files[0].mixedTextEdits,saved.files[0].mixedTextEdits);
 await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
 assert.equal(await js(`document.getElementById('run').checkVisibility()`),true);
 await fs.writeFile(out+'/page.png',(await w.webContents.capturePage()).toPNG());await fs.writeFile(out+'/project.json',JSON.stringify(saved,null,2));
 assert.deepEqual(errors.filter(e=>!e.includes('Content-Security-Policy')),[]);
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,states,confirmationOpened:true,mixedOnlyPlanSubmitted:true,adobeInvoked:false,externalModelInvoked:false,syntheticNativeResult:true},null,2));
}).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);process.exitCode=1;}).finally(()=>{w?.destroy();app.exit(process.exitCode||0)});
