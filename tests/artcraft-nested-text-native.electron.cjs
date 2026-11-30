'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {hashFile}=require('../photoshop-file-io.cjs');
if(!process.env.SPARKIT_PHOTOCRAFT_EXE)throw Error('Explicit source PhotoCraft executable required');
const out=path.resolve('work/evidence/photo-nested-text-'+Date.now());
app.setPath('userData',out+'/profile');app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});
 const workflow=new(require('../services/artcraft/workflow.cjs').ArtcraftWorkflow)({directory:out+'/sessions',nativeImage}),cases=[];
 const flat=(nodes)=>nodes.flatMap(n=>[n,...flat(n.children||[])]);
 async function enter(doc){
  const raw=await doc.session.inspect(),smart=flat(raw.layers).filter(n=>/smart/i.test(n.kind));
  assert.equal(smart.length,1,'fixture must have one unambiguous smart object');
  doc.addWarnings(await doc.session.execute('layer.smartObjects.editContents',{layer:smart[0].id}));
 }
 async function leave(doc){
  assert.equal((await doc.session.execute('layer.smartObjects.saveContents',{})).updated,true);
  await doc.session.request('doc.close',{});
 }
 for(const format of ['psd','psb']){
  const source=out+'/source.'+format,seed=await workflow.document('photocraft',source);
  try{
   await seed.session.execute('file.new',{width:320,height:180,background:'white'});
   await seed.session.execute('type.create',{text:'Nested 1000Hz',x:30,y:60,font:'Arial',size:24,color:'#102030'});
   await seed.session.execute('layer.smartObjects.convertToSmartObject',{});
   await enter(seed);await seed.session.execute('layer.smartObjects.convertToSmartObject',{});await leave(seed);
   await seed.save(seed.directory+'/source.'+format);assert.deepEqual(seed.warnings,[]);await fs.copyFile(seed.directory+'/source.'+format,source);
  }finally{seed.close();}
  const originalHash=await hashFile(source),doc=await workflow.document('photocraft',source);let originalStyle,beforePixels,afterPixels,expected;
  const output=out+'/edited.'+format;
  try{
   await doc.open(source);await doc.exportImage(doc.directory+'/before.png');beforePixels=nativeImage.createFromPath(doc.directory+'/before.png').toBitmap();
   await enter(doc);await enter(doc);
   const metadata=await doc.inspect();assert.equal(metadata.layers.length,1);const layer=metadata.layers[0];assert.equal(layer.original,'Nested 1000Hz');originalStyle=layer.engineRuns;
   await doc.replace(layer.id,{original:layer.original,target:'Nested 8000Hz'});
   expected=(await doc.inspect()).layers[0];await fs.writeFile(out+'/leaf-'+format+'.json',JSON.stringify({before:layer,after:expected},null,2));await doc.exportImage(doc.directory+'/leaf.png');await fs.copyFile(doc.directory+'/leaf.png',out+'/leaf-'+format+'.png');await leave(doc);await leave(doc);
   await doc.exportImage(doc.directory+'/after.png');afterPixels=nativeImage.createFromPath(doc.directory+'/after.png').toBitmap();assert.equal(beforePixels.equals(afterPixels),false,'nested write must change actual parent pixels');
   await fs.copyFile(doc.directory+'/after.png',out+'/after-'+format+'.png');
   const ink=buffer=>{let count=0;for(let i=0;i<buffer.length;i+=4)if(buffer[i+3]>0&&Math.min(buffer[i],buffer[i+1],buffer[i+2])<200)count++;return count;};
   assert(ink(beforePixels)>100,'source must contain visible glyphs');assert(ink(afterPixels)>100,'nested modification must retain visible glyphs in parent');
   assert(ink(afterPixels)>ink(beforePixels)*.8,'changed single digit must retain the surrounding parent text');
   await doc.save(doc.directory+'/edited.'+format);assert.deepEqual(doc.warnings,[]);await fs.copyFile(doc.directory+'/edited.'+format,output);
  }finally{doc.close();}
  const reopened=await workflow.document('photocraft',output);
  try{
   await reopened.open(output);await reopened.exportImage(reopened.directory+'/reopened.png');assert(afterPixels.equals(nativeImage.createFromPath(reopened.directory+'/reopened.png').toBitmap()),'parent pixels must survive independent native reopen');
   await fs.copyFile(reopened.directory+'/reopened.png',out+'/reopened-'+format+'.png');await enter(reopened);await enter(reopened);
   const metadata=await reopened.inspect();assert.equal(metadata.layers.length,1);const actual=metadata.layers[0];assert.equal(actual.original,'Nested 8000Hz');assert.deepEqual(actual.engineRuns,expected.engineRuns);assert.deepEqual(actual.engineRuns.map(r=>r.style),originalStyle.map(r=>r.style));assert.deepEqual(actual.box,expected.box);assert.deepEqual(reopened.warnings,[]);
  }finally{reopened.close();}
  assert.equal(await hashFile(source),originalHash);cases.push({format,source,sourceFingerprint:originalHash,output,outputFingerprint:await hashFile(output),twoEmbeddedLevels:true,editableTextRetained:true,stylesAndBoundsRetained:true,parentPixelsChanged:true,visibleParentGlyphsRetained:true,nativeReopenPixelsIdentical:true,sourceUnchanged:true});
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,cases,executable:process.env.SPARKIT_PHOTOCRAFT_EXE,executableFingerprint:await hashFile(process.env.SPARKIT_PHOTOCRAFT_EXE),scope:'Actual PhotoCraft CLI native nested text proof; not Sparkit deep-scan/assistant integration',adobe:false,externalModel:false},null,2));console.log('PASS Photo nested text:',out);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
