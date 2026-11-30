'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {inventory,createInventoryReader}=require('../services/artcraft/template-inventory.cjs');
function fixture(){
 const smart={id:1,name:'Embedded',kind:'SmartObject',bounds:[0,0,100,80],smartSource:{kind:'embedded'},smartPlacement:{transform:[1,0,0,1,0,0]}},text={id:11,name:'Price',kind:'Type',bounds:[1,2,20,10]};
 const meta=(nodes,layers=[])=>({engine:'photocraft',format:'PSB',width:100,height:80,bitsPerChannel:8,colorMode:3,layers,raw:{layers:nodes,psdExportLayerIds:nodes.map(n=>({id:n.id,psdId:n.id+100}))}});
 const root=meta([smart]),child=meta([text],[{id:11,original:'$99',engineRuns:[{start:0,end:3,style:{font_family:'Arial',size_pt:12}}]}]);let active=root;
 const counts={root:0,child:0,open:0,verify:0,close:0};const doc={warnings:[],addWarnings(){},async open(){counts.open++;return this.inspect();},async inspect(){counts[active===root?'root':'child']++;return structuredClone(active);},async verifySource(){counts.verify++;},close(){counts.close++;},session:{async execute(command){if(command==='layer.list')return {layers:active.raw.layers.map(n=>({id:n.id,bounds:n.bounds}))};assert.equal(command,'layer.smartObjects.editContents');active=child;return {};},async request(command){assert.equal(command,'doc.close');active=root;}}};
 return {root,doc,counts};
}
test('template reader scans root once and each embedded document once with its own text, geometry and IDs',async()=>{
 const f=fixture(),reader=createInventoryReader({workflow:{document:async()=>f.doc}}),value=await reader('source.psb',{deep:true});
 assert.deepEqual(f.counts,{root:1,child:1,open:1,verify:1,close:1});const text=value.objects.find(o=>o.original==='$99');assert.deepEqual(text.localBox,[1,2,20,10]);assert.equal(text.persistentLayerId,111);assert.equal(text.steps.length,2);assert.deepEqual(value.issues,[]);
});
test('direct inventory still obtains a fresh root snapshot; shallow scan never opens children',async()=>{
 const f=fixture(),value=await inventory(f.doc,{deep:false});assert.equal(value.objects.length,1);assert.equal(f.counts.root,1);assert.equal(f.counts.child,0);
});
test('template reader retains final source validation and closes on drift',async()=>{
 const f=fixture();f.doc.verifySource=async()=>{throw Error('原稿在处理期间发生变化');};await assert.rejects(createInventoryReader({workflow:{document:async()=>f.doc}})('source.psb',{deep:true}),/原稿在处理/);assert.equal(f.counts.close,1);
});
test('unsafe embedded placements and invalid selected board IDs remain refused',async()=>{
 const f=fixture();delete f.root.raw.layers[0].smartPlacement;const result=await inventory(f.doc,{deep:true});assert.equal(result.issues.length,1);assert.match(result.issues[0].error,/变换/);await assert.rejects(inventory(f.doc,{boardIds:[999]}),/身份无效/);
});
