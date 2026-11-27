'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{boardIdentity}=require('../services/artcraft/product-board-preview.cjs');
function fixture(){return {source:[{id:100,name:'Same',box:[0,0,200,160]},{id:200,name:'Same',box:[240,20,220,180]}],metadata:{engine:'photocraft',artboards:[{id:8,name:'Same',box:[240,20,220,180]},{id:3,name:'Same',box:[0,0,200,160]}],raw:{layers:[{id:8,psdId:200,artboard:{}},{id:3,psdId:100,artboard:{}}]}}};}
test('product board lookup uses persistent identity through reversed native ordering and duplicate names',()=>{
 const f=fixture();assert.equal(boardIdentity(f.metadata,f.source,'100').native.id,3);assert.equal(boardIdentity(f.metadata,f.source,200).native.id,8);
});
test('product preview rejects missing or colliding persistent identities and changed full board geometry',()=>{
 for(const alter of [f=>delete f.metadata.raw.layers[0].psdId,f=>f.metadata.raw.layers.push({...f.metadata.raw.layers[0],id:9}),f=>f.metadata.artboards[0].box[2]++,f=>f.metadata.artboards[0].name='Changed',f=>f.metadata.artboards.pop(),f=>f.metadata.engine='vectorcraft']){const f=fixture();alter(f);assert.throws(()=>boardIdentity(f.metadata,f.source,200),/身份|目录|范围/);}
 const f=fixture();assert.throws(()=>boardIdentity(f.metadata,f.source,9),/没有这个画板/);
});
