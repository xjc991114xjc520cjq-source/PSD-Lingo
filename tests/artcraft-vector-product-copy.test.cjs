'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {metadataFor,assertScope}=require('../services/artcraft/vector-product-copy.cjs');
function fixture(){
 const node={id:10,name:null,kind:{type:'text',kind:{kind:'point'},runs:[{text:'99'}],xf:[1,0,0,1,20,100]}};
 const board={id:1,name:'Same',box:[0,0,200,200]};
 return {mapping:{source:{indexProvider:{engine:'vectorcraft'},boards:[structuredClone(board)]},approved:{boards:[{boardId:1,action:'use'}]}},m:{engine:'vectorcraft',format:'AI',bitsPerChannel:8,colorMode:3,artboards:[board],nativeVectorRoots:[node],nativeVectorThreads:[],layers:[{id:10,enginePath:[10],engineNode:node,engineRuns:[{start:0,end:2,style:{size:20}}],box:[20,80,30,20],original:'99',font:'Arial',supported:true,visible:true,previewIssues:[]}]}};
}
test('Vector product catalogue requires trusted complete boards and excludes skipped or out-of-region text',()=>{
 const {m,mapping}=fixture();const result=metadataFor(m,mapping);assert.equal(result.layers[0].id,'craft-product:vector:10');assert.equal(result.layers[0].supported,true);
 assert.equal(metadataFor(m,mapping,{1:[0,0,1,.2]}).layers.length,0);
 mapping.approved.boards[0].action='skip';assert.equal(metadataFor(m,mapping).layers.length,0);
 mapping.source.indexProvider.engine='other';assert.throws(()=>metadataFor(m,mapping),/可信/);
 mapping.source.indexProvider.engine='vectorcraft';mapping.source.boards[0].name='Changed';assert.throws(()=>metadataFor(m,mapping),/身份/);
});
test('Vector product catalogue refuses ambiguous ownership and unsupported native text',()=>{
 const {m,mapping}=fixture();m.artboards.push({...m.artboards[0],id:2});mapping.source.boards.push(structuredClone(m.artboards[1]));assert.equal(metadataFor(m,mapping).productCopyScanIssues.length,1);
 m.artboards.pop();mapping.source.boards.pop();m.nativeVectorThreads=[[10,11]];assert.equal(metadataFor(m,mapping).layers[0].supported,false);
 m.nativeVectorThreads=[];m.layers[0].previewIssues=['Transformed source'];assert.equal(metadataFor(m,mapping).layers[0].supported,false);
});
test('Vector product mutation scope permits approved text and horizontal anchor only',()=>{
 const {m}=fixture();m.nativeVectorRoots.push({id:11,name:'Keep',kind:{type:'path',paint:'red'}});const good=structuredClone(m);good.nativeVectorRoots[0].kind.runs=[{text:'159'}];good.nativeVectorRoots[0].kind.xf[4]=10;assert.doesNotThrow(()=>assertScope(m,good,[10]));
 for(const mutate of [v=>v.nativeVectorRoots[0].name='Rename',v=>v.nativeVectorRoots[0].kind.xf[5]++,v=>v.nativeVectorRoots[1].kind.paint='blue',v=>v.nativeVectorRoots.reverse(),v=>v.nativeVectorThreads.push([10])]){const changed=structuredClone(good);mutate(changed);assert.throws(()=>assertScope(m,changed,[10]),/产品修改范围/);}
 assert.equal(m.nativeVectorRoots[0].kind.runs[0].text,'99');
});
