'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {EngineSession}=require('../services/artcraft/session.cjs');
const {ArtcraftDocument}=require('../services/artcraft/document.cjs');
for(const kind of ['photocraft','vectorcraft'])test(`${kind}: 创建混排样本→原生格式→样式映射改字→保存重开→JPG`,async()=>{
 const root=path.resolve('work/evidence/runtime');await fs.mkdir(root,{recursive:true});
 const directory=await fs.mkdtemp(path.join(root,kind+'-'));
 const executable=`D:/ArtCraft/${kind==='photocraft'?'PhotoCraft':'VectorCraft'}/${kind}-cli.exe`;
 const s=new EngineSession({kind,executable,readRoots:[directory],writeRoot:directory});
 const source=path.join(directory,kind==='photocraft'?'source.psd':'source.ai');
 try{
  await s.execute('file.new',{width:480,height:320,name:'混合样式验证'});
  const t=await s.execute(kind==='photocraft'?'type.create':'text.create',{text:'价格 ¥123.45',x:35,y:110,font:'Arial',size:26});
  const id=t.layer??t.id;
  await s.execute(kind==='photocraft'?'type.setStyle':'text.setStyle',kind==='photocraft'?{layer:id,range:[4,7],size:42}:{id,start:Buffer.byteLength('价格 ¥'),end:Buffer.byteLength('价格 ¥123'),size:42});
  if(kind==='photocraft')await s.request('doc.save',{path:source});else await s.execute('document.save',{path:source});
 }finally{s.close();}
 const doc=new ArtcraftDocument({kind,executable,directory});let output;
 try{
  const before=await doc.open(source);assert.equal(before.layers.length,1);const l=before.layers[0];
  assert.equal(l.original,'价格 ¥123.45');assert.equal(new Set(l.engineRuns.map(r=>r.style.size_pt||r.style.size)).size,2);
  await doc.replace(l.id,{original:l.original,target:'价格 ¥999.45',spans:[{text:'价格 ¥',sourceStart:0},{text:'999',sourceStart:4},{text:'.45',sourceStart:7}]});
  const after=await doc.inspect();assert.equal(after.layers[0].original,'价格 ¥999.45');
  assert.deepEqual(after.layers[0].engineRuns.map(r=>r.style.size_pt||r.style.size),l.engineRuns.map(r=>r.style.size_pt||r.style.size));
  output=path.join(directory,kind==='photocraft'?'edited.psd':'edited.ai');await doc.save(output);
  await doc.exportImage(path.join(directory,'preview.jpg'));
  await doc.verifySource();
  await fs.writeFile(path.join(directory,'before.json'),JSON.stringify(before,null,2));await fs.writeFile(path.join(directory,'after.json'),JSON.stringify(after,null,2));
 }finally{doc.close();}
 const reopen=new ArtcraftDocument({kind,executable,directory});
 try{
  const r=await reopen.open(output);assert.equal(r.layers[0].original,'价格 ¥999.45');assert.equal(new Set(r.layers[0].engineRuns.map(r=>r.style.size_pt||r.style.size)).size,2);
  const jpg=await fs.readFile(path.join(directory,'preview.jpg'));assert.equal(jpg[0],255);assert.equal(jpg[1],216);
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({kind,status:'passed-structural',source,output,sourceUnchanged:true,visualAcceptance:'pending',adobeReopen:'not-run'},null,2));
  const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),workflow=new ArtcraftWorkflow({directory:path.join(directory,'workflow')});
  const imported=await workflow.read(source);assert.equal(imported.metadata.colorMode,3);assert.equal(imported.metadata.bitsPerChannel,8);
  // Exercise the real renderer import contract, rather than a second adapter schema.
  const appSource=await fs.readFile(path.resolve('renderer/app.js'),'utf8'),code=appSource.slice(appSource.indexOf('async function parseImported('),appSource.indexOf('\nfunction render()'));
  const bundled={exports:{}};require('node:vm').runInNewContext(require('esbuild').buildSync({entryPoints:[path.resolve('renderer/extracted-container-state.js')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,{module:bundled,exports:bundled.exports,require,structuredClone});
  const parse=require('node:vm').runInNewContext(code+';parseImported',{setTimeout,structuredClone,restoreExtractedContainers:bundled.exports.restoreExtractedContainers,validateCreation:require('../native-text-objects.cjs').validateCreation,validateArtworkHides:require('../artwork-visibility.cjs').validateArtworkHides,validateMixedEdits:require('../mixed-text.cjs').validateMixedEdits});
  const parsed=await parse(imported);assert.equal(parsed.layers.length,1);assert.equal(parsed.layers[0].original,'价格 ¥123.45');
  const background=await workflow.background(source,[parsed.layers[0].id],{fingerprint:imported.fingerprint});assert.ok(background.startsWith('data:image/png;base64,'));
  const {hash}=require('../core.cjs'),target='价格 ¥888.45',layer=parsed.layers[0];
  const plan={version:1,records:[{id:'r',target,digest:hash(target)}],files:[{...parsed,jobs:[{layerId:layer.id,original:layer.original,target,recordId:'r',font:layer.font,size:layer.size,minSize:layer.size,box:layer.box}]}]};
  // The fixture intentionally has mixed sizes. VectorCraft must use its
  // approved mixed-style route rather than weakening the ordinary-text guard.
  if(kind==='vectorcraft'){
   plan.files[0].jobs=[];
   plan.files[0].mixedTextEdits=[{layerId:layer.id,original:layer.original,target,recordId:'r',sourceDigest:hash(target),part:'full',scale:1,anchor:'left',reason:'Independent mixed-style preservation fixture',spans:[{text:'价格 ¥',sourceStart:0},{text:'888',sourceStart:4},{text:'.45',sourceStart:7}]}];
  }
  const result=await require('../native-runner.cjs').runNativePlan(plan,{isArtcraft:()=>true,artcraft:p=>workflow.run(p,path.join(directory,'product-output')),illustrator:()=>assert.fail('Craft must not invoke Adobe'),photoshop:()=>assert.fail('Craft must not invoke Adobe')});
  assert.equal(result.failed,0,JSON.stringify(result));assert.equal(result.saved,1);assert.equal(result.results[0].visualAcceptance,'pending');
  for(const mode of ['hidden','clear']){
   const actions={...parsed,jobs:[],textActions:[{layerId:layer.id,original:layer.original,font:layer.font,size:layer.size,box:layer.box,mode,reason:'独立合成小样验证'}]};
   const receipts=await workflow.run({version:1,records:[],files:[actions]},path.join(directory,'product-output'));
   if(kind==='vectorcraft')assert.match(receipts[0].error,/文字对象来源已变化或不支持/);
   else assert.ok(!receipts[0].error,JSON.stringify(receipts));
   await fs.writeFile(path.join(directory,mode+'-result.json'),JSON.stringify(receipts,null,2));
  }
  await fs.writeFile(path.join(directory,'workflow-result.json'),JSON.stringify({rendererImport:'passed',background:'generated-not-visually-verified',execution:result,sourceUnchanged:await require('../photoshop-file-io.cjs').hashFile(source)===imported.fingerprint},null,2));
  console.log('Evidence:',directory);
 }finally{reopen.close();}
});
