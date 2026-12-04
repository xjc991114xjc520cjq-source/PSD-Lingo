// Real Electron renderer/preload/IPC with a virtual inactivity clock. No Adobe,
// external model, production profile or customer artwork is opened.
const {app,BrowserWindow,ipcMain}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'work/mac-rpc-ipc');let integration,win,time=0,serial=0;const timers=new Map(),saved=[];
app.setPath('userData',out+'/profile');
const clock={now:()=>time,setTimer:(fn,delay)=>{const id=++serial;timers.set(id,{fn,at:time+delay});return id;},clearTimer:id=>timers.delete(id)};
async function advance(minutes){time+=minutes*60000;for(const [id,t]of [...timers])if(t.at<=time){timers.delete(id);t.fn();}await new Promise(r=>setImmediate(r));}
const complete={kind:'complete',message:'Fixture receipt retained',tool:'',arguments:'{}',questions:[]};
app.whenReady().then(async()=>{let exit=0;try{
 await fs.mkdir(out,{recursive:true});const data=await fs.mkdtemp(path.join(out,'run-'));
 const safe=fn=>async(_,v)=>{try{return {ok:true,value:await fn(v)}}catch(e){return {ok:false,error:e.message}}};
 integration=require('../services/agent-integration.cjs').installAgent({ipcMain,safe,window:()=>win,dataDirectory:()=>data,dialog:{showOpenDialog:async()=>({canceled:false,filePaths:[data]})},settings:()=>({get:async()=>({mode:'local',executable:'/fixture/codex',localModel:'fixture'})}),guard:async()=>{},localEnv:async()=>process.env,isBusy:()=>false,rpcOptions:clock,workRecords:{get:()=>({read:async id=>({id,kind:'assistant'})}),agent:async(id,task)=>{saved.push({id,taskId:task.id,history:structuredClone(task.history)});}},runPhotoshop:()=>assert.fail('No Adobe'),runArtboards:()=>assert.fail('No Adobe'),think:async(task,deps)=>{await deps.runTool('preview',{},'Deterministic native operation');return complete;}});
 const html=path.join(data,'fixture.html');await fs.writeFile(html,'<!doctype html><title>RPC fixture</title>');
 win=new BrowserWindow({show:false,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true}});await win.loadFile(html);
 const js=code=>win.webContents.executeJavaScript(code),invoke=async(method,arg)=>{const r=await js(`window.desktop[${JSON.stringify(method)}](${JSON.stringify(arg)})`);assert.equal(r.ok,true,r.error);return r.value;};
 await js('window.commands=[];window.desktop.onAgentCommand(c=>window.commands.push(c));void 0');
 const wait=async predicate=>{const limit=Date.now()+5000;while(!await predicate()){if(Date.now()>limit)throw Error('IPC fixture timed out');await new Promise(r=>setTimeout(r,10));}};
 const state=()=>invoke('agentState'),command=async index=>{await wait(()=>js(`window.commands.length>${index}`));return js(`window.commands[${index}]`);};
 const progress=(c,current)=>invoke('agentToolProgress',{taskId:c.taskId,commandId:c.id,label:'实际进度',current,total:12});
 const settle=(c,value)=>js(`window.desktop.agentCommandResult(${JSON.stringify({id:c.id,ok:true,value})})`);
 await invoke('agentOutput');
 await invoke('agentStart',{request:'Active progress',fileIds:[],workRecordId:'active-record'});const active=await command(0);
 for(let i=1;i<=9;i++){await advance(10);assert.equal(await progress(active,i),true);}
 assert.equal((await state()).status,'running');await settle(active,{checked:true});await wait(async()=>(await state()).status==='completed');
 await invoke('agentStart',{request:'Genuine stall',fileIds:[],workRecordId:'old-record'});const old=await command(1);
 assert.equal(await progress(old,1),true);await advance(20);assert.equal(await progress(old,1),true);await advance(10);await wait(async()=>(await state()).status==='failed');assert.match((await state()).error,/长时间未返回/);
 await invoke('agentStart',{request:'Isolated new task',fileIds:[],workRecordId:'new-record'});const fresh=await command(2);
 assert.equal(await progress(old,2),false);assert.equal(await progress({...fresh,taskId:old.taskId},3),false);
 const late={saved:1,failed:0,qualityPassed:true,output:'Fixture-copy.jpg'};await settle(old,late);await settle(old,late);
 await wait(()=>Promise.resolve(saved.some(r=>r.id==='old-record'&&r.history.some(h=>h.type==='native_result_saved'))));
 assert.equal((await state()).id,fresh.taskId);assert.equal((await state()).status,'running');assert.ok(!saved.some(r=>r.id==='new-record'&&r.history.some(h=>h.type==='native_result_saved')));
 const receipts=await fs.readdir(path.join(data,'agent-rpc-results'));assert.equal(receipts.filter(n=>n.endsWith('.json')).length,1);
 await advance(30);await wait(async()=>(await state()).status==='failed');await settle(fresh,{checked:true});
 await wait(()=>Promise.resolve(saved.some(r=>r.id==='new-record'&&r.history.some(h=>h.type==='native_result_saved'))));
 assert.equal(await js('window.commands.length'),3);
 await fs.writeFile(path.join(out,'verified.json'),JSON.stringify({passed:true,platform:process.platform,realElectronPreloadIPC:true,virtualActiveMinutes:90,stallMinutes:30,identicalHeartbeatDoesNotRenew:true,lateResultOriginalRecord:true,noReplay:true,macNativeVerified:process.platform==='darwin',data},null,2));console.log('PASS actual Electron RPC progress, stall, late persistence, task isolation');
 }catch(e){exit=1;console.error(e);}finally{await integration?.close();win?.destroy();app.exit(exit);}});
