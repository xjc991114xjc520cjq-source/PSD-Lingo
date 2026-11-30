'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{describe,validate,preflight,scaledStyle}=require('../services/artcraft/mixed-text.cjs'),{mapRuns}=require('../services/artcraft/text-runs.cjs');
function fixture(){const runs=[{text:'$A',style:{size:18,font_family:'Arial',font_style:'Regular'}},{text:'123',style:{size:40,font_family:'Arial',font_style:'Bold'}}],d=describe(runs),layer={id:1,original:'$A123',visible:true,...d,previewIssues:[],engineRuns:runs.map((r,i)=>({...r,start:i?2:0,end:i?5:2})),engineNode:{kind:{kind:{kind:'point'},xf:[1,0,0,1,400,150]}}},metadata={format:'AI',engine:'vectorcraft',layers:[layer],nativeVectorThreads:[]},edit={layerId:1,original:layer.original,target:'USD 9999',scale:1.25,anchor:'right',reason:'Approved styled price',spans:[{text:'USD ',sourceStart:0},{text:'9999',sourceStart:2}]};return {layer,metadata,edit,runs};}

test('typography permits a bounded native mixed source while retaining its identity',()=>{
 const {assertSource}=require('../services/artcraft/typography-source.cjs'),f=fixture();f.layer.font='Arial';f.layer.supported=false;
 const before=structuredClone(f.metadata),edit={layerId:1,original:f.layer.original,font:'Arial'};
 assert.equal(assertSource(f.metadata,edit),f.layer);assert.deepEqual(f.metadata,before);
 for(const changed of [{...edit,layerId:99},{...edit,font:'Other'},{...edit,original:'Other'}])assert.throws(()=>assertSource(f.metadata,changed),/原始对象/);
});

test('typography mixed eligibility rejects every existing native restriction',()=>{
 const {assertSource}=require('../services/artcraft/typography-source.cjs');
 for(const change of [f=>f.layer.visible=false,f=>f.layer.skipExport=true,f=>f.layer.issues.push('locked'),f=>f.layer.engineNode.kind.vertical=true,f=>f.layer.engineNode.kind.xf[0]=2,f=>f.metadata.nativeVectorThreads=[[1,2]],f=>f.layer.previewIssues=['unsupported'],f=>f.metadata.engine='photocraft',f=>f.layer.mixedStyleRuns=[]]){
  const f=fixture();f.layer.supported=false;f.layer.font='Arial';change(f);assert.throws(()=>assertSource(f.metadata,{layerId:1,original:f.layer.original,font:'Arial'}));
 }
});
test('mixed approved spans repeat the named source character style across source run boundaries',()=>{
 const runs=[{text:'$',style:{size:18}},{text:'A',style:{size:22}},{text:'123',style:{size:40}}],result=mapRuns('vectorcraft','$A123','USD 9999',runs,[{text:'USD ',sourceStart:0},{text:'9999',sourceStart:2}]);assert.deepEqual(result.map(r=>[r.text,r.style.size]),[['USD ',18],['9999',40]]);
});
test('mixed metadata exposes exact source ranges without treating uniform text as mixed',()=>{
 const f=fixture();assert.deepEqual(f.layer.mixedStyleRuns.map(r=>[r.from,r.to,r.size]),[[0,2,18],[2,5,40]]);assert.equal(new Set(f.layer.mixedStyleRuns.map(r=>r.signature)).size,2);assert.deepEqual(describe([{text:'one',style:{size:18}}]),{});assert.doesNotThrow(()=>validate([f.edit],f.metadata));
});
test('shared UTF16 source indices map to native Unicode character runs without splitting a surrogate',()=>{
 const runs=[{text:'😀',style:{size:18}},{text:'A',style:{size:22}},{text:'99',style:{size:40}}];
 assert.deepEqual(describe(runs).mixedStyleRuns.map(r=>[r.from,r.to]),[[0,2],[2,3],[3,5]]);
 assert.deepEqual(mapRuns('vectorcraft','😀A99','$123',runs,[{text:'$',sourceStart:0},{text:'123',sourceStart:3}]).map(r=>[r.text,r.style.size]),[['$',18],['123',40]]);
 assert.throws(()=>mapRuns('vectorcraft','😀A99','x',runs,[{text:'x',sourceStart:1}]),/代理对/);
});
test('mixed source validation retains path, transform, thread, hidden and other source restrictions',()=>{
 for(const change of [f=>f.layer.engineNode.kind.kind.kind='onpath',f=>f.layer.engineNode.kind.xf[0]=2,f=>f.layer.engineNode.kind.vertical=true,f=>f.layer.engineNode.kind.dynamicText=true,f=>f.layer.engineNode.kind.ruby=[{}],f=>f.metadata.nativeVectorThreads=[[1,2]],f=>f.layer.engineRuns[0].style.small_caps=70,f=>f.layer.previewIssues=['unsupported geometry'],f=>f.layer.issues.push('locked'),f=>f.layer.visible=false]){const f=fixture();change(f);assert.throws(()=>validate([f.edit],f.metadata),/限制/);}
 const f=fixture();assert.throws(()=>validate([f.edit],f.metadata,{jobs:[{layerId:1}]}),/同时普通改字/);assert.throws(()=>validate([f.edit],f.metadata,{textActions:[{layerId:1,mode:'clear'}]}),/同时普通改字/);assert.throws(()=>validate([{...f.edit,original:'other'}],f.metadata),/来源/);
});
test('mixed scaling changes only size, explicit leading and baseline shift in complete copied styles',()=>{
 const style={size:40,leading:48,baseline_shift:3,tracking:11,h_scale:90,v_scale:110,stroke_width:2,font_family:'Arial',font_style:'Bold',fill:{type:'solid',color:{model:'rgb',r:1,g:0,b:0}},features:['-liga']},original=structuredClone(style),scaled=scaledStyle(style,1.25);assert.deepEqual(scaled,{...style,size:50,leading:60,baseline_shift:3.75});assert.deepEqual(style,original);scaled.fill.color.r=0;assert.equal(style.fill.color.r,1);assert.equal(scaledStyle({size:18},.75).leading,undefined);for(const scale of [0,.09,11,NaN])assert.throws(()=>scaledStyle(style,scale),/比例/);
});
test('mixed preflight resolves every original face and rejects unavailable fonts before edits',async()=>{
 const f=fixture(),calls=[];await preflight({resolveFont:async name=>calls.push(name)},[f.edit],f.metadata);assert.deepEqual(calls,['Arial · Regular','Arial · Bold']);await assert.rejects(preflight({resolveFont:async name=>{if(name.endsWith('Bold'))throw Error('missing font')}},[f.edit],f.metadata),/missing font/);
});
test('ordinary jobs cannot bypass mixed validation by attaching a spans property',async()=>{
 const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),f=fixture(),workflow=new ArtcraftWorkflow({directory:'unused'});
 for(const spans of [f.edit.spans,[],null])await assert.rejects(workflow.preflightEdits({}, {jobs:[{...f.edit,spans}],mixedTextEdits:[]},f.metadata),/普通改字计划不能携带/);
});
