'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{planAppearance}=require('../services/artcraft/recipe-path-paints.cjs');
test('recipe gradient translation preserves stops, focal, stroke and input data',()=>{
 const node={appearance:{items:[{kind:'stroke',width:3,paint:{type:'gradient',angle:0,gradient:{kind:'Radial',stops:[{offset:.3,opacity:.7,color:{model:'rgb',r:1,g:0,b:0}}]},geom:{start:{x:20,y:30},end:{x:60,y:30},aspect:.8,focal:{x:25,y:35}}}}]}},before=structuredClone(node);
 const p=planAppearance(node,[10,-20,110,-70],[40,-60,140,-110]);
 assert.deepEqual(node,before);assert.deepEqual(p.appearance.items[0].paint.geom,{start:{x:50,y:70},end:{x:90,y:70},aspect:.8,focal:{x:55,y:75}});assert.deepEqual(p.appearance.items[0].paint.gradient,before.appearance.items[0].paint.gradient);assert.equal(p.appearance.items[0].width,3);assert.equal(p.updates[0].stroke,true);
});
test('recipe auto-fit uses original bounds and refuses unsupported or zero gradients',()=>{
 const node={appearance:{items:[{kind:'fill',paint:{type:'gradient',angle:0,gradient:{kind:'Linear',stops:[]}}}]}};
 const p=planAppearance(node,[0,0,100,-50],[20,-10,220,-110]);assert.deepEqual(p.appearance.items[0].paint.geom,{start:{x:20,y:60},end:{x:220,y:60},aspect:1});
 node.appearance.items[0].paint.gradient.kind='Freeform';assert.throws(()=>planAppearance(node,[0,0,100,-50],[0,0,200,-100]),/渐变类型/);
 node.appearance.items[0].paint.gradient.kind='Linear';node.appearance.items[0].paint.geom={start:[0,0],end:[0,0]};assert.throws(()=>planAppearance(node,[0,0,100,-50],[0,0,200,-100]),/长度/);
});
