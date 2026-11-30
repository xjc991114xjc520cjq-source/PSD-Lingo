const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createRequire}=require('node:module');
test('Mac Illustrator dispatch keeps Unicode task scripts and bypasses Windows short-path staging',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mac-ai-route-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const directory=path.join(root,...Array(10).fill('中文 空格-abcdefghijklmnop')),file=path.resolve('illustrator.cjs'),localRequire=createRequire(file),module={exports:{}};let calls=0;
 const load=id=>id==='node:process'?{platform:'darwin'}:id==='./illustrator-script-path.cjs'?assert.fail('Mac must not use the Windows bridge staging rule'):id==='./services/macos-adobe.cjs'?{runMacAdobeScript:async(host,jsx)=>{calls++;assert.equal(host,'illustrator');assert.equal(jsx,path.join(directory,'illustrator.jsx'));assert(jsx.length>240);assert.equal(await fs.readFile(jsx,'utf8'),'\uFEFF// bounded native fixture');return {dispatched:true};}}:localRequire(id);
 vm.runInNewContext(await fs.readFile(file,'utf8'),{module,exports:module.exports,require:load,__dirname:path.dirname(file),Buffer,console,setTimeout,clearTimeout},{filename:file});
 assert.deepEqual(JSON.parse(JSON.stringify(await module.exports.executeScript(directory,'// bounded native fixture'))),{dispatched:true});assert.equal(calls,1);
});
