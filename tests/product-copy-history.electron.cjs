// Real renderer/history/project parsing and the actual main hydration function.
// Synthetic source and deterministic inspect/preview; no Adobe, Craft or model.
const {app,BrowserWindow,ipcMain,nativeImage}=require('electron');
const fs=require('fs/promises'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const duplicate=process.env.SPARKIT_TEST_DUPLICATE_PRODUCTS==='1';
const root=path.resolve(__dirname,'..'),out=path.join(root,'work/product-copy-history-ui'+(duplicate?'-duplicate':''));let w,saved;
app.setPath('userData',out+'/profile');
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});await fs.rm(out+'/error.txt',{force:true});
 const f=require('./helpers/product-copy-fixture.cjs')[duplicate?'duplicateFixture':'fixture']('PSB',out+'/source.psb'),errors=[],checks=[];
 const preview='data:image/png;base64,'+nativeImage.createFromBitmap(Buffer.alloc(610*300*4,255),{width:610,height:300}).toPNG().toString('base64');
 const input={name:f.file.name,path:f.file.path,format:f.file.format,fingerprint:f.file.fingerprint,metadata:f.ordinary,preview};
 let scan=0,drift=false;const engine={inspect:async()=>({...structuredClone(f.metadata),productCopyScanId:'scan-'+(++scan)})};
 const mappings={read:async()=>{if(drift)throw Error('workbook changed');return f.mapping;}};
 const main=await fs.readFile(root+'/main.cjs','utf8'),hydrateSource=main.slice(main.indexOf('async function hydrateSavedProject('),main.indexOf("ipcMain.handle('load-project'"));
 const context={require:require('module').createRequire(root+'/main.cjs'),path,hash:require('../core.cjs').hash,importedMetadata:new Map(),imported:new Map(),nativeTextEngine:{},productCopyEngine:engine,productMappings:mappings,psBusy:false,batchBusy:false,readPsd:async()=>structuredClone(input),structuredClone};
 vm.createContext(context);vm.runInContext(hydrateSource+';this.hydrate=hydrateSavedProject',context);
 const safe=fn=>async(_e,v)=>{try{return {ok:true,value:await fn(v)}}catch(e){return {ok:false,error:e.message}}};
 for(const [name,fn]of Object.entries({
  'load-codex-settings':()=>({mode:'local'}),'service-ready':()=>true,'layout-memory-status':()=>({}),status:()=>({active:true,version:'fixture',authorization:{active:true},updates:{}}),
  'import-psd':()=>[input],'preview-background':()=>preview,
  'save-project':v=>{saved=structuredClone(v);return out+'/project.json'},'load-project':()=>context.hydrate(saved),
  'agent-artboards':async p=>{if(p.action==='metadata')return engine.inspect(p);require('../photoshop-artboard-plan.cjs').validateArtboardPlan(p.plan,{...f.file,...f.metadata});return {format:'PSB',boards:f.metadata.artboards,visuals:[{stage:'current',dataURL:preview}]};},
 }))ipcMain.handle(name,safe(fn));
 w=new BrowserWindow({show:false,width:1400,height:960,webPreferences:{preload:root+'/preload.cjs',contextIsolation:true,backgroundThrottling:false}});w.webContents.on('console-message',(_e,l,m)=>{if(l>=3)errors.push(m)});
 await w.loadFile(root+'/renderer/index.html');const js=s=>w.webContents.executeJavaScript(s);
 const wait=expression=>js(`new Promise((resolve,reject)=>{const start=Date.now(),t=setInterval(()=>{if(${expression}){clearInterval(t);resolve()}else if(Date.now()-start>15000){clearInterval(t);reject(Error(${JSON.stringify(expression)}))}},20)})`);
 await wait(`document.getElementById('openAgentSidebar')?.onclick && window.sparkitNavigate`);await js(`window.sparkitStartup?.skip?.();window.sparkitNavigate('editor')`);
 const task={id:'product-fixture',status:'running',revision:0,history:[],files:[],performance:{},eventVersion:1};w.webContents.send('agent-state',task);
 let serial=0;async function command(tool,args={}){const id='product-'+(++serial);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ipcMain.off('agent-command-result',listener);reject(Error('Timeout '+tool))},30000);const listener=(_e,r)=>{if(r.id!==id)return;clearTimeout(timer);ipcMain.off('agent-command-result',listener);r.ok?resolve(r.value):reject(Error(r.error))};ipcMain.on('agent-command-result',listener);w.webContents.send('agent-command',{id,taskId:task.id,tool,args,model:'fixture'});});}
 await command('import_source',{path:input.path});await command('import_product_mapping',{mapping:f.mapping});
 await command('configure_product_copy',{fileIndex:0,mapping:f.mapping,...f.args});
 assert.equal(await js(`document.getElementById('undoEdit').disabled`),false);
 const before=(await command('workspace',{includePlan:true})).files[0];assert.equal(before.layers[0].id,'sku:stable');checks.push('configured scan catalog undo enabled');
 await js(`document.getElementById('undoEdit').click()`);const undone=(await command('workspace',{includePlan:true})).files[0];assert.equal(undone.layers[0].id,4);assert.equal(undone.artboardPlan,null);assert.equal(await js(`document.getElementById('redoEdit').disabled`),false);checks.push('undo restores runtime IDs and removes plan');
 await js(`document.getElementById('redoEdit').click()`);const redone=(await command('workspace',{includePlan:true})).files[0];assert.equal(redone.layers[0].id,'sku:stable');assert.equal(redone.artboardPlan.productCopyScanId,'scan-1');await command('preview',{fileIndex:0});checks.push('redo restores scan ID plan and preview');
 await js(`document.getElementById('saveProject').click()`);await wait(`document.getElementById('toast').textContent.includes('项目已保存')`);assert.equal(saved.files[0].productCopyScanId,'scan-1');
 await js(`document.getElementById('openProject').click()`);await wait(`document.getElementById('toast').textContent.includes('项目已恢复')`);const restored=(await command('workspace',{includePlan:true})).files[0];assert.equal(restored.layers[0].id,'sku:stable');assert.equal(restored.boards[0].id,2);assert.equal(restored.artboardPlan.productCopyScanId,'scan-2');await command('preview',{fileIndex:0});checks.push('normal open rebuilds product identity and preview');
 drift=true;await js(`document.getElementById('openProject').click()`);await wait(`document.getElementById('toast').textContent.includes('workbook changed')`);assert.equal((await command('workspace',{includePlan:true})).files[0].artboardPlan.productCopyScanId,'scan-2');checks.push('table drift refuses recovery without replacing current workspace');
 await fs.writeFile(out+'/project.json',JSON.stringify(saved,null,2));await fs.writeFile(out+'/page.png',(await w.webContents.capturePage()).toPNG());assert.deepEqual(errors.filter(e=>!e.includes('Content-Security-Policy')),[]);await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,checks,scanCalls:scan,errors,syntheticNativeBackend:true,adobeInvoked:false,craftInvoked:false,externalModelInvoked:false},null,2));
}).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);process.exitCode=1;}).finally(()=>{w?.destroy();app.exit(process.exitCode||0)});
