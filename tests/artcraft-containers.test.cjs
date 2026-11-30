'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plainRectangle,catalogue,validate}=require('../services/artcraft/containers.cjs');
const rect=()=>({id:2,kind:{type:'path',path:{subpaths:[{closed:true,anchors:[[10,20],[90,20],[90,60],[10,60]].map(p=>({p}))}]}},appearance:{items:[{kind:'fill',paint:{type:'solid',color:{model:'rgb',r:1,g:0,b:0}}},{kind:'stroke',paint:{type:'none'}}]}});
test('native containers are actual four straight corners and one solid fill',()=>{
 const b=[10,20,80,40];assert.equal(plainRectangle(rect(),b),true);
 for(const change of [n=>n.kind.path.subpaths[0].anchors[1].i=[70,30],n=>n.appearance.items[0].paint.type='gradient',n=>n.appearance.effects=[{kind:'blur'}],n=>n.mask={},n=>n.kind.path.subpaths[0].anchors.reverse(),n=>n.kind.path.subpaths[0].anchors[1].p=[70,30]]){const n=rect();change(n);if(n.kind.path.subpaths[0].anchors[0].p[1]===60)assert.equal(plainRectangle(n,b),true);else assert.equal(plainRectangle(n,b),false);}
 const bow=rect();[bow.kind.path.subpaths[0].anchors[1],bow.kind.path.subpaths[0].anchors[2]]=[bow.kind.path.subpaths[0].anchors[2],bow.kind.path.subpaths[0].anchors[1]];assert.equal(plainRectangle(bow,b),false);
});
test('container catalogue preserves actual board identity and refuses clipped ancestors and overlapping boards',()=>{
 const n=rect(),parent={id:1,kind:{type:'layer',children:[n]}},summary={id:2,kind:'Rectangle',bounds:[10,20,80,40],ancestors:[{id:1,name:'Layer'}]},board={id:1,name:'Same',box:[0,0,600,400]};
 const read=()=>catalogue([summary],[board],[parent]);assert.equal(read()[0].boardKey,'id:1');assert.equal(read()[0].nativeKind,'ai-rectangle');assert.equal(read()[0].engine,'vectorcraft');parent.mask={};assert.deepEqual(read(),[]);delete parent.mask;
 assert.deepEqual(catalogue([summary],[board,{...board,id:2}],[parent]),[]);
 const metadata={width:600,height:400,nativeVectorRoots:[parent],containers:read(),layers:[{id:3,supported:true,boardKey:'id:1'}]},edit={layerId:2,textLayerId:3,sourceBox:[10,20,80,40],box:[10,20,100,40]};
 assert.doesNotThrow(()=>validate([structuredClone(edit)],metadata,[3]));assert.throws(()=>validate([{...edit,box:[590,20,100,40]}],metadata,[3]),/超出/);assert.throws(()=>validate([{...edit,radii:[2,2,2,2]}],metadata,[3]),/圆角/);
 for(const id of [1,2])assert.throws(()=>validate([edit],metadata,[3],{artworkHides:[{objectId:'v:'+id}]}),/同时隐藏/);
 metadata.layers[0].boardKey='id:2';assert.throws(()=>validate([edit],metadata,[3]),/同一真实画板/);
});
test('delivery rejects omission of the changed container board independently of text jobs',()=>{
 const boards=[{id:1,name:'Same',box:[0,0,600,400]},{id:2,name:'Same',box:[650,0,600,400]}],metadata={artboards:boards,layers:[],containers:[{id:8,boardKey:'id:1'}]},file={jobs:[],containerEdits:[{layerId:8}],deliveryBoards:[{name:'Same',boardKey:'id:2',boardId:2,crop:boards[1].box}]};
 assert.throws(()=>require('../services/artcraft/delivery.cjs').deliverySelection(file,metadata),/未覆盖容器/);
 file.deliveryBoards.push({name:'Same',boardKey:'id:1',boardId:1,crop:boards[0].box});assert.equal(require('../services/artcraft/delivery.cjs').deliverySelection(file,metadata).length,2);
});
test('native paint order recommends only one background sibling and never a foreground or different parent',()=>{
 const {stacking}=require('../services/artcraft/containers.cjs'),{recommendedContainer}=require('../container-fit.cjs'),shape=rect(),text={id:3,kind:{type:'text'}},parent={id:1,kind:{type:'layer',children:[shape,text]}},board={id:1,name:'Board',box:[0,0,600,400]},summary={id:2,bounds:[10,20,80,40],ancestors:[{id:1,name:'Layer'}]};
 function result(){const order=stacking([parent]),c=catalogue([summary],[board],[parent]);return recommendedContainer({width:600,height:400,containers:c},{id:3,box:[20,30,40,10],...order.get(3)});}
 assert.equal(result().recommended.id,2);parent.kind.children=[text,shape];assert.equal(result().recommended,null);
 parent.kind.children=[shape,{id:4,kind:{type:'group',children:[text]}}];assert.equal(result().recommended,null);
 parent.kind.children=[shape,{...shape,id:5},text];const order=stacking([parent]),c=catalogue([summary,{...summary,id:5}],[board],[parent]),r=recommendedContainer({width:600,height:400,containers:c},{id:3,box:[20,30,40,10],...order.get(3)});assert.equal(r.recommended,null);assert.equal(r.ambiguous,true);
});
