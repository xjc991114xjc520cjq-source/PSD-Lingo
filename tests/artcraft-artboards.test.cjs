'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{nativeMetadata}=require('../services/artcraft/artboards.cjs');
function fixture(){return {engine:'photocraft',format:'PSD',bitsPerChannel:8,colorMode:3,raw:{layers:[{id:4,artboard:{}}]},artboards:[{id:4,name:'Original',box:[0,0,300,200]}],layers:[{id:5,enginePath:[4,5],engineRuns:[{start:0,end:2,style:{size_pt:20}}]}]};}
test('PhotoCraft shared artboard metadata preserves native identities, paths and character run boundaries',()=>{const original=fixture(),m=nativeMetadata(original);assert.deepEqual(m.artboards[0].nativePath,[4]);assert.deepEqual(m.layers[0].nativePath,[4,5]);assert.equal(m.layers[0].mixedStyleRuns[0].to,2);assert.equal(original.layers[0].nativePath,undefined);});
test('PhotoCraft board execution refuses unsupported source modes and invalid or nested native board identities',()=>{for(const mutate of [m=>m.engine='vectorcraft',m=>m.format='AI',m=>m.colorMode=4,m=>m.bitsPerChannel=16,m=>delete m.artboards[0].id,m=>m.raw.layers=[{id:1,children:[{id:4,artboard:{}}]}]]){const m=fixture();mutate(m);assert.throws(()=>nativeMetadata(m),/8位RGB|真实顶层画板/);}});

 test('PhotoCraft real canvas uses null template identities without inventing a native board',()=>{const m=fixture();m.raw.layers=[{id:5}];m.width=300;m.height=200;m.artboards=[{boardKey:'canvas',name:'整个画布',box:[0,0,300,200]}];const actual=nativeMetadata(m);assert.equal(actual.documentCanvas,true);assert.deepEqual(actual.artboards,[]);const plan=require('../photoshop-artboard-plan.cjs').makeArtboardPlan(actual,{columns:2,boards:[{name:'First'},{name:'Second'}]},[]);assert.deepEqual(plan.boards.map(b=>b.templateId),[null,null]);m.artboards[0].boardKey='forged';assert.throws(()=>nativeMetadata(m),/完整画布身份/);});

test('Vector artboard metadata preserves source format, stable board IDs and exact run paths without mutating import',()=>{
 const {vectorNativeMetadata}=require('../services/artcraft/vector-artboards.cjs');
 const m={backend:'artcraft',engine:'vectorcraft',format:'AI',bitsPerChannel:8,colorMode:3,artboards:[{id:1,name:'Same',box:[0,0,300,200]},{id:2,name:'Same',box:[320,0,300,200]}],nativeVectorRoots:[],layers:[{id:3,boardId:2,enginePath:[4,3],engineRuns:[{start:0,end:4,style:{size:26}}]}]},actual=vectorNativeMetadata(m);
 assert.equal(actual.format,'AI');assert.deepEqual(actual.artboards.map(b=>b.nativePath),[[1],[2]]);assert.deepEqual(actual.layers[0].nativePath,[4,3]);assert.equal(actual.layers[0].boardId,2);assert.equal(m.layers[0].nativePath,undefined);
 for(const mutate of [x=>x.engine='photocraft',x=>x.format='PSD',x=>x.bitsPerChannel=16,x=>x.artboards[1].id=1,x=>x.artboards[0].box[2]=0]){const bad=structuredClone(m);mutate(bad);assert.throws(()=>vectorNativeMetadata(bad),/8位RGB|身份或范围/);}
});
