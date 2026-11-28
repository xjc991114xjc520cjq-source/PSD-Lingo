'use strict';
// Real registered IPC, local model session, production renderer, and native engines.
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async({out,project,js,wait})=>{
 const source=project.files.find(f=>f.format==='AI');assert(source,'generated AI source required');
 const destination=path.join(out,'agent-delivered');await fs.mkdir(destination,{recursive:true});
 const discovered=await js('desktop.discoverCodex()');assert(discovered.ok,discovered.error);
 const configured=await js('desktop.saveCodexSettings('+JSON.stringify({mode:'local',executable:discovered.value.path,localModel:''})+')');assert(configured.ok,configured.error);
 assert((await js("desktop.saveBackendSettings({backend:'artcraft'})")).ok);
 const files=await js('desktop.agentFiles({paths:'+JSON.stringify([source.path])+'})');assert(files.ok,files.error);assert.equal(files.value.length,1);
 // The output owner can only be selected through the genuine native folder dialog.
 await js("window.__craftAgentOutput=desktop.agentOutput();true");console.log('AGENT_NATIVE_OUTPUT_DIALOG: '+destination);
 await wait(()=>js('Promise.race([window.__craftAgentOutput.then(v=>{window.__craftAgentChosen=v;return true}),new Promise(r=>setTimeout(()=>r(false),50))])'),'actual agent output folder choice',300000);
 const chosen=await js('window.__craftAgentChosen');assert(chosen.ok,chosen.error);assert.equal(path.resolve(chosen.value),destination);
 const request='这是独立生成的小样验收任务。将附件 AI 中全部三处英文 Source 精确改为 Sale；保留原有字体、字号、颜色、混合样式、位置、两个同名画板、图形及其他内容。需求中的 Source→Sale 是批准文案来源。请调用软件完成原稿导入、核对完整文字目录、按需求准备并绑定替换、预览两个画板、另存可编辑 AI 并导出两个画板 JPG，完成默认成品检查。使用已选择的输出位置，不覆盖原稿。本任务只改这三处文案，不需要重新设计。遇到真实不支持项请如实保留失败，不能把未制作或未审验的输出称为完成。';
 await fs.writeFile(out+'/agent-request.txt',request);
 const start=await js('desktop.agentStart('+JSON.stringify({request,fileIds:files.value.map(f=>f.id),workspaceMode:'independent',taskKind:'production',reviewProfile:'delivery'})+')');assert(start.ok,start.error);
 let state,last='';
 await wait(async()=>{const r=await js('desktop.agentState()');assert(r.ok,r.error);state=r.value;await fs.writeFile(out+'/agent-state.json',JSON.stringify(state,null,2));const summary=JSON.stringify({status:state.status,step:state.step,phase:state.phase,error:state.error,question:state.question});if(summary!==last){console.log('REAL_AGENT: '+summary);last=summary;}return ['completed','failed','stopped'].includes(state.status);},'genuine local assistant completion',30*60*1000);
 await fs.writeFile(out+'/agent-attempt.json',JSON.stringify({passed:state.status==='completed',status:state.status,error:state.error,nativeSession:state.nativeSession||null,externalModelStarted:!!state.nativeSession,fullSourceMain:true,authorizationFixture:false,entireGoalComplete:false},null,2));
 assert.equal(state.status,'completed',state.error||state.phase);
 const exports=state.history.filter(h=>h.type==='tool_result'&&h.tool==='export_files');assert(exports.some(h=>h.result?.qualityPassed===true),'actual successful final image review required');
 assert(state.history.some(h=>h.type==='tool_result'&&h.tool==='preview'),'actual model preview required');
 const results=exports.flatMap(h=>h.result?.results||[]).filter(r=>r.output);assert(results.length,'editable native output required');
 const imported=await js('desktop.importPsd({paths:'+JSON.stringify(results.map(r=>r.output))+'})');assert(imported.ok,imported.error);
 for(const f of imported.value){const texts=f.metadata.layers.map(l=>l.original);assert.equal(texts.filter(t=>t==='Sale').length,3);assert(!texts.includes('Source'));assert.equal(f.metadata.backend,'artcraft');}
 const jpgFiles=results.flatMap(r=>r.jpgFiles||[r.jpg]).filter(Boolean);assert(jpgFiles.length>=2);for(const f of jpgFiles)assert((await fs.stat(f)).size>100);
 const receipt={passed:true,fullSourceMain:true,externalModel:true,model:state.model||'user-default',taskId:state.id,nativeSession:state.nativeSession,actualFinalImageReview:true,realNativeReopenViaMain:true,results:results.map(r=>({output:r.output,jpgFiles:r.jpgFiles||[r.jpg]})),sourceUnchanged:await require('../../photoshop-file-io.cjs').hashFile(source.path)===source.fingerprint,entireGoalComplete:false};assert(receipt.sourceUnchanged);await fs.writeFile(out+'/agent-verified.json',JSON.stringify(receipt,null,2));return receipt;
};
