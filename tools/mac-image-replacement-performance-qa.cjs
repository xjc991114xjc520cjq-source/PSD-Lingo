// Production main, renderer, preload, attachment checks and Adobe. Only test
// authorization/config and the deterministic provider are substituted in memory.
const {app,BrowserWindow,dialog}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]);
app.setPath('userData',path.join(out,'profile'));let integration,round=0;
const configPath=require.resolve('../services/product-config.cjs'),config=require(configPath);require.cache[configPath].exports={...config,authorizationEnabled:false,learningCloudEnabled:false,updateManifestUrl:'',macUpdateManifestUrl:''};
const modulePath=require.resolve('../services/agent-integration.cjs'),original=require(modulePath),fixtureSettings={get:async()=>({mode:'local',localModel:'deterministic-native-qa',executable:'/fixture/not-executed'})};
const decision=(tool,args)=>({kind:'tool',message:'Mac native fixture '+tool,tool,arguments:JSON.stringify(args),questions:[]});
require.cache[modulePath].exports={...original,installAgent:options=>(integration=original.installAgent({...options,settings:()=>fixtureSettings,listModels:async()=>({mode:'local',models:['deterministic-native-qa']}),think:async task=>{
 const ai=task.files.find(f=>/\.ai$/i.test(f.path)),png=task.files.find(f=>/\.png$/i.test(f.path));assert(ai&&png);
 const step=round++;
 if(step===0)return decision('import_source',{fileId:ai.id,imageFileId:png.id});
 if(step===1){const prepared=task.history.findLast(h=>h.type==='tool_result'&&h.tool==='import_source').result;assert.equal(prepared.replacementImage.fileId,png.id);assert(prepared.imageInspection.objects.some(o=>o.objectId==='image:256'));return decision('configure_image_replacement',{fileIndex:prepared.imageInspection.fileIndex,boardId:1,objectId:'image:256',imageFileId:png.id,preview:true});}
 return {kind:'question',message:'测试已生成真实副本预览，等待人工查看；本测试不冒充模型视觉审验',tool:'',arguments:'{}',questions:[{id:'fixture-review',title:'检查测试副本',options:['保留副本']}]};
 }}))};
dialog.showOpenDialog=async(_,options)=>({canceled:false,filePaths:options.properties.includes('openDirectory')?[path.join(out,'output')]:['/Users/jingchun/Downloads/PDF/资源 1.ai','/Users/jingchun/Downloads/20261201-095928.png']});
require('../main.cjs');
(async()=>{let win;try{
 await fs.mkdir(path.join(out,'output'),{recursive:true});
 const delay=ms=>new Promise(r=>setTimeout(r,ms)),end=Date.now()+60000;
 while(Date.now()<end){win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/renderer/index.html')&&!w.webContents.isLoading());if(win)break;await delay(100);}assert(win,'production main window');
 const js=s=>win.webContents.executeJavaScript(s),wait=async(fn,limit=60000)=>{const end=Date.now()+limit;while(Date.now()<end){if(await fn())return;await delay(100);}throw Error('UI/task timeout');};
 await wait(()=>js("!!document.getElementById('openAgentSidebar')?.onclick"));
 await js("window.sparkitStartup?.skip?.();document.getElementById('openAgentSidebar').click()");
 await wait(()=>js("!!document.querySelector('#agentModelList option')"));
 await js("document.getElementById('agentChooseOutput').click()");
 await wait(()=>js("!!document.getElementById('agentProjectFolder').value"));
 await js("document.getElementById('agentAddFiles').click()");await wait(()=>js("document.querySelectorAll('#agentFiles .agent-file').length===2"));
 await js("document.getElementById('agentRequest').value='测试副本：保留原画板，在右边副本替换键盘图片并预览。';document.getElementById('agentStart').click()");
 let task;await wait(async()=>{const r=await js('window.desktop.agentState()');task=r.value;if(task)await fs.writeFile(path.join(out,'task.json'),JSON.stringify(task,null,2));if(task?.status==='failed')throw Error(task.error||task.phase);return !!task?.history?.some(h=>h.type==='tool_result'&&h.tool==='configure_image_replacement'&&h.result?.preview);},12*60*1000);
 const results=task.history.filter(h=>h.type==='tool_result');for(const name of ['import_source','configure_image_replacement'])assert(results.some(h=>h.tool===name&&!h.result?.error),name);
 const preview=results.find(h=>h.tool==='configure_image_replacement').result.preview;assert.equal(preview.boards.length,2);assert.equal(preview.boards[0].name,'画板 1');assert.deepEqual(preview.shownBoards,['画板 1-替图']);
 await fs.writeFile(path.join(out,'assistant.png'),(await win.webContents.capturePage()).toPNG());
 await fs.writeFile(path.join(out,'verified.json'),JSON.stringify({passed:true,productionMainRendererPreloadIpc:true,realMacIllustrator:true,tools:results.map(h=>h.tool),toolDurations:results.map(h=>({tool:h.tool,durationMs:h.durationMs})),sourceAndPngRegisteredThroughIpc:true,provider:'deterministic fixture, no external model or model visual approval',productionProfileTouched:false,previewBoards:preview.boards},null,2));console.log('PASS production assistant combined image preparation and real native preview');
 await integration.close();win.close();
 }catch(e){console.error(e);if(win)await fs.writeFile(path.join(out,'failed.png'),(await win.webContents.capturePage()).toPNG());await fs.writeFile(path.join(out,'error.txt'),e.stack);await integration?.close();app.exit(1);}})();
