'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {placement,multiply,mappedBox,assertFrames}=require('../services/artcraft/native-text.cjs');
test('nested text uses actual affine and projective placements and refuses unavailable or singular geometry',()=>{
 const outer=placement({transform:[2,0,0,3,40,60],warp:null,perspective:null}),inner=placement({transform:[1,0,0,1,5,7],warp:null,perspective:null});
 assert.deepEqual(mappedBox([10,20,30,40],multiply(outer,inner)),[70,141,60,120]);
 const perspective=placement({transform:[1,0,0,1,0,0],perspective:[1,0,0,0,1,0,.01,0,1]});assert.deepEqual(mappedBox([0,0,100,100],perspective),[0,0,50,100]);
 assert.throws(()=>placement(),/缺少实际变换/);assert.throws(()=>placement({transform:[1,0,0,0,0,0]}),/不可逆/);assert.throws(()=>placement({transform:[1,0,0,1,0,0],warp:{style:'Arc'}}),/Warp/);assert.throws(()=>mappedBox([0,0,10,10],[1,0,0,0,1,0,1,0,-1]),/投影/);
});
test('each intermediate smart canvas constrains nested glyphs even when root board would contain them',()=>{
 const identity=[1,0,0,0,1,0,0,0,1],frames=[{canvas:[0,0,20,20],matrix:identity},{canvas:[0,0,100,100],matrix:identity}];
 assert.deepEqual(assertFrames([1,2,3,4],frames),[1,2,3,4]);assert.throws(()=>assertFrames([30,30,10,10],frames),/中间智能对象画布/);
});
test('native text scan routing retains both providers and refuses unknown Craft scan without Adobe fallback',()=>{
 const calls=[],provider=name=>({capture:ids=>({schema:1,engine:name,scans:ids.includes(name)?[[name,{}]]:[]}),restore:v=>calls.push([name,'restore',v]),inspect:v=>calls.push([name,'inspect',v]),run:v=>calls.push([name,'run',v])}),adobe=provider('adobe'),craft=provider('craft'),router=require('../services/artcraft/native-text-router.cjs').nativeTextRouter(adobe,craft);
 router.inspect({metadata:{backend:'artcraft'}});router.inspect({metadata:{backend:'adobe'}});router.run({plan:{nativeTextScanId:'craft-native:expired'}});router.run({plan:{nativeTextScanId:'adobe'}});assert.deepEqual(calls.map(c=>c.slice(0,2)),[['craft','inspect'],['adobe','inspect'],['craft','run'],['adobe','run']]);
 const capture=router.capture(['adobe','craft']);assert.equal(capture.schema,2);router.restore(capture);router.restore({schema:1,scans:[]});assert.deepEqual(calls.slice(4).map(c=>c.slice(0,2)),[['adobe','restore'],['craft','restore'],['adobe','restore']]);
});
