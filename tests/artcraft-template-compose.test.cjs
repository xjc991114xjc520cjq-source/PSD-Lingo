'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {propose,apply}=require('../services/artcraft/template-price.cjs'),{removalClosure,sourcePreserved}=require('../services/artcraft/template-compose.cjs');
test('price reflow uses post-edit ink sizes and keeps a valid symbol between adjacent fields',()=>{
 const bounds=new Map([[1,[10,10,30,20]],[2,[100,10,50,20]],[3,[60,15,10,10]]]),action={axis:'horizontal',envelope:[0,0,200,50],items:[{field:'right',ids:[2]},{field:'left',ids:[1]}],separators:[{id:3,leftField:'left',rightField:'right'}]},original=structuredClone(action),p=propose(action,bounds);
 assert.deepEqual(p.items.map(i=>i.final),[[40,10,30,20],[110,10,50,20]]);assert.deepEqual(p.moves,[{id:1,dx:30,dy:0},{id:2,dx:10,dy:0},{id:3,dx:25,dy:0}]);assert.deepEqual(action,original);
});
test('vertical reflow moves grouped reading units without resizing or changing their cross axis',()=>{
 const p=propose({axis:'vertical',envelope:[0,0,100,200],items:[{field:'one',ids:[1,2]},{field:'two',ids:[3]}],separators:[]},new Map([[1,[10,10,20,10]],[2,[35,20,15,20]],[3,[10,110,50,50]]]));
 assert.deepEqual(p.items.map(i=>i.final),[[10,40,40,30],[10,110,50,50]]);assert.deepEqual(p.moves.map(m=>[m.id,m.dx,m.dy]),[[1,0,30],[2,0,30],[3,0,0]]);
});
test('overflow and broken operator relationships fail before any native mutation',async()=>{
 const action={axis:'horizontal',envelope:[0,0,60,20],items:[{field:'one',ids:[1]},{field:'two',ids:[2]}],separators:[]};let writes=0;
 const doc={session:{execute:async command=>{if(command==='layer.list')return {layers:[{id:1,bounds:[0,0,40,10]},{id:2,bounds:[50,0,40,10]}]};writes++;}},addWarnings:()=>{}};
 await assert.rejects(apply(doc,action),/超出原容器/);assert.equal(writes,0);
 assert.throws(()=>propose({...action,envelope:[0,0,200,20],separators:[{id:3,leftField:'two',rightField:'one'}]},new Map([[1,[0,0,40,10]],[2,[50,0,40,10]],[3,[45,0,4,10]]])),/关系/);
});
test('source removal includes contiguous clipping dependants without crossing the next base or parent',()=>{
 const metadata={raw:{layers:[{id:1,children:[{id:2,clipped:false},{id:3,clipped:true},{id:4,clipped:true},{id:5,clipped:false},{id:6,clipped:false}]}]}};
 assert.deepEqual(removalClosure(metadata,[5]),[5,4,3]);assert.deepEqual(removalClosure(metadata,[6]),[6]);assert.throws(()=>removalClosure(metadata,[99]),/原生目录/);
});
test('source preservation rejects an unrelated text or shape change while allowing selected subtree replacement',()=>{
 const node=(id,name,children=[])=>({id,name,selected:false,children}),before={width:100,height:100,colorMode:3,bitsPerChannel:8,artboards:[{id:1,name:'board',box:[0,0,100,100]}],raw:{layers:[node(1,'board',[node(2,'old'),node(3,'product')])]},layers:[{id:3,original:'keep',box:[0,0,10,10],engineRuns:[]}],nativePhotoShapes:[{layer:3,fill:'#123456'}]},after=structuredClone(before);after.raw.layers[0].children[0]=node(4,'new');
 assert.doesNotThrow(()=>sourcePreserved(before,after,new Set([2]),new Set([4])));after.layers[0].original='changed';assert.throws(()=>sourcePreserved(before,after,new Set([2]),new Set([4])),/保留/);after.layers[0].original='keep';after.nativePhotoShapes[0].fill='#ffffff';assert.throws(()=>sourcePreserved(before,after,new Set([2]),new Set([4])),/保留/);
});
