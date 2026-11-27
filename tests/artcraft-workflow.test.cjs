const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {BackendSettings}=require('../services/artcraft/settings.cjs');
test('制作引擎默认Adobe，选择可跨进程保存，坏输入不能替换有效选择',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'craft-settings-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const settings=new BackendSettings(directory);assert.equal((await settings.get()).backend,'adobe');
 await settings.save({backend:'artcraft'});assert.equal((await new BackendSettings(directory).get()).backend,'artcraft');
 await assert.rejects(settings.save({backend:'unknown'}),/请选择/);assert.equal((await settings.get()).backend,'artcraft');
 await settings.save({backend:'adobe'});assert.equal((await settings.get()).backend,'adobe');
});
test('四后端同时分流且保留源顺序，Craft失败不改写Adobe结果',async()=>{
 const files=[{name:'Photo',path:'photo.psd',backend:'artcraft'},{name:'AI',path:'ai.ai'},{name:'Vector',path:'vector.ai',backend:'artcraft'},{name:'PS',path:'ps.psd'}],calls=[];
 const run=kind=>async p=>{calls.push([kind,...p.files.map(f=>f.name)]);return p.files.map(f=>({file:f.name,...(kind==='craft'?{error:'expected fixture failure'}:{output:f.name})}));};
 const result=await require('../native-runner.cjs').runNativePlan({files},{isArtcraft:f=>f.backend==='artcraft',artcraft:run('craft'),illustrator:run('ai'),photoshop:run('ps')});
 assert.deepEqual(calls,[['craft','Photo','Vector'],['ai','AI'],['ps','PS']]);assert.deepEqual(result.results.map(r=>r.file),files.map(f=>f.name));assert.equal(result.saved,2);assert.equal(result.failed,2);
});
test('保存重开核对会拒绝样式或层级丢失，容忍有限浮点序列化误差',()=>{
 const {assertSnapshot}=require('../services/artcraft/snapshot.cjs');
 assert.doesNotThrow(()=>assertSnapshot({box:[10.001],layers:[{font:'Arial'}]},{box:[10],layers:[{font:'Arial'}]}));
 assert.throws(()=>assertSnapshot({runs:[{font:'Arial'}]},{runs:[{font:'Fallback'}]}),/结构、样式或位置变化/);
 assert.throws(()=>assertSnapshot({tree:[{id:1}]},{tree:[]}),/结构、样式或位置变化/);
});
