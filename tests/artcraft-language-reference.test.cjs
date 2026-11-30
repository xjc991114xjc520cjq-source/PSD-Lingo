'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {description}=require('../services/artcraft/language-reference.cjs'),{validateMappings}=require('../language-reference.cjs');
test('Vector language reference uses explicit board indexes and retains every overlapping text owner',()=>{
 const m={artboards:[{id:1,name:'Same',box:[10,20,100,100]},{id:2,name:'Same',box:[120,20,100,100]}],layers:[{id:45,name:'Cross',original:'Both',box:[90,30,80,30],visible:true,boardNames:['Same','Same'],engineNode:{kind:{kind:{kind:'point'}}},engineRuns:[{start:0,style:{font_family:'Arial',font_style:'Regular',size:20}}]}]};
 const source=description(m);assert.deepEqual(source.boards.map(b=>b.rect),[[10,-20,110,-120],[120,-20,220,-120]]);assert.deepEqual(source.frames[0].boardIds,[0,1]);assert.equal(source.frames[0].nativeId,45);assert.deepEqual(source.frames[0].bounds,[90,-30,170,-60]);assert.throws(()=>validateMappings({source,reference:source},[{sourceIndex:1,referenceIndex:0}]),/跨多个画板/);
});
