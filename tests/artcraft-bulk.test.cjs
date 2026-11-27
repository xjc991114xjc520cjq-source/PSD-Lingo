'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{bulkRouter}=require('../services/artcraft/bulk.cjs');
test('bulk routes each scan by source backend and retains ownership after backend selection changes',async()=>{
 let selected='artcraft';const events=[],fake=name=>({scan:async()=>({scanId:name}),validate:async()=>({name}),preview:async()=>{events.push(name);return name;},cancel:async()=>{},export:async()=>name}),adobe=fake('adobe'),craft=fake('craft'),router=bulkRouter({adobe:()=>adobe,craft:()=>craft,sourceBackend:()=>selected});
 const first=await router.scan('source','hash');selected='adobe';const second=await router.scan('source2','hash2');assert.equal(await router.preview(first.scanId,[]),'craft');assert.equal(await router.export(second.scanId,[],'copy'),'adobe');assert.deepEqual(await router.validate(first.scanId,[]),{name:'craft'});assert.deepEqual(events,['craft']);await assert.rejects(router.preview('unknown',[]),/重新解析/);
});
test('bulk cancellation addresses the provider currently executing, leaving idle providers untouched',async()=>{
 let release;const began=new Promise(resolve=>release=resolve);let entered;const ready=new Promise(resolve=>entered=resolve),events=[],craft={scan:async()=>{entered();await began;return {scanId:'s'};},cancel:async()=>events.push('craft')},router=bulkRouter({adobe:()=>assert.fail('Adobe must remain idle'),craft:()=>craft,sourceBackend:()=> 'artcraft'});const running=router.scan('x','h');await ready;await router.cancel();assert.deepEqual(events,['craft']);release();await running;await router.cancel();assert.deepEqual(events,['craft']);
});
