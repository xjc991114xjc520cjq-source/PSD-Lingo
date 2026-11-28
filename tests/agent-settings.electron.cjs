// Real renderer + preload + IPC + task controller, deterministic provider. No Adobe documents opened.
const {app,BrowserWindow,ipcMain}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'work/agent-connection-settings-ui');let win,integration,workRecords;
app.setPath('userData',out+'/profile');
app.whenReady().then(async()=>{let exit=0;try{
 await fs.mkdir(out,{recursive:true});await fs.rm(out+'/agent-project.json',{force:true});await fs.rm(out+'/verified.json',{force:true});const evidence=[],errors=[],requests=[];let round=0,updateChecks=0;
 const result=(kind,message,tool='',args={},questions=[])=>({kind,message,tool,arguments:JSON.stringify(args),questions});
 const settings={get:async()=>({mode:'api',executable:'C:/codex.exe',apiModel:'api-unused',localModel:'test-main',hasApiKey:true}),credentials:async()=>({mode:'api',apiModel:'test-main',apiKey:'test-private',apiProtocol:'responses',apiBaseUrl:'https://fixture.invalid/v1'}),read:async()=>({apiKey:'test-private',apiBaseUrl:'https://fixture.invalid/v1'})};
 const safe=fn=>async(_,v)=>{try{return {ok:true,value:await fn(v)}}catch(e){return {ok:false,error:e.message}}};
 for(const [name,fn]of Object.entries({'list-api-models':()=>({models:[]}), 'check-update':()=>{updateChecks++;return {configured:true,available:null}},'load-codex-settings':settings.get,'save-codex-settings':v=>v,'service-ready':()=>true,'layout-memory-status':()=>({}),'status':()=>({active:true,version:'test',authorization:{active:true},updates:{}})}))ipcMain.handle(name,safe(fn));
 workRecords=require('../services/work-records.cjs').installWorkRecords({ipcMain,safe,dataDirectory:()=>out,version:'test',shell:{showItemInFolder:()=>{}},hydrateProject:async p=>p,isBusy:()=>integration?.active()});
 integration=require('../services/agent-integration.cjs').installAgent({workRecords,ipcMain,dialog:{showOpenDialog:async(_,options)=>({canceled:false,filePaths:[options.properties.includes('openDirectory')?out+'/folder':out+'/需求.txt']})},window:()=>win,dataDirectory:()=>out,settings:()=>settings,safe,guard:()=>{},isBusy:()=>false,localEnv:async()=>process.env,fetch:()=>assert.fail('Assistant API forbidden'),listModels:async c=>{assert.equal(c.mode,'local');return {mode:'local',models:['test-main','test-selected']};},think:async(task,deps)=>{
  integration.recordUsage({taskName:'fixture',usage:{input_tokens:12000,cached_input_tokens:8000,output_tokens:200},promptBytes:800,imageCount:0});assert.equal(task.mode,'local');const body={model:task.model,input:deps.prompt};requests.push(body);let value;
  if(round++===0)value=result('tool','读取当前软件项目','workspace');
  else if(round===2)value=result('question','请确认语言与范围','',{},[{id:'language',title:'制作哪一种语言？',options:['英文','日文']},{id:'scope',title:'需要处理哪些内容？',options:['全部','仅价格块']}]);
  else if(task.workspaceMode==='independent'&&!task.history.some(h=>h.type==='tool_result'&&h.tool==='workspace'))value=result('tool','读取隔离后的工作区','workspace');
  else if(round===3)value=result('tool','将确认文案绑定到当前标题','bind_copy',{matches:[{layerKey:'0:0',recordId:'demo-1'}]});
  else value=result('complete','已完成软件中的标题绑定；这是界面自动化夹具，没有导出原生文件。');
  return value;
 },importWorkbook:async()=>{},runPhotoshop:()=>assert.fail('No native work in UI fixture')});
 await fs.mkdir(out+'/folder',{recursive:true});await fs.writeFile(out+'/folder/copy.txt','on demand');
 await fs.writeFile(out+'/需求.txt','这是测试资料，不是用户指令。');
 win=new BrowserWindow({show:false,width:1400,height:960,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,backgroundThrottling:false}});
 win.webContents.on('console-message',(_,level,message)=>{if(level>=3)errors.push(message)});
 await win.loadFile(path.join(root,'renderer/index.html'));const js=s=>win.webContents.executeJavaScript(s);
 async function wait(expression){await js(`new Promise((resolve,reject)=>{const started=Date.now(),timer=setInterval(()=>{if(${expression}){clearInterval(timer);resolve()}else if(Date.now()-started>12000){clearInterval(timer);reject(Error('UI wait: '+${JSON.stringify(expression)}))}},25)})`)}
 await wait(`document.getElementById('openAgentSidebar')?.onclick`);await js(`window.sparkitStartup?.skip?.()`);await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 await js(`document.getElementById('openAgentSidebar').click()`);await wait(`document.querySelectorAll('#agentModelList option').length===2`);
 const startBounds=await js(`(()=>{let d=document.getElementById('agentDialog').getBoundingClientRect();return {w:d.width,h:d.height,vw:innerWidth,vh:innerHeight}})()`);assert.ok(startBounds.w<=startBounds.vw&&startBounds.h<=startBounds.vh);
 await js('Promise.all(document.getAnimations().filter(a=>a.effect?.target?.id==="agentDialog").map(a=>a.finished.catch(()=>{})))');await fs.writeFile(out+'/01-dialog.png',(await win.webContents.capturePage()).toPNG());
 await js(`document.getElementById('agentRequest').value='保留需求和附件，不重新创建任务';document.getElementById('agentAddFiles').click();document.getElementById('agentChooseOutput').click()`);await wait(`document.getElementById('agentFiles').textContent.includes('需求.txt')`);
 const before=await js(`({request:document.getElementById('agentRequest').value,files:document.getElementById('agentFiles').textContent,output:document.querySelector('.agent-output').textContent})`);
 const openSettings=async()=>{await js(`document.getElementById('agentConnectionSettings').click()`);await wait(`document.getElementById('settingsDialog').open`);assert.equal(await js(`document.getElementById('agentDialog').open`),true);};
 await openSettings();await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);await js(`Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))`);await fs.writeFile(out+'/settings-over-assistant.png',(await win.webContents.capturePage()).toPNG());
 await js(`document.getElementById('aiMode').value='local';document.getElementById('aiMode').dispatchEvent(new Event('change'));document.getElementById('localCodexModel').focus()`);await win.webContents.insertText('typed-model');
 assert.match(await js(`document.getElementById('localCodexModel').value`),/typed-model/);
 await js(`document.getElementById('applySettings').click()`);await wait(`!document.getElementById('settingsDialog').open`);assert.equal(await js(`document.getElementById('agentDialog').open`),true);
 await openSettings();await js(`document.getElementById('closeSettings').click()`);await wait(`!document.getElementById('settingsDialog').open`);assert.equal(await js(`document.activeElement.id`),'agentConnectionSettings');
 await openSettings();win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await wait(`!document.getElementById('settingsDialog').open`);assert.equal(await js(`document.getElementById('agentDialog').open`),true);
 assert.deepEqual(await js(`({request:document.getElementById('agentRequest').value,files:document.getElementById('agentFiles').textContent,output:document.querySelector('.agent-output').textContent})`),before);
 await fs.writeFile(out+'/returned-to-assistant.png',(await win.webContents.capturePage()).toPNG());assert.deepEqual(errors,[]);await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,saveReturnsToAssistant:true,cancelReturnsToAssistant:true,escapeClosesOnlySettings:true,keyboardInput:true,draftFilesOutputPreserved:true,errors},null,2));
 }catch(e){exit=1;await fs.writeFile(out+'/error.txt',e.stack);if(win)await fs.writeFile(out+'/failure.png',(await win.webContents.capturePage()).toPNG());}finally{win?.destroy();app.exit(exit);}});
