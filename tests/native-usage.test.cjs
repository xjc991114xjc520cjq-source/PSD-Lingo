const {test}=require('node:test'),assert=require('node:assert/strict');
const {observeUsage}=require('../services/native-usage.cjs');
const total=(i,c,o)=>({inputTokens:i,cachedInputTokens:c,outputTokens:o});
test('cumulative usage high water never charges duplicate or out-of-order events twice',()=>{
 const t={nativeSession:{}},s={usage:total(0,0,0)};
 for(const v of [total(100,90,10),total(60,50,5),total(100,90,10),total(130,115,15)])observeUsage(t,s,v);
 assert.equal(t.performance.inputTokens,130);assert.equal(t.performance.cachedInputTokens,115);assert.equal(t.performance.outputTokens,15);assert.equal(t.performance.nativeUsage.regressions,1);assert.equal(t.performance.nativeUsage.duplicates,2);assert.deepEqual(t.nativeSession.usage,total(130,115,15));
});
test('restored usage resumes exact baseline and independent new thread begins at zero',()=>{
 const t={nativeSession:{}},s={usage:total(0,0,0)};observeUsage(t,s,total(100,90,10));const restored=JSON.parse(JSON.stringify(t)),next={usage:restored.nativeSession.usage};observeUsage(restored,next,total(70,60,4));observeUsage(restored,next,total(100,90,10));observeUsage(restored,next,total(120,100,20));assert.equal(restored.performance.inputTokens,120);
 observeUsage(restored,{usage:total(0,0,0)},total(30,20,5));assert.equal(restored.performance.inputTokens,150);assert.equal(restored.performance.outputTokens,25);
});
test('invalid events do not corrupt baseline; stage counters report observation timing without inferring causal cost',()=>{
 const t={nativeSession:{},analysisExchange:{pending:{request:{taskName:'design_page_audit_batch'}}}},s={usage:total(0,0,0)};
 for(const v of [undefined,total(-1,0,1),total(NaN,0,1),total(10,11,1),{inputTokens:12}])observeUsage(t,s,v);
 assert.deepEqual(s.usage,total(0,0,0));assert.equal(t.performance.nativeUsage.invalidEvents,5);
 observeUsage(t,s,total(10,9,2));assert.equal(t.performance.nativeUsage.observedStages.design_page_audit_batch.inputTokens,10);t.analysisExchange=null;t.currentTool='preview';observeUsage(t,s,total(20,18,4));assert.equal(t.performance.nativeUsage.observedStages.preview.inputTokens,10);
});
