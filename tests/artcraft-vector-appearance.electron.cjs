'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{assertSnapshot,snapshot}=require('../services/artcraft/snapshot.cjs');
if(!process.env.SPARKIT_VECTORCRAFT_EXE)throw Error('Explicit native CLI required');
const format=process.env.SPARKIT_VECTOR_APPEARANCE_FORMAT||'ai';if(!['ai','vectorcraft'].includes(format))throw Error('Invalid appearance format');
const out=path.resolve('work/evidence/vector-appearance-'+Date.now());
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const workflow=new ArtcraftWorkflow({directory:out,nativeImage}),doc=await workflow.document('vectorcraft',out+'/source.ai');let reopened;
 try{
  await doc.session.execute('file.new',{width:400,height:180});const id=(await doc.session.execute('text.create',{x:30,y:90,text:'HII 99',font:'Arial',size:45,color:'#112233'})).id;
  await doc.session.execute('text.setRangeStyle',{id,start:4,end:6,style:'Bold',fill:'#cc3311',size:50});
  const exportPng=async(d,name)=>{const file=d.directory+'/'+name+'.png';await d.exportImage(file);await fs.copyFile(file,out+'/'+name+'.png');};const initial=await doc.inspect(),original=await doc.text(id);await exportPng(doc,'upright');
  await require('../services/artcraft/vector-template-appearance.cjs').apply(doc,id,{syntheticItalic:true});
  const slanted=await doc.inspect();await exportPng(doc,'slanted');
  const pixels=async file=>nativeImage.createFromPath(file).toBitmap();assert(!(await pixels(out+'/upright.png')).equals(await pixels(out+'/slanted.png')),'real slanted glyph pixels differ');
  assert.equal((await doc.text(id)).text,original.text);assert((await doc.text(id)).runs.every(r=>r.style.faux_italic===true));
  const saved=doc.directory+'/slanted.'+format;await doc.save(saved);reopened=await workflow.document('vectorcraft',saved);await reopened.open(saved);assertSnapshot(snapshot(slanted),snapshot(await reopened.inspect()),'slanted native reopen');await exportPng(reopened,'reopened');assert((await pixels(out+'/slanted.png')).equals(await pixels(out+'/reopened.png')));
  await require('../services/artcraft/vector-template-appearance.cjs').apply(reopened,id,{syntheticItalic:false});await exportPng(reopened,'reset');assert((await pixels(out+'/upright.png')).equals(await pixels(out+'/reset.png')),'reset returns exact original glyph pixels');
  const reset=await reopened.text(id);assert.equal(reset.text,original.text);assert(reset.runs.every(r=>!r.style.faux_italic));assert.deepEqual(reset.runs.map(r=>{const {faux_italic,...style}=r.style;return style;}),original.runs.map(r=>r.style));
  assert.deepEqual(doc.warnings,[]);assert.deepEqual(reopened.warnings,[]);
  await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,errors:[],format,realNative:true,mixedFontsColorsSizesPreserved:true,editableText:true,pixelDifference:true,exactReopen:true,exactReset:true,fullTemplateUI:false,initial,slanted},null,2));console.log('PASS Vector appearance:',out);
 }finally{doc.close();reopened?.close();}
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
