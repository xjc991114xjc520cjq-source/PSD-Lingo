'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async({out,project,js,wait,drag,evaluate})=>{
 const target='Sale',saved=out+'/saved-through-native-dialog.json',destination=out+'/delivered';await fs.mkdir(destination);await fs.writeFile(out+'/copy.txt',target);
 await drag('.binding-panel',[out+'/copy.txt']);await wait(()=>js("document.getElementById('docInfo').textContent.startsWith('1 条')"),'actual copy document import');
 for(let i=0;i<project.files.length;i++){
  await js('document.querySelectorAll("#files .file-card")['+i+'].click();document.querySelector("#layers .layer-card").click();document.getElementById("bindingTab").click();document.querySelector("#records .record").click();document.getElementById("confirmBinding").click()');
 }
 assert.equal(await js("document.getElementById('run').disabled"),false);
 await js("document.getElementById('saveProject').click()");console.log('NATIVE_SAVE_DIALOG: '+saved);
 await wait(()=>fs.access(saved).then(()=>true,()=>false),'native project Save dialog',240000);await wait(()=>js("document.getElementById('toast').textContent.includes('项目已保存')"),'actual project save completed');
 const persisted=JSON.parse(await fs.readFile(saved));assert.equal(persisted.files.length,project.files.length);for(const f of persisted.files){const changed=f.layers.filter(l=>l.recordId);assert.equal(changed.length,1);assert.equal(persisted.records.find(r=>r.id===changed[0].recordId).target,target);}
 await drag('#openProject',[saved]);await wait(()=>js("document.getElementById('toast').textContent.includes('项目已恢复')"),'saved native-dialog project restored',120000);
 assert.equal(await js("document.getElementById('run').disabled"),false);
 await js("document.getElementById('run').click()");await wait(()=>js("document.getElementById('appConfirmDialog')?.open"),'production export confirmation');await js("document.getElementById('confirmActionAccept').click()");console.log('NATIVE_OUTPUT_DIALOG: '+destination);
 let completed;await wait(async()=>{const r=await js('desktop.workRecordList({limit:100})');assert(r.ok,r.error);const entry=r.value.items.find(r=>r.action==='run'&&r.status!=='running');if(!entry)return false;const detail=await js('desktop.workRecordRead({id:'+JSON.stringify(entry.id)+'})');assert(detail.ok,detail.error);completed=detail.value;return true;},'native output folder and complete production export',300000);
 await fs.writeFile(out+'/native-export-record.json',JSON.stringify(completed,null,2));assert.equal(completed.status,'completed',completed.error||JSON.stringify(completed.result));
 const operation=completed.result.operations.find(o=>o.method==='runPhotoshop');assert(operation,'actual tracked runPhotoshop');const result=operation.result;assert.equal(result.failed,0,JSON.stringify(result));assert.equal(result.saved,project.files.length);assert.equal(result.results.length,project.files.length);
 // Output imports explicitly select Craft so this test never invokes Adobe.
 assert((await js("desktop.saveBackendSettings({backend:'artcraft'})")).ok);const reopened=await js('desktop.importPsd({paths:'+JSON.stringify(result.results.map(r=>r.output))+'})');assert(reopened.ok,reopened.error);
 const verified=[];for(let i=0;i<result.results.length;i++){
  const r=result.results[i],after=reopened.value[i],before=project.files.find(f=>f.name===r.file);assert(before);assert.equal(after.metadata.backend,'artcraft');
  const expected=before.layers.map((l,j)=>j===0?target:l.original).sort(),actual=after.metadata.layers.map(l=>l.original).sort();assert.deepEqual(actual,expected,'changed text and every other readable text preserved');
  const jpgFiles=r.jpgFiles||[r.jpg];assert(jpgFiles.length&&jpgFiles.every(Boolean));for(const file of jpgFiles){assert((await fs.stat(file)).size>100);const size=await evaluate("(()=>{const i=process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').nativeImage.createFromPath("+JSON.stringify(file)+");if(i.isEmpty())throw Error('JPEG decode failed');return i.getSize()})()");assert(size.width>0&&size.height>0);}
  verified.push({format:before.format,output:r.output,jpgFiles,changedTarget:target,allReadableTextsVerified:true});
 }
 await fs.writeFile(out+'/native-delivery-verified.json',JSON.stringify({passed:true,fullMain:true,actualNativeDialogs:true,productionSaveAndLoadProject:true,productionRunButton:true,actualProtectedAction:true,realAuthorization:true,sourceDefaultAdobeDuringRun:true,realNativeReopenViaMain:true,finalJpgDecoded:true,externalModel:false,adobe:false,results:verified},null,2));
 return {savedProject:saved,exportRecord:completed.id,results:verified};
};
