'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateNotes}=require('../services/artcraft/template-note.cjs');
const prepare=offset=>({action:{objectId:'gift-container',readingOffset:offset,imageNote:{create:{font:'Arial',size:10,color:'#112233',alignment:'center',leading:12,tracking:0,box:[10,20,100,20]}}}});
test('approved reading translation moves the note region without stretching or enlarging it',async()=>{
 const p=prepare([200,60]),before=structuredClone(p);await validateNotes({inkBounds:async id=>{assert.equal(id,17);return [220,85,70,10];}},p,[17]);assert.deepEqual(p,before);
 await assert.rejects(validateNotes({inkBounds:async()=>[20,25,70,10]},p,[17]),e=>e.code==='GEOMETRY_BOUNDS'&&e.geometryIssues[0].approvedBox.join(',')==='210,80,100,20');
});
test('real overflow returns actual glyph, approved frame and object identity, and still refuses the candidate',async()=>{
 const p=prepare([0,0]);await assert.rejects(validateNotes({inkBounds:async()=>[100,25,70,10]},p,[17]),e=>{assert.equal(e.code,'GEOMETRY_BOUNDS');assert.deepEqual(e.geometryIssues,[{kind:'gift-note',role:'image-note',objectId:'gift-container',layerId:17,coordinateSpace:'template-object-document',actualBox:[100,25,70,10],approvedBox:[10,20,100,20]}]);assert.equal(e.recovery.kind,'adjust-layout');assert.equal(e.recovery.tool,'configure_product_template');return true;});
});
