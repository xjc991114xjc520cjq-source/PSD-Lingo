'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepare}=require('../services/artcraft/extraction.cjs');
function fixture(){
 const fingerprint='a'.repeat(64),box=[25,70,240,80],text={id:1,kind:'Type',bounds:[50,90,80,20],visible:true,opacity:1,fill:1,blend:'Normal'},board={boardKey:'canvas',name:'Canvas',box:[0,0,600,400]};
 const metadata={engine:'photocraft',width:600,height:400,raw:{layers:[text]},layers:[{id:1,box:text.bounds,supported:true,boardKey:'canvas'}],containers:[],artboards:[board]},entry={id:-1,name:'Extracted',box,radii:[0,0,0,0],cleanupBox:[23,68,244,84],fill:'#1144cc',background:'#ffffff',anchorTextId:1,sourceFingerprint:fingerprint};
 return {metadata,entry,text,board,fingerprint,run(options){return prepare(metadata,[entry],fingerprint,options)}};
}
test('extraction derives the source board and inserts below all intersecting captions without mutating metadata',()=>{
 const f=fixture();f.metadata.raw.layers.push({...f.text,id:2,bounds:[150,90,70,20]});
 const before=structuredClone(f.metadata),prepared=f.run();assert.deepEqual(f.metadata,before);assert.equal(prepared.containers[0].boardKey,'canvas');assert.equal(prepared.extractionInsertions[0].bottomId,2);assert.equal(prepared.containers[0].stackIndex,1.5);
 assert.throws(()=>f.run({textActions:[{layerId:2,mode:'clear'}]}),/受限文字/);
});
test('extraction refuses unsafe source text, ancestors and clipping bases',()=>{
 for(const patch of [{locked:true},{hasMask:true},{hasVectorMask:true},{clipped:true},{opacity:.5},{fill:.5},{blend:'Multiply'},{effects:{items:[{}]}}]){const f=fixture();Object.assign(f.text,patch);assert.throws(()=>f.run(),/不安全/);}
 const grouped=fixture();grouped.metadata.raw.layers=[{...grouped.text,id:5,kind:'Group',locked:true,children:[grouped.text]}];assert.throws(()=>grouped.run(),/不安全/);
 const clipped=fixture();clipped.metadata.raw.layers.unshift({...clipped.text,id:3,kind:'Pixel',clipped:true});assert.throws(()=>clipped.run(),/不安全/);
});
test('extraction refuses cross-parent captions and ambiguous or spilling board geometry',()=>{
 const f=fixture();f.metadata.raw.layers.push({...f.text,id:5,kind:'Group',children:[{...f.text,id:2}]});assert.throws(()=>f.run(),/不同分组/);
 const ambiguous=fixture();ambiguous.metadata.artboards.push({...ambiguous.board,boardKey:'another'});assert.throws(()=>ambiguous.run(),/不安全/);
 const spill=fixture();spill.metadata.artboards[0].box=[25,70,240,80];assert.throws(()=>spill.run(),/不安全/);
});
test('extraction validates original fingerprint, anchor, bounds and overlaps before native mutation',()=>{
 const wrong=fixture();wrong.entry.sourceFingerprint='b'.repeat(64);assert.throws(()=>wrong.run(),/来源/);
 const missing=fixture();missing.entry.anchorTextId=123;assert.throws(()=>missing.run(),/不可编辑/);
 const outside=fixture();outside.entry.box=[500,300,200,80];assert.throws(()=>outside.run(),/区域无效/);
 const overlap=fixture();assert.throws(()=>prepare(overlap.metadata,[overlap.entry,{...overlap.entry,id:-2}],overlap.fingerprint),/重叠/);
 const vector=fixture();vector.metadata.engine='vectorcraft';assert.throws(()=>vector.run(),/尚未接通/);
});
test('delivery requires extraction board even when no shape adjustment or text job is requested',()=>{
 const f=fixture(),metadata=f.run();metadata.artboards.push({id:2,name:'Other',box:[650,0,600,400]});
 const file={jobs:[],extractedContainers:[f.entry],deliveryBoards:[{name:'Other',boardId:2,boardKey:'id:2',crop:[650,0,600,400]}]};
 assert.throws(()=>require('../services/artcraft/delivery.cjs').deliverySelection(file,metadata),/未覆盖拆分容器/);
});
