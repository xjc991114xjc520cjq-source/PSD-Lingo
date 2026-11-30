'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {exportOverview}=require('../services/artcraft/overview.cjs');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
app.whenReady().then(async()=>{
 const directory=path.resolve('work/evidence/large-overview-'+Date.now());await fs.mkdir(directory,{recursive:true});
 // Real Electron bitmap composition, both backend receipt contracts, no full-canvas allocation.
 const boards=[{id:1,name:'Same',box:[0,0,100,100]},{id:2,name:'Same',box:[20000,0,100,100]}];
 const outputs=[];for(let i=0;i<2;i++){const pixels=Buffer.alloc(100*100*4);for(let j=0;j<pixels.length;j+=4){pixels[j+(i===0?2:0)]=255;pixels[j+3]=255;}const file=path.join(directory,i+'.png');await fs.writeFile(file,nativeImage.createFromBitmap(pixels,{width:100,height:100}).toPNG());outputs.push({...boards[i],path:file});}
 const metadata={width:20100,height:1000,artboards:boards},before=JSON.stringify(metadata);
 for(const kind of ['photocraft','vectorcraft']){
  const doc={kind,directory:path.join(directory,kind),exportWarnings:[],exportBoards:async()=>outputs};
  const r=await exportOverview(doc,metadata,nativeImage),image=nativeImage.createFromDataURL(r.image),size=image.getSize();assert.equal(r.width,20100);assert.equal(r.height,1000);assert.ok(size.width<=4096);assert.equal(JSON.stringify(metadata),before);
  const pixels=image.toBitmap(),at=(x,y)=>Array.from(pixels.subarray((y*size.width+x)*4,(y*size.width+x)*4+4));assert.deepEqual(at(5,5),[0,0,255,255]);assert.deepEqual(at(size.width-5,5),[255,0,0,255]);assert.equal(at(Math.floor(size.width/2),5)[3],0);await fs.writeFile(path.join(directory,kind+'.png'),image.toPNG());
 }
 const workflow=new ArtcraftWorkflow({directory:path.join(directory,'native'),nativeImage}),source=path.join(directory,'source.ai');
 const importPasses=[];
 async function readMeasured(file){
  const create=workflow.document.bind(workflow),counts={inspect:0,verify:0};
  workflow.document=async(...args)=>{const doc=await create(...args);for(const name of ['inspect','verifySource']){const original=doc[name].bind(doc);doc[name]=async(...params)=>{counts[name==='inspect'?'inspect':'verify']++;return original(...params);};}return doc;};
  try{const result=await workflow.read(file);assert.deepEqual(counts,{inspect:1,verify:1});importPasses.push({format:result.format,...counts});return result;}finally{workflow.document=create;}
 }
 const seed=await workflow.document('vectorcraft',source);try{
  await seed.session.execute('file.new',{width:100,height:100,name:'Large sparse'});
  await seed.session.execute('artboard.setProps',{index:0,name:'Same'});
  await seed.session.execute('artboard.new',{x:20000,y:0,width:100,height:100,name:'Same'});
  await seed.session.execute('artboard.new',{x:0,y:1000,width:100,height:100,name:'Third'});
  await seed.session.execute('text.create',{text:'FIRST',x:8,y:50,font:'Arial',size:14});
  await seed.session.execute('text.create',{text:'SECOND',x:20005,y:50,font:'Arial',size:14});
  const staged=path.join(seed.directory,'source.ai');await seed.save(staged);await fs.copyFile(staged,source);
 }finally{seed.close();}
 const {hashFile}=require('../photoshop-file-io.cjs'),hash=await hashFile(source),result=await readMeasured(source);
 assert.ok(result.metadata.width*result.metadata.height>16000000);assert.equal(result.metadata.artboards.length,3);assert.equal(result.metadata.layers.length,2);const preview=nativeImage.createFromDataURL(result.preview);assert.ok(preview.getSize().width<=4096);assert.equal(await hashFile(source),hash);await fs.writeFile(path.join(directory,'native-overview.png'),preview.toPNG());
 const noPreview=await workflow.read(source,{preview:false});assert.equal(noPreview.preview,undefined);assert.equal(noPreview.metadata.width,result.metadata.width);assert.equal(await hashFile(source),hash);
 const photo=path.join(directory,'source.psb'),pseed=await workflow.document('photocraft',photo);
 try{
  await pseed.session.execute('file.new',{width:500,height:1100,name:'Sparse PSB'});
  for(const [i,x,y]of [[0,0,0],[1,20000,0],[2,0,1000]]){const b=await pseed.session.execute('layer.new.artboard',{name:i<2?'Same':'Third',rect:[x,y,100,100],background:'white'});const shape=await pseed.session.execute('shape.create',{kind:'rect',rect:[x+10,y+10,60,60],fill:i===0?'#ff0000':i===1?'#0000ff':'#00ff00'});await pseed.session.execute('layer.moveTo',{layer:shape.layer,target:b.layer,position:'into'});}
  const staged=path.join(pseed.directory,'source.psb');await pseed.save(staged);await fs.copyFile(staged,photo);
 }finally{pseed.close();}
 const phash=await hashFile(photo),presult=await readMeasured(photo);assert.ok(presult.metadata.width*presult.metadata.height>16000000);assert.equal(presult.metadata.artboards.length,3);const pimage=nativeImage.createFromDataURL(presult.preview);assert.ok(pimage.getSize().width<=4096);await fs.writeFile(path.join(directory,'native-photo-overview.png'),pimage.toPNG());
 const preservation=[];
 for(const [kind,file]of [['photocraft',photo],['vectorcraft',source]]){
  const doc=await workflow.document(kind,file);try{
   const metadata=await doc.open(file),before=await doc.exportBoards(path.join(doc.directory,'before'),{format:'png'});const beforePixels=await Promise.all(before.map(async o=>nativeImage.createFromBuffer(await fs.readFile(o.path)).toBitmap()));
   await exportOverview(doc,metadata,nativeImage);
   const saved=path.join(doc.directory,'unchanged'+path.extname(file));await doc.save(saved);
   const reopened=await workflow.document(kind,saved);try{const afterMeta=await reopened.open(saved);assert.deepEqual(afterMeta.artboards.map(b=>b.box),metadata.artboards.map(b=>b.box));const after=await reopened.exportBoards(path.join(reopened.directory,'after'),{format:'png'});for(let i=0;i<after.length;i++){const image=nativeImage.createFromBuffer(await fs.readFile(after[i].path));assert.deepEqual(image.getSize(),{width:100,height:100});assert.deepEqual(image.toBitmap(),beforePixels[i]);}}finally{reopened.close();}
   preservation.push({kind,allNativeBoards100x100:true,allBoardPixelsExactAfterPreviewSaveReopen:true});
  }finally{doc.close();}
 }
 assert.equal(await hashFile(photo),phash);assert.equal(await hashFile(source),hash);
 await fs.writeFile(path.join(directory,'verified.json'),JSON.stringify({passed:true,importPasses,electronRealPixelsBothReceiptContracts:true,nativeVectorImport:true,nativePhotoPsbImport:true,over16MillionPixels:true,sourceGeometry:[result.metadata.width,result.metadata.height],previewSize:preview.getSize(),sameNameBoardsRetained:true,sourceUnchanged:true,metadataOnlyImport:true,preservation,displayBitmapBytes:preview.getSize().width*preview.getSize().height*4,oldFullBitmapBytes:result.metadata.width*result.metadata.height*4,customerLargePsbTested:false},null,2));console.log(directory);
}).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>app.exit(process.exitCode||0));
