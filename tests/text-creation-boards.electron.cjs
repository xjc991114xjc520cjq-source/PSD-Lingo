// Real renderer/preload round-trip over independently created AI fixture; no model mocks claim visual acceptance.
const {app,BrowserWindow,ipcMain,nativeImage}=require('electron'),fs=require('fs/promises'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'work/text-creation-boards-ui');let w,saved;
app.setPath('userData',out+'/profile');
app.whenReady().then(async()=>{await fs.mkdir(out,{recursive:true});await fs.rm(out+'/error.txt',{force:true});const errors=[],boards=[{id:1,name:'Same',box:[0,0,160,100]},{id:2,name:'Same',box:[210,30,120,80]}],preview='data:image/png;base64,'+nativeImage.createFromBitmap(Buffer.alloc(330*110*4,255),{width:330,height:110}).toPNG().toString('base64');
const inputs=['AI','PSD','PSB'].map(format=>({name:'source.'+format.toLowerCase(),path:out+'/source.'+format.toLowerCase(),format,fingerprint:'synthetic-'+format,metadata:{width:330,height:110,bitsPerChannel:8,colorMode:3,layers:[],...(format==='AI'?{artboards:2,boards}:{artboards:boards})},preview}));
const records=[{id:'r',target:'Approved replacement',digest:require('../core.cjs').hash('Approved replacement')}];
const safe=fn=>async(_e,v)=>{try{return {ok:true,value:await fn(v)}}catch(e){return {ok:false,error:e.message}}};
for(const [name,fn]of Object.entries({'load-codex-settings':()=>({mode:'local'}),'service-ready':()=>true,'layout-memory-status':()=>({}),'status':()=>({active:true,version:'fixture',authorization:{active:true},updates:{}}),'import-psd':options=>inputs.filter(i=>options.paths.includes(i.path)),'import-document':()=>({records,name:'approved.txt',fingerprint:'approved'}),'save-project':v=>{saved=structuredClone(v);return out+'/project.json'},'load-project':()=>({...saved,files:saved.files.map(f=>({...f,metadata:inputs.find(i=>i.path===f.path).metadata,preview}))}),'preview-background':()=>preview}))ipcMain.handle(name,safe(fn));
const fixtureRecords=require('../services/work-records.cjs').installWorkRecords({ipcMain,safe,dataDirectory:()=>out,version:'fixture',shell:{showItemInFolder:()=>{}},hydrateProject:async p=>p,isBusy:()=>false});
w=new BrowserWindow({show:false,width:1400,height:960,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true}});w.webContents.on('console-message',(_e,l,m)=>{if(l>=3)errors.push(m)});await w.loadFile(path.join(root,'renderer/index.html'));const js=s=>w.webContents.executeJavaScript(s);
const wait=expression=>js(`new Promise((resolve,reject)=>{let start=Date.now(),t=setInterval(()=>{if(${expression}){clearInterval(t);resolve()}else if(Date.now()-start>30000){clearInterval(t);reject(Error(${JSON.stringify(expression)}))}},20)})`);await wait(`document.getElementById('openAgentSidebar')?.onclick`);await js(`window.sparkitStartup?.skip?.()`);
const task={id:'text-fixture',status:'running',revision:0,history:[],files:[],performance:{},eventVersion:1};w.webContents.send('agent-state',task);
let serial=0;async function command(tool,args={}){const id='command-'+(++serial);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ipcMain.off('agent-command-result',listener);reject(Error('Timeout '+tool))},60000);const listener=(_e,r)=>{if(r.id!==id)return;clearTimeout(timer);ipcMain.off('agent-command-result',listener);r.ok?resolve(r.value):reject(Error(r.error))};ipcMain.on('agent-command-result',listener);w.webContents.send('agent-command',{id,taskId:task.id,tool,args,model:'fixture'});});}
const evidence=[];
for(let fi=0;fi<inputs.length;fi++){
 await command('import_source',{path:inputs[fi].path});if(!fi)await command('import_document',{path:out+'/approved.txt'});
 assert.equal((await command('workspace')).files[fi].layers.length,0);
 const args={fileIndex:fi,boardKey:'id:2',boardId:2,recordIds:['r'],box:[220,50,80,30],style:{font:'ArialMT',size:12,color:'#114477',alignment:'left'},reason:'Independent empty second-board fixture'};
 await assert.rejects(command('create_text',{...args,boardKey:'id:1'}));
 const result=await command('create_text',args);assert.equal(result.boardKey,'id:2');assert.equal(result.boardId,2);assert.deepEqual(result.boardBox,boards[1].box);
 const workspace=await command('workspace');assert.equal(workspace.files[fi].layers.length,1);assert.equal(workspace.files[fi].layers[0].boardId,2);assert.equal(workspace.files[fi].layers[0].target,records[0].target);evidence.push({format:inputs[fi].format,result});
}
w.webContents.send('agent-state',{...task,status:'completed',eventVersion:2});await js(`document.getElementById('agentDialog').close();document.getElementById('saveProject').click()`);await wait(`document.querySelector('#toast').textContent.includes('项目已保存')`);
assert.equal(saved.files.length,3);assert.ok(saved.files.every(f=>f.layers[0].nativeCreation.boardKey==='id:2'));
await js(`document.getElementById('openProject').click()`);await wait(`document.querySelector('#toast').textContent.includes('项目已恢复')`);
w.webContents.send('agent-state',{...task,eventVersion:3});const reopened=await command('workspace');for(const f of reopened.files){assert.equal(f.layers[0].boardKey,'id:2');assert.equal(f.layers[0].target,records[0].target);assert.equal(f.layers[0].boardNames[0],'Same');}
await fs.writeFile(out+'/page.png',(await w.webContents.capturePage()).toPNG());assert.deepEqual(errors.filter(e=>!e.includes('Content-Security-Policy')),[]);await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,syntheticMetadata:true,adobeInvoked:false,evidence,projectSaveReopen:true,reopened,errors},null,2));
}).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);process.exitCode=1;}).finally(()=>{w?.destroy();app.exit(process.exitCode||0)});
