const test=require('node:test'),assert=require('node:assert/strict');
const {mapRuns}=require('../services/artcraft/text-runs.cjs');
const {byteOffset,characterOffset}=require('../services/artcraft/document.cjs');
test('Unicode 索引：中文/补充平面字符不切开代理对',()=>{
 assert.equal(byteOffset('中😀A',3),7);assert.equal(characterOffset('中😀A',3),2);
 assert.throws(()=>byteOffset('中😀A',2),/完整字符/);
});
test('改整数时保留货币、小数和不同字号',()=>{
 const runs=[{text:'价¥',style:{size:20}},{text:'123',style:{size:50}},{text:'.45',style:{size:15}}];
 const mapped=mapRuns('vectorcraft','价¥123.45','价¥9999.45',runs,[{text:'价¥',sourceStart:0},{text:'9999',sourceStart:2},{text:'.45',sourceStart:5}]);
 assert.deepEqual(mapped.map(r=>[r.text,r.style.size]),[['价¥',20],['9999',50],['.45',15]]);
});
test('未授权的映射文字和代理对起点被拒绝',()=>{
 assert.throws(()=>mapRuns('vectorcraft','😀abc','x',[{text:'😀abc',style:{size:12}}],[{text:'x',sourceStart:1}]),/代理对/);
 assert.throws(()=>mapRuns('vectorcraft','abc','x',[],[{text:'y',sourceStart:0}]),/目标不一致/);
});
