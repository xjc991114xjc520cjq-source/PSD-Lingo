'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {catalogue,pureVector,nativeNodes}=require('../services/artcraft/artwork.cjs');
const path=id=>({id,kind:{type:'path',path:{subpaths:[{closed:true,anchors:[{p:[1,2]}]}]}},appearance:{items:[{kind:'fill',paint:{type:'solid'}}]}});
const group=()=>({id:8,kind:{type:'group',children:[path(9),path(10)]}});
test('bounded outline candidates reject raster, open paths, strokes, clipping, masks and excessive trees',()=>{
 assert.equal(pureVector(group()),2);
 for(const mutate of [g=>g.kind.children[0].kind.type='image',g=>g.kind.children[0].kind.path.subpaths[0].closed=false,g=>g.kind.children[0].appearance.items.push({kind:'stroke',paint:{type:'solid'}}),g=>g.kind.clip=true,g=>g.mask={},g=>g.kind.children[0].kind.path.subpaths[0].anchors=Array(12001).fill({p:[1,2]}),g=>g.kind.children=Array.from({length:601},(_,i)=>path(i+20))]){const g=group();mutate(g);assert.equal(pureVector(g),0);}
});
test('catalogue preserves board identity and changes identity when native geometry changes',()=>{
 const g=group(),layer={id:1,kind:{type:'layer',children:[g]}},board={id:2,name:'Same',box:[0,0,600,400]},summary={id:8,kind:'Group',name:'Outline',bounds:[20,30,40,20],ancestors:[{id:1,kind:'Layer'}]};
 const read=()=>catalogue([summary],[board],[layer]);const first=read()[0];assert.equal(first.boardKey,'id:2');assert.equal(first.objectId,'g:8');assert.equal(first.paths,2);
 g.kind.children[0].kind.path.subpaths[0].anchors[0].p[0]=3;assert.notEqual(read()[0].sourceIdentity,first.sourceIdentity);
 layer.kind.clip=true;assert.deepEqual(read(),[]);layer.kind.clip=false;summary.ancestors[0].locked=true;assert.deepEqual(read(),[]);
});
test('overlapping boards, large product groups and duplicate native identities are refused',()=>{
 const g=group(),summary={id:8,kind:'Group',bounds:[10,20,40,20],ancestors:[]},board={id:1,name:'Same',box:[0,0,600,400]};assert.deepEqual(catalogue([summary],[board,{...board,id:2}],[g]),[]);summary.bounds=[0,0,600,300];assert.deepEqual(catalogue([summary],[board],[g]),[]);assert.throws(()=>nativeNodes([g,g]),/身份/);
});
