const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createRequire}=require('node:module'),{fixture}=require('./helpers/product-copy-fixture.cjs');
const {recoverProductCopy}=require('../services/product-copy-recovery.cjs');
function dependencies(f){return {file:f.file,loaded:{fingerprint:f.file.fingerprint,metadata:f.ordinary},records:f.records,mappings:{read:async()=>f.mapping},engine:{inspect:async p=>{assert.deepEqual(p.regions,f.args.regions);return {...structuredClone(f.metadata),productCopyScanId:'fresh-scan'};}}};}
for(const format of ['PSD','PSB'])test(format+' recovery uses rescanned identity and retains exact approved operations',async()=>{
 const f=fixture(format),result=await recoverProductCopy(dependencies(f));assert.equal(result.metadata.layers[0].id,'sku:stable');assert.equal(result.metadata.artboards[0].id,2);assert.equal(result.plan.productCopyScanId,'fresh-scan');assert.deepEqual(result.plan.productFieldDecisions,f.args.boards);assert.equal(result.plan.boards[0].changes[0].target,'$199');assert.equal(result.plan.boards[1].changes.length,0);
});
test('product recovery rejects changed source approval records decisions and newly scanned objects',async()=>{
 for(const mutate of [
  d=>d.loaded.fingerprint='changed',d=>d.mappings.read=async()=>{throw Error('workbook changed')},
  d=>d.file.artboardPlan.productMapping.approvalDigest='changed',d=>d.records[0].target='999',
  d=>d.file.artboardPlan.productSourceRecords[0].digest='forged',d=>delete d.file.artboardPlan.productFieldDecisions,
  d=>d.file.artboardPlan.boards[0].changes[0].target='$999',
  d=>d.engine.inspect=async()=>({productCopyScanId:'fresh',layers:[],artboards:[]}),
 ]){const d=dependencies(fixture());mutate(d);await assert.rejects(recoverProductCopy(d));}
});
test('actual main hydrate function invokes product rescan and propagates validation failures',async()=>{
 const f=fixture(),d=dependencies(f),source=fs.readFileSync(path.join(__dirname,'../main.cjs'),'utf8'),fn=source.slice(source.indexOf('async function hydrateSavedProject('),source.indexOf("ipcMain.handle('load-project'"));
 const context={backendSelection:'adobe',require:createRequire(path.join(__dirname,'../main.cjs')),path,hash:require('../core.cjs').hash,importedMetadata:new Map(),imported:new Map(),nativeTextEngine:{},productCopyEngine:d.engine,productMappings:d.mappings,psBusy:false,batchBusy:false,readPsd:async()=>({...d.loaded,path:f.file.path,name:f.file.name,format:f.file.format}),structuredClone};
 vm.createContext(context);vm.runInContext(fn+';this.hydrate=hydrateSavedProject',context);
 const result=await context.hydrate({version:1,files:[JSON.parse(JSON.stringify(f.file))],records:f.records});assert.equal(result.files[0].metadata.layers[0].id,'sku:stable');assert.equal(result.files[0].productCopyScanId,'fresh-scan');assert.equal(result.files[0].artboardPlan.productCopyScanId,'fresh-scan');assert.equal(context.psBusy,false);
 d.mappings.read=async()=>{throw Error('table drift')};await assert.rejects(context.hydrate({version:1,files:[f.file],records:f.records}),/table drift/);assert.equal(context.psBusy,false);
});
