'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {overviewGeometry}=require('../services/artcraft/overview.cjs');
test('画板合成保留原坐标和空白，不接受需要坐标变换、叠放或过量内存的布局',()=>{
 const metadata={width:160,height:100,artboards:[{id:1,box:[0,0,160,100]},{id:2,box:[210,30,120,80]}]};
 assert.deepEqual(overviewGeometry(metadata),{width:330,height:110});
 for(const [box,message]of [[[-10,0,120,80],/负坐标/],[[210.5,0,120,80],/非整数/],[[150,0,120,80],/重叠/],[[0,0,0,80],/边界/],[[1000000,0,120,80],/上限/]])assert.throws(()=>overviewGeometry({...metadata,artboards:[metadata.artboards[0],{id:2,box}]}),message);
 assert.deepEqual(overviewGeometry({...metadata,artboards:[metadata.artboards[0],{id:2,box:[160,0,120,80]}]}),{width:280,height:100});
});
