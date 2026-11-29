'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{createNote,validateNotes}=require('../services/artcraft/template-note.cjs');
const out=path.resolve('work/evidence/created-caption-'+Date.now());app.setPath('userData',out+'/profile');app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const workflow=new ArtcraftWorkflow({directory:out+'/sessions',nativeImage}),results=[];
 for(const [kind,format]of [['photocraft','psd'],['photocraft','psb'],['vectorcraft','ai']]){
  const doc=await workflow.document(kind,out+'/seed.'+format);let reopened;
  try{
   await doc.session.execute('file.new',{width:400,height:220});
   let parent,into;if(kind==='photocraft'){parent=(await doc.session.execute('layer.new.group',{name:'Gift caption target'})).layer;into=async(id,target)=>doc.session.execute('layer.moveTo',{layer:id,target,position:'into'});}else{const seed=(await doc.session.execute('shape.rectangle',{x:350,y:180,width:20,height:20})).id;parent=(await doc.session.execute('object.group',{ids:[seed]})).id;into=async(id,target)=>doc.session.execute('layer.move',{ids:[id],target,place:'inside'});}
   const face=(await workflow.fonts(kind)).find(f=>f.family==='Arial'&&f.style==='Regular');assert(face,'exact installed Arial face');
   const create={font:face.name,size:12,color:'#112233',alignment:'center',leading:15,tracking:10,box:[30,30,300,140]},p={action:{imageNote:{create,gap:4}}},notes=[];
   for(const value of ['Approved shipping note','Second line\r\nShipping note'])notes.push(await createNote(doc,p,parent,{note:{value}},{into}));
   await validateNotes(doc,p,notes);const countBeforeBad=(await doc.inspect()).layers.length;await assert.rejects(()=>createNote(doc,{action:{imageNote:{create:{...create,font:'SPARKIT MISSING CAPTION FACE'},gap:4}}},parent,{note:{value:'Never substitute'}},{into}),/字体|font/i);assert.equal((await doc.inspect()).layers.length,countBeforeBad,'missing exact face must fail before native mutation');const before=await doc.inspect();assert.equal(before.layers.length,2);assert.deepEqual(before.layers.map(l=>l.original),['Second line\nShipping note','Approved shipping note']);for(const l of before.layers){assert(l.enginePath.includes(parent));assert.equal(l.alignment,'center');assert(Math.abs(l.size-12)<.05);assert.equal(l.color,'rgb(17,34,51)');}
   const file=out+'/'+kind+'.'+format,beforePng=file+'.before.png',afterPng=file+'.after.png';await doc.exportImage(doc.directory+"/before.png");await fs.copyFile(doc.directory+"/before.png",beforePng);await doc.save(doc.directory+'/caption.'+format);await fs.copyFile(doc.directory+'/caption.'+format,file);reopened=await workflow.document(kind,file);await reopened.open(file);await reopened.exportImage(reopened.directory+"/after.png");await fs.copyFile(reopened.directory+"/after.png",afterPng);assert(nativeImage.createFromPath(beforePng).toBitmap().equals(nativeImage.createFromPath(afterPng).toBitmap()),'created caption pixels must survive native save/reopen');assert.deepEqual((await reopened.inspect()).layers.map(l=>l.original),before.layers.map(l=>l.original));assert.equal(doc.warnings.length,0);assert.equal(reopened.warnings.length,0);results.push({kind,format,file,editable:true,exactStyle:true,sameReopenedPixels:true});
  }finally{reopened?.close();doc.close();}
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,results,noExternalModel:true,noAdobe:true},null,2));console.log('PASS native created caption:',out);
}).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);process.exitCode=1;}).finally(()=>app.exit(process.exitCode||0));
