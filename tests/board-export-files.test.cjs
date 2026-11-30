const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {boardFiles,nativeJpegNames}=require('../board-export-files.cjs');
test('JPG names preserve source names and board identity with deterministic collision protection',()=>{
 const boards=[{id:7,name:'F1V2京东-拼多多',box:[0,0,100,100]},{id:9,name:'Same'},{id:10,name:'Same'},{id:11,name:'same'},{id:12,name:'Same-2'},{id:13,name:'A/B'},{id:14,name:'A:B'},{id:15,name:'CON'},{id:16,name:'...'}];
 const named=boardFiles(boards);
 assert.deepEqual(named.map(b=>b.file),['F1V2京东-拼多多.jpg','Same.jpg','Same-2.jpg','same-3.jpg','Same-2-2.jpg','A_B.jpg','A_B-2.jpg','SKU-CON.jpg','SKU-9.jpg']);
 assert.deepEqual(named.map(({file,...b})=>b),boards);
 assert.equal(boards[0].file,undefined);
 const ctx=vm.createContext({});vm.runInContext(nativeJpegNames,ctx);
 assert.deepEqual(Array.from(ctx.deliveryJpegNames(JSON.parse(JSON.stringify(boards)))),named.map(b=>b.file));
});
test('sanitized and long names cannot overwrite another selected board or escape the JPG directory',()=>{
 const named=boardFiles([{name:'../outside'},{name:'x'.repeat(180)},{name:'x'.repeat(180)},{name:'trailing. '},{name:'nul.txt'},{name:'__proto__'}]);
 assert.equal(new Set(named.map(b=>b.file.toLowerCase())).size,named.length);
 assert.ok(named.every(b=>!/[<>:"/\\|?*\x00-\x1f]/.test(b.file)));
 assert.equal(named[1].file,'x'.repeat(120)+'.jpg');
 assert.equal(named[4].file,'SKU-nul.txt.jpg');
});
