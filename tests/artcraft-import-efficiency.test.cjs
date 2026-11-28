'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
const {ArtcraftDocument}=require('../services/artcraft/document.cjs');
const {hashFile}=require('../photoshop-file-io.cjs');
async function fixture(t,kind,{mutate=false,fail=false}={}){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'craft-import-efficient-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const source=path.join(directory,kind==='photocraft'?'source.psb':'source.ai');await fs.writeFile(source,'original');
 const counts={inspect:0,verify:0,exports:0,closed:0},metadata={width:3,height:1,bitsPerChannel:8,colorMode:3,format:kind==='photocraft'?'PSB':'AI',artboards:[{id:1,name:'Same',box:[0,0,1,1]},{id:2,name:'Same',box:[2,0,1,1]}]};
 const doc={kind,directory,source,exportWarnings:[],async open(){this.sourceHash=await hashFile(source);return this.inspect();},async inspect(){counts.inspect++;return metadata;},async verifySource(){counts.verify++;return ArtcraftDocument.prototype.verifySource.call(this);},exportBoards:ArtcraftDocument.prototype.exportBoards,exportInspectedBoards:ArtcraftDocument.prototype.exportInspectedBoards,close(){counts.closed++;},session:{async request(_method,args){counts.exports++;if(fail)throw Error('render failed');const output=path.join(args.dir,args.artboards[0]+'.png');await fs.writeFile(output,'png');return {files:[output]};}},async exportImage(output){counts.exports++;if(fail)throw Error('render failed');await fs.writeFile(output,'png');}};
 const pixel=()=>({isEmpty:()=>false,getSize:()=>({width:1,height:1}),toBitmap:()=>Buffer.from([0,0,0,255])});
 const nativeImage={createFromBuffer:pixel,createFromBitmap(){return {isEmpty:()=>false,toDataURL(){return 'data:image/png;base64,png';}};}};
 const workflow=new ArtcraftWorkflow({directory,nativeImage});workflow.document=async()=>doc;
 if(mutate){const exportImages=doc.exportInspectedBoards;doc.exportInspectedBoards=async function(...args){const result=await exportImages.apply(this,args);await fs.writeFile(source,'changed');return result;};}
 return {workflow,doc,source,counts,metadata};
}
for(const kind of ['photocraft','vectorcraft']){
 test(kind+' read-only import scans once and verifies source after overview, ordinary export still rescans and verifies',async t=>{
  const f=await fixture(t,kind),result=await f.workflow.read(f.source,{kind});assert.ok(result.preview);assert.deepEqual(f.counts,{inspect:1,verify:1,exports:2,closed:1});assert.equal(result.fingerprint,await hashFile(f.source));
  await f.doc.exportBoards(path.join(f.doc.directory,'delivery'),{format:'png'});assert.deepEqual(f.counts,{inspect:2,verify:2,exports:4,closed:1});
 });
 test(kind+' import refuses source drift and always closes failed preview',async t=>{
  const f=await fixture(t,kind,{mutate:true});await assert.rejects(f.workflow.read(f.source,{kind}),/原稿在处理期间发生变化/);assert.equal(f.counts.verify,1);assert.equal(f.counts.closed,1);
  const failed=await fixture(t,kind,{fail:true});await assert.rejects(failed.workflow.read(failed.source,{kind}),/render failed/);assert.equal(failed.counts.closed,1);
 });
 test(kind+' metadata-only import has no preview exports and still checks source',async t=>{
  const f=await fixture(t,kind),result=await f.workflow.read(f.source,{kind,preview:false});assert.equal(result.preview,undefined);assert.deepEqual(f.counts,{inspect:1,verify:1,exports:0,closed:1});
 });
}
