'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),Module=require('node:module'),{execFileSync}=require('node:child_process');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{inventory}=require('../services/artcraft/template-inventory.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
app.whenReady().then(async()=>{
 const out=path.resolve('work/evidence/adjustments-'+Date.now());await fs.mkdir(out,{recursive:true});const workflow=new ArtcraftWorkflow({directory:out+'/sessions',nativeImage}),results=[];
 const oldFile=require.resolve('../services/artcraft/template-inventory.cjs'),old=new Module(oldFile,module);old.filename=oldFile;old.paths=module.paths;old._compile(execFileSync('git',['show','c9830a8:services/artcraft/template-inventory.cjs'],{encoding:'utf8'}),oldFile);
 for(const ext of ['psd','psb']){const file=out+'/source.'+ext,d=await workflow.document('photocraft',file);try{
  await d.session.execute('file.new',{width:100,height:80,background:'white'});const root=(await d.session.execute('layer.new.group',{name:'Footer'})).layer,shape=(await d.session.execute('shape.create',{kind:'rect',rect:[10,10,60,50],fill:'#996644'})).layer;await d.session.execute('layer.moveTo',{layer:shape,target:root,position:'into'});
  const effects=[];for(const [kind,params]of [['curves',{points:[[0,0],[128,90],[255,255]],name:'曲线 1'}],['hueSaturation',{hue:15,saturation:20,name:'色相/饱和度 1'}]]){const id=(await d.session.execute('layer.newAdjustmentLayer.'+kind,params)).layer;await d.session.execute('layer.moveTo',{layer:id,target:root,position:'into'});effects.push(id);}
  await d.save(d.directory+'/source.'+ext);await fs.copyFile(d.directory+'/source.'+ext,file);
 }finally{d.close();}
 const hash=await hashFile(file),doc=await workflow.document('photocraft',file);try{
  const metadata=await doc.open(file);await assert.rejects(old.exports.inventory(doc),/实际原生范围/);const catalogue=await inventory(doc),effects=catalogue.objects.filter(o=>o.kind==='adjustment');assert.equal(effects.length,2);assert(effects.every(o=>o.boundsExact===false));
  const rendered=doc.directory+'/with.png';await doc.exportImage(rendered);const pixels=nativeImage.createFromBuffer(await fs.readFile(rendered)).toBitmap();
  for(const e of effects)await doc.session.execute('layer.setProps',{layer:e.nativeRuntimeId,visible:false});const plain=doc.directory+'/without.png';await doc.exportImage(plain);assert(!pixels.equals(nativeImage.createFromBuffer(await fs.readFile(plain)).toBitmap()),'nonneutral adjustment layers must actually affect rendered pixels');for(const e of effects)await doc.session.execute('layer.setProps',{layer:e.nativeRuntimeId,visible:true});
  const saved=doc.directory+'/saved.'+ext;await doc.save(saved);const reopened=await workflow.document('photocraft',saved);try{const actual=await reopened.open(saved);require('../services/artcraft/roundtrip-identity.cjs').verifyRoundtripIdentity(metadata,actual);const again=reopened.directory+'/again.png';await reopened.exportImage(again);assert(pixels.equals(nativeImage.createFromBuffer(await fs.readFile(again)).toBitmap()));const restored=(await inventory(reopened)).objects.filter(o=>o.kind==='adjustment');assert.deepEqual(restored.map(o=>o.adjustment),effects.map(o=>o.adjustment));assert.deepEqual(restored.map(o=>o.hasMask),effects.map(o=>o.hasMask));}finally{reopened.close();}
  await doc.verifySource();assert.equal(await hashFile(file),hash);results.push({format:ext,oldScannerFailureReproduced:true,bothAdjustmentParametersPreserved:true,actualNonneutralEffectProven:true,saveReopenPixelsExact:true,sourceUnchanged:true});
 }finally{doc.close();}}
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,results},null,2));console.log(out);
}).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>app.exit(process.exitCode||0));
