'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {overviewGeometry,previewGeometry}=require('../services/artcraft/overview.cjs');
test('画板几何保留原坐标和空白，拒绝非法边界与叠放，大总览不再按面积拒绝',()=>{
 const metadata={width:160,height:100,artboards:[{id:1,box:[0,0,160,100]},{id:2,box:[210,30,120,80]}]};
 assert.deepEqual(overviewGeometry(metadata),{width:330,height:110});
 for(const [box,message]of [[[-10,0,120,80],/负坐标/],[[210.5,0,120,80],/非整数/],[[150,0,120,80],/重叠/],[[0,0,0,80],/边界/]])assert.throws(()=>overviewGeometry({...metadata,artboards:[metadata.artboards[0],{id:2,box}]}),message);
 assert.deepEqual(overviewGeometry({...metadata,artboards:[metadata.artboards[0],{id:2,box:[1000000,0,120,80]}]}),{width:1000120,height:100});
 assert.deepEqual(overviewGeometry({...metadata,artboards:[metadata.artboards[0],{id:2,box:[160,0,120,80]}]}),{width:280,height:100});
});
test('总览显示缩略图限制内存与最长边，不修改原文档几何',()=>{
 for(const geometry of [{width:50000,height:40000},{width:1000120,height:100},{width:330,height:110},{width:5000,height:5000}]){
  const original={...geometry},p=previewGeometry(geometry);assert.ok(p.width*p.height<=16000000);assert.ok(Math.max(p.width,p.height)<=4096);assert.deepEqual(geometry,original);
 }
 assert.deepEqual(previewGeometry({width:330,height:110}),{width:330,height:110});
});
