const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module'),esbuild=require('esbuild');
const {hash}=require('../core.cjs'),{makeArtboardPlan}=require('../photoshop-artboard-plan.cjs');
const {pendingFontSources,recoverFontSources}=require('../services/font-source-recovery.cjs');
const source=fs.readFileSync(path.join(__dirname,'../main.cjs'),'utf8'),hydrateCode=source.slice(source.indexOf('async function hydrateSavedProject('),source.indexOf("ipcMain.handle('load-project'"));
const bundle=esbuild.buildSync({entryPoints:[path.join(__dirname,'../renderer/agent-workspace.js')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
const m={exports:{}};vm.runInNewContext(bundle,{module:m,exports:m.exports,require,structuredClone,TextEncoder,crypto:require('node:crypto').webcrypto});
function fixture(format='PSD'){
 const file={path:'source.'+format.toLowerCase(),name:'source',fingerprint:'verified-source',format,nativeTextScanId:'old-scan',width:400,height:300,artboards:[{id:1,name:'Board',box:[0,0,400,300],nativePath:[0]}],layers:[{id:'native:deep',boardId:1,name:'Deep',original:'Old',font:'Old',size:20,nativePath:[0,0],box:[10,10,80,20],issues:[]},{id:'native:root',boardId:1,name:'Root',original:'中文\n価格 你好',font:'Old',size:20,nativePath:[0,1],box:[10,60,160,60],issues:[]}]};
 const records=[{id:'approved',target:'New',digest:hash('New')}];file.artboardPlan=makeArtboardPlan(file,{nativeTextScanId:file.nativeTextScanId,operation:'edit',columns:1,rows:1,gap:0,boards:[{name:'Board',templateId:1,changes:[{layerId:'native:deep',recordIds:['approved'],reason:'Approved'}]}]},records);return {files:[file],records};
}
function workspace(state){return m.exports.createAgentWorkspace({state,call:async(method)=>{if(method==='installedFonts')return [{name:'Face-Regular',family:'Face',style:'Regular'}];throw Error(method);},history:{transaction:fn=>fn()},render(){},selectFile(){}});}
function hydration(data,{mutateMetadata=()=>{},fingerprint='verified-source'}={}){
 const f=data.files[0],metadata={...structuredClone(f),nativeTextScanId:'fresh-scan'};delete metadata.artboardPlan;mutateMetadata(metadata);
 const context={require:createRequire(path.join(__dirname,'../main.cjs')),path,hash,importedMetadata:new Map(),imported:new Map(),nativeTextEngine:{inspect:async()=>structuredClone(metadata)},productCopyEngine:{},backendSelection:'adobe',psBusy:false,batchBusy:false,readPsd:async()=>({path:f.path,format:f.format,fingerprint,metadata}),structuredClone};vm.createContext(context);vm.runInContext(hydrateCode+';this.hydrate=hydrateSavedProject',context);return context.hydrate(JSON.parse(JSON.stringify({version:1,...data})));
}
test('native typography generated records hash their real UTF-8 text and actual main hydrate accepts saved PSD/PSB',async()=>{
 for(const format of ['PSD','PSB']){const state=fixture(format),before=state.files[0].artboardPlan.boards[0].changes[0];await workspace(state)('configure_typography',{fileIndex:0,font:'Face-Regular'});
  const r=state.records.find(r=>r.id.startsWith('font:'));assert.equal(r.digest,hash(r.target));assert.equal(r.target,'中文\n価格 你好');const changes=state.files[0].artboardPlan.boards[0].changes;assert.equal(changes[0].target,before.target);assert.equal(changes[0].sourceRecords[0].digest,hash('New'));assert.equal(changes[1].sourceRecords[0].digest,r.digest);
  const saved=JSON.stringify(state),loaded=await hydration(JSON.parse(saved));assert.equal(loaded.records.find(x=>x.id===r.id).digest,r.digest);assert.equal(loaded.files[0].artboardPlan.nativeTextScanId,'fresh-scan');assert.equal(JSON.stringify(state),saved);
 }
});
async function legacy(){const d=fixture();await workspace(d)('configure_typography',{fileIndex:0,font:'Face-Regular'});const r=d.records.find(r=>r.id.startsWith('font:'));r.digest='font-source:'+d.files[0].fingerprint;for(const c of d.files[0].artboardPlan.boards[0].changes)for(const sr of c.sourceRecords)if(sr.id===r.id)sr.digest=r.digest;return d;}
test('historical font records migrate only after actual source fingerprint and fresh native text verification',async()=>{
 const d=await legacy(),before=JSON.stringify(d),result=await hydration(d);const r=result.records.find(r=>r.id.startsWith('font:'));assert.equal(r.digest,hash(r.target));assert.equal(result.files[0].artboardPlan.boards[0].changes[1].sourceRecords[0].digest,r.digest);assert.equal(JSON.stringify(d),before);assert.deepEqual(pendingFontSources(result),[]);
 await assert.rejects(hydration(d,{fingerprint:'changed'}),/原稿已改变/);await assert.rejects(hydration(d,{mutateMetadata:m=>m.layers[1].original='tampered'}),/来源失效|原稿不一致/);
});
test('font legacy compatibility never repairs arbitrary records unbound records or mismatched approved mirrors',async()=>{
 const base=await legacy();for(const mutate of [d=>d.records[0].digest='bad',d=>d.records[1].id='not-font',d=>d.records[1].target='altered',d=>d.files[0].artboardPlan.boards[0].changes[1].sourceRecords[0].digest='bad',d=>d.files[0].artboardPlan.boards[0].changes[1].recordIds.push('approved'),d=>delete d.files[0].artboardPlan.boards[0].changes[1].layout,d=>d.files[0].layers[0].recordId=d.records[1].id,d=>d.files[0].artboardPlan.boards[0].changes.pop()]){const d=structuredClone(base);mutate(d);await assert.rejects(hydration(d));}
 const pending=pendingFontSources(base);assert.throws(()=>recoverFontSources({...base,files:[{...base.files[0],metadata:{layers:base.files[0].layers}}]},pending),/重新读取/);
});
