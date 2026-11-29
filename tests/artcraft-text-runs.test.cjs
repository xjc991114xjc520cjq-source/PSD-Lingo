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

test('writing into an empty native text object keeps its insertion style and still rejects missing style evidence',()=>{
 const style={font_family:'Arial',font_style:'Bold',size:27,tracking:31};
 const runs=mapRuns('vectorcraft','','Restored',[{text:'',style}]);
 assert.equal(runs.length,1);assert.equal(runs[0].text,'Restored');assert.deepEqual(runs[0].style,style);
 assert.throws(()=>mapRuns('vectorcraft','','Restored',[]),/无法定位完整原字符样式/);
});

test('empty Vector range reads its proven native insertion style and rejects absent or ambiguous evidence',async()=>{
 const {ArtcraftDocument}=require('../services/artcraft/document.cjs'),style={font_family:'Arial',font_style:'Bold',size:27};
 for(const runs of [[{text:'',style}],[],[{text:'x',style}],[{text:'',style},{text:'',style}]]){
  const calls=[],doc={kind:'vectorcraft',session:{execute:async(method,args)=>{calls.push([method,args]);return method==='text.getRange'?{text:'',runs:[],length:0}:{kind:{runs}};}}};
  if(runs.length===1&&runs[0].text===''){const result=await ArtcraftDocument.prototype.text.call(doc,7);assert.deepEqual(result.runs,[{text:'',style}]);assert.notEqual(result.runs,runs);assert.deepEqual(calls.map(c=>c[1]),[{id:7},{id:7}]);}
  else await assert.rejects(ArtcraftDocument.prototype.text.call(doc,7),/缺少原生插入样式/);
 }
});

test('long mixed Unicode mapping serializes each style once without dropping runs or characters',()=>{
 const normal={font_family:'Arial',size:20,features:[{tag:'liga',value:0}]},bold={font_family:'Arial',font_style:'Bold',size:40};
 const original='😀'.repeat(1000)+'12345',target='😀'.repeat(1000)+'99999',runs=[{text:'😀'.repeat(1000),style:normal},{text:'12345',style:bold}];
 const stringify=JSON.stringify;let serializations=0;JSON.stringify=function(value,...args){if(value===normal||value===bold)serializations++;return stringify(value,...args);};
 let mapped;try{mapped=mapRuns('vectorcraft',original,target,runs);}finally{JSON.stringify=stringify;}
 assert.equal(serializations,2);assert.equal(mapped.map(r=>r.text).join(''),target);assert.deepEqual(mapped.map(r=>[r.start,r.end,r.style]),[[0,1000,normal],[1000,1005,bold]]);
});
test('replace uses one original text/style snapshot and retains independent post-write validation',async()=>{
 const {ArtcraftDocument}=require('../services/artcraft/document.cjs');
 for(const invalid of [false,true]){let reads=0,written=false;const calls=[],style={font_family:'Arial',size:20};
  const doc={kind:'vectorcraft',text:async()=>{reads++;return {text:written?(invalid?'wrong':'New 😀'):'Old 😀',runs:[{text:written?'New 😀':'Old 😀',style}]};},addWarnings(){},session:{execute:async(command,args)=>{calls.push([command,args]);written=true;return {};}}};
  const run=ArtcraftDocument.prototype.replace.call(doc,1,{original:'Old 😀',target:'New 😀'});
  if(invalid)await assert.rejects(run,/写入后文字核对失败/);else await run;
  assert.equal(reads,2);assert.equal(calls.length,1);assert.equal(calls[0][0],'text.editRange');
 }
});
