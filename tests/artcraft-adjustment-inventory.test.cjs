'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {inventory}=require('../services/artcraft/template-inventory.cjs');
function fixture(kind='Adjustment'){
 const n={id:1,name:'曲线 1',kind,bounds:null,clipped:true,hasMask:true,hasVectorMask:true,adjustment:{kind:'curves',params:{points:[[0,0],[128,100],[255,255]]}}};
 const root={engine:'photocraft',format:'PSB',width:100,height:80,bitsPerChannel:8,colorMode:3,layers:[],raw:{layers:[n],psdExportLayerIds:[{id:1,psdId:17}]}};
 const doc={warnings:[],inspect:async()=>structuredClone(root),session:{execute:async()=>({layers:[{id:1,bounds:null}]})}};return {root,doc};
}
test('native adjustment null bounds use explicitly non-exact influence envelope, retain parameters and masks without mutating source',async()=>{
 const f=fixture(),before=structuredClone(f.root),r=await inventory(f.doc),o=r.objects[0];assert.deepEqual(r.issues,[]);assert.equal(o.kind,'adjustment');assert.deepEqual(o.box,[0,0,100,80]);assert.equal(o.boundsExact,false);assert.equal(o.independentLayout,false);assert.equal(o.boundsKind,'document-influence-envelope');assert.equal(o.persistentLayerId,17);assert.equal(o.clipped,true);assert.equal(o.hasMask,true);assert.equal(o.hasVectorMask,true);assert.deepEqual(o.adjustment,f.root.raw.layers[0].adjustment);assert.deepEqual(f.root,before);
});
test('missing pixel bounds or an unproven Adjustment still fail instead of receiving a guessed rectangle',async()=>{
 const f=fixture('Pixel');await assert.rejects(inventory(f.doc),/实际原生范围/);f.root.raw.layers[0].kind='Adjustment';delete f.root.raw.layers[0].adjustment;await assert.rejects(inventory(f.doc),/实际原生范围/);
});
test('independent adjustment layout is rejected before any native mutation',async()=>{
 const root={id:'0',steps:[{path:[0]}]},effect={...root,id:'0.0',steps:[{path:[0,0]}],kind:'adjustment'};
 await assert.rejects(require('../services/artcraft/template-edit.cjs').applyTemplateActions({},{root,catalog:{objects:[root,effect]},actions:[{mode:'layout',objectId:effect.id,steps:effect.steps}]}),/调整层没有独立像素范围/);
});
