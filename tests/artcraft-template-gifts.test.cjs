'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {prepare,compact}=require('../services/artcraft/template-gifts.cjs');
test('gift references use original image gap and clipping closure before mutations',()=>{
 const metadata={raw:{layers:[{id:1,children:[{id:2,kind:'Type',bounds:[10,20,40,30]},{id:3,kind:'Type',bounds:[120,95,40,10]},{id:4,kind:'Pixel',bounds:[100,40,80,50]}]}]}},a={steps:[{path:[0]}],prototypePath:[0,0],contentPaths:[[0,0],[0,1],[0,2]],imageNote:{path:[0,1]}};
 const p=prepare(metadata,a);assert.equal(p.noteGap,5);assert.equal(p.alignmentCenter,65);assert.deepEqual(p.old,[2,3,4]);assert.equal(p.prototype,2);assert.equal(p.note,3);
 const missing=structuredClone(metadata);missing.raw.layers[0].children[2].kind='Type';assert.throws(()=>prepare(missing,a),/图片参照/);assert.equal(prepare(missing,{...a,imageNote:{...a.imageNote,gap:4}}).noteGap,4);
 metadata.raw.layers[0].children.splice(2,0,{id:5,kind:'Type',clipped:true,bounds:[0,0,1,1]});assert.deepEqual(prepare(metadata,{...a,contentPaths:[[0,0],[0,1],[0,3]]}).old,[2,3,4,5]);
});
test('gift compact layout respects actual content size and refuses text overflow',()=>{
 const p=compact([0,0,200,100],[0,0,80,40],[0,0,200,100]);assert.equal(p.scale,.552);assert.equal(p.text[1],30);assert(p.image[0]>p.text[0]+80);
 assert.throws(()=>compact([0,0,60,100],[0,0,80,40],[0,0,20,20]),/放不下/);
});
