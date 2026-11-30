'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareDeletion,retainedBoards,verifyThreads}=require('../services/artcraft/vector-template-delete.cjs');
function fixture(){
 const artboards=[1,2,3].map((id,i)=>({id,name:'Same',box:[i*100,0,90,90],nativePath:[i]}));
 const leaf=(id,x)=>({id,kind:{type:'path'},bounds:[x,10,20,20],visible:false,locked:true});
 const children=[leaf(10,10),leaf(20,110),leaf(30,210)];
 return {artboards,nativeVectorRoots:[{id:1,kind:{type:'layer',children}}],raw:{layers:[{id:1,children:children.map(n=>({...n}))}]},nativeVectorThreads:[]};
}
function plan(m,ids=[1]){return {deleteBoardIds:ids,productTemplate:{deletedBoards:m.artboards.filter(b=>ids.includes(b.id)).map(b=>({boardId:b.id,name:b.name,box:b.box,nativePath:b.nativePath,reason:'Approved removal'})),requests:[]}};}
test('Vector deletion removes owned hidden locked objects while retaining layer containers',()=>{
 const m=fixture(),before=JSON.stringify(m),r=prepareDeletion(m,plan(m));assert.deepEqual(r.ids,[10]);assert.deepEqual([...r.removed],[10]);assert.deepEqual(r.indices,[0]);assert.equal(JSON.stringify(m),before);
 assert.deepEqual(prepareDeletion(m,plan(m,[])).ids,[]);
});
test('Vector deletion traverses plain spanning groups but rejects indivisible shared geometry',()=>{
 const m=fixture(),children=m.nativeVectorRoots[0].kind.children;
 m.nativeVectorRoots[0].kind.children=[{id:40,kind:{type:'group',children}}];m.raw.layers[0].children=[{id:40,bounds:[10,10,220,20],children:m.raw.layers[0].children}];
 assert.deepEqual(prepareDeletion(m,plan(m)).ids,[10]);
 for(const change of [{kind:{type:'group',children,clip:true}},{kind:{type:'compound',children}},{mask:{id:99}}]){const copy=structuredClone(m);Object.assign(copy.nativeVectorRoots[0].kind.children[0],change);assert.throws(()=>prepareDeletion(copy,plan(copy)),/跨板|不明确/);}
 const crossing=fixture();crossing.raw.layers[0].children[0].bounds=[80,10,40,20];assert.throws(()=>prepareDeletion(crossing,plan(crossing)),/跨板|不明确/);
});
test('Vector deletion joins guide list by sorted native IDs with sparse native owners',()=>{
 const m=fixture(),root=m.nativeVectorRoots[0];
 root.kind.children.push({id:90,kind:{type:'rulerguide',vertical:true,pos:110,artboard:700}},{id:50,kind:{type:'rulerguide',vertical:true,pos:10,artboard:300}},{id:70,kind:{type:'rulerguide',vertical:false,pos:30}});
 const guides=[{index:0,layer:1,vertical:true,pos:10,artboard:0},{index:1,layer:1,vertical:false,pos:30},{index:2,layer:1,vertical:true,pos:110,artboard:1}];
 const r=prepareDeletion(m,plan(m),guides);assert.deepEqual([...r.removed],[10,50]);assert(!r.removed.has(70));assert(!r.removed.has(90));
 assert.throws(()=>prepareDeletion(m,plan(m),guides.slice(1)),/目录不完整/);
 const bad=structuredClone(guides);bad[0].layer=99;assert.throws(()=>prepareDeletion(m,plan(m),bad),/身份失效/);
});
test('Vector deletion rejects partial text threads and verifies remaining thread identity',()=>{
 const m=fixture();m.nativeVectorThreads=[[10,20],[30]];assert.throws(()=>prepareDeletion(m,plan(m)),/截断/);
 const r=prepareDeletion(m,plan(m,[1,2]));verifyThreads(m,{nativeVectorThreads:[[30]]},r.removed);assert.throws(()=>verifyThreads(m,{nativeVectorThreads:[[31]]},r.removed),/文字线程/);
});
test('Vector deletion checks approval identity and rejects deleted template requests',()=>{
 const m=fixture();for(const modify of [p=>p.deleteBoardIds.push(1),p=>p.productTemplate.deletedBoards[0].reason='',p=>p.productTemplate.deletedBoards[0].box=[1,0,90,90],p=>p.productTemplate.deletedBoards[0].nativePath=[99],p=>p.productTemplate.requests.push({boardId:1})]){const p=plan(m);modify(p);assert.throws(()=>prepareDeletion(m,p));}
 assert.throws(()=>prepareDeletion(m,plan(m,[1,2,3])),/批准依据/);
});
test('Vector deletion maps same-name boards after reindex and rejects reordered or drifted output',()=>{
 const m=fixture(),after={artboards:m.artboards.slice(1).map((b,i)=>({...b,id:i+1}))},r=retainedBoards(m,after,[1]);assert.equal(r.get(2).id,1);assert.equal(r.get(3).id,2);
 assert.throws(()=>retainedBoards(m,{artboards:[...after.artboards].reverse()},[1]),/顺序/);
 const drift=structuredClone(after);drift.artboards[0].box[0]++;assert.throws(()=>retainedBoards(m,drift,[1]),/范围/);assert.throws(()=>retainedBoards(m,{artboards:[]},[1]),/数量/);
});
