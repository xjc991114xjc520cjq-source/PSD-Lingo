'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {previewScope,receipt}=require('../services/artcraft/template-preview-scope.cjs');
const plan=()=>({operation:'edit',outputFormat:'PSB',boards:Array.from({length:56},(_,i)=>({templateId:i+1,mode:'duplicate',name:'Same',changes:[]})),productTemplate:{requests:Array.from({length:56},(_,i)=>({boardId:i+1,actions:[]})),cleanupRequests:[{boardId:56,mode:'hide'}]}});
test('template preview selects only the requested source work without mutating the complete approved plan',()=>{
 const p=plan(),before=JSON.stringify(p),s=previewScope(p,[19]);assert.equal(s.partial,true);assert.deepEqual(s.requests.map(r=>r.boardId),[19]);assert.deepEqual(s.boards.map(b=>b.templateId),[19]);assert.deepEqual(s.cleanupRequests,[]);assert.equal(JSON.stringify(p),before);assert.equal(previewScope(p).requests.length,56);assert.equal(previewScope(p,[56]).cleanupRequests.length,1);
 for(const ids of [[],[1,1],[57],['1'],null])assert.throws(()=>previewScope(p,ids),/唯一源画板/);
 const altered=plan();altered.boards[0].changes=[{}];assert.throws(()=>previewScope(altered,[1]),/唯一源画板/);
});
test('actual Craft main route carries preview scope through to the provider and never turns partial output into a prepared export',async()=>{
 const source={path:'fixture.psb',fingerprint:'sha'},requests=[],engine={run:async args=>{requests.push(args);return {partial:!!args.previewBoardIds};}},code=fs.readFileSync(require.resolve('../main.cjs'),'utf8'),start=code.indexOf('async function runArtboards('),end=code.indexOf('\nconst agentIntegration=',start),context={importedMetadata:new Map([[source.path,{metadata:{backend:'artcraft',engine:'photocraft'}}]]),imported:new Map([[source.path,'sha']]),hashFile:async()=> 'sha',psBusy:false,batchBusy:false,craftProductTemplateEngine:engine};
 const run=vm.runInNewContext('('+code.slice(start,end).trim()+')',context),p=plan();await run({source,plan:p,previewBoardIds:[19],reusableBoards:[],directory:'out'});assert.deepEqual(requests[0].previewBoardIds,[19]);await run({source,plan:p,directory:'export'});assert.equal(requests[1].previewBoardIds,undefined);
});
test('partial proof records the exact completed source identity for cache checks',()=>{
 const p=plan();p.productTemplate.template={path:'template.psb'};const s=previewScope(p,[19]),r=receipt({path:'source.psb',fingerprint:'sha'},p,s,'partial.psb','partial-sha');assert.equal(r.partial,true);assert.deepEqual(r.executedSourceBoardIds,[19]);assert.equal(r.boardReuse.length,1);assert.equal(r.boardReuse[0].boardId,19);assert.equal(r.boardReuse[0].nativeRecord.templateCheck,true);assert.equal(r.boardReuse[0].fingerprint,'partial-sha');
});
