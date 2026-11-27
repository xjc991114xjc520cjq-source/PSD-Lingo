'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{liveRectangle,catalogue}=require('../services/artcraft/photo-containers.cjs');
function fixture(){const node={id:2,name:'Background',kind:'Shape',visible:true,opacity:1,fill:1,blend:'Normal',ancestors:[],stackIndex:1},shape={layer:2,kind:'rect',fill:'#1144cc',stroke:null,live:{kind:'rect',rect:[10,20,80,40],radii:[0,0,0,0]},path:{fillRule:'nonzero',inverted:false,subpaths:[{closed:true,op:'combine',knots:[[10,20],[90,20],[90,60],[10,60]].map(p=>({anchor:p,in:p,out:p,smooth:false}))}]}},board={boardKey:'canvas',name:'Canvas',box:[0,0,600,400]};return {node,shape,board};}
test('Photo live rectangle requires the actual path to agree with its editable native geometry',()=>{
 const {shape}=fixture();assert.equal(liveRectangle(shape),true);
 for(const change of [s=>s.path.subpaths[0].knots[0].in=[8,20],s=>s.path.inverted=true,s=>s.path.subpaths[0].op='subtract',s=>s.live.rect[2]=90,s=>s.stroke={width:1},s=>s.fill={gradient:[]},s=>delete s.path]){const copy=structuredClone(shape);change(copy);assert.equal(liveRectangle(copy),false);}
});
test('Photo catalogue rejects clipping bases, masks, locked ancestors and ambiguous boards',()=>{
 const {node,shape,board}=fixture();assert.equal(catalogue([node],[board],[shape])[0].boardKey,'canvas');
 for(const patch of [{hasMask:true},{hasVectorMask:true},{locks:{position:true}},{effects:{items:[{}]}},{opacity:.5},{advancedBlending:{}},{blend:'Multiply'}])assert.deepEqual(catalogue([{...node,...patch}],[board],[shape]),[]);
 assert.deepEqual(catalogue([{id:3,clipped:true,ancestors:[],stackIndex:0},node],[board],[shape]),[]);
 assert.deepEqual(catalogue([node],[board,{...board,boardKey:'another'}],[shape]),[]);
 assert.deepEqual(catalogue([{...node,ancestors:[{...node,id:1,locked:true}]}],[board],[shape]),[]);
});
