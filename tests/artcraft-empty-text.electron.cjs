'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const out=path.resolve('work/evidence/vector-empty-'+Date.now());app.setPath('userData',out+'/profile');app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const workflow=new(require('../services/artcraft/workflow.cjs').ArtcraftWorkflow)({directory:out+'/sessions',nativeImage}),cases=[];
 for(const target of ['', '   ', '\t', '\n', ' \n ']){
  const index=cases.length,source=out+'/source-'+index+'.ai',seed=await workflow.document('vectorcraft',source);
  try{await seed.session.execute('file.new',{width:300,height:180});await seed.session.execute('text.create',{x:25,y:80,text:'Rate 1000Hz',font:'Arial',size:27});await seed.save(seed.directory+'/source.ai');await fs.copyFile(seed.directory+'/source.ai',source);}finally{seed.close();}
  const original=await workflow.read(source),first=original.metadata.layers[0],doc=await workflow.document('vectorcraft',source);let expected;
  try{await doc.open(source);await doc.replace(first.id,{original:first.original,target});await doc.session.execute('layer.setProps',{id:first.id,name:first.name});expected=await doc.inspect();await doc.save(doc.directory+'/empty.ai');assert.equal(doc.warnings.length,0);await fs.copyFile(doc.directory+'/empty.ai',out+'/empty-'+index+'.ai');}finally{doc.close();}
  const empty=await workflow.read(out+'/empty-'+index+'.ai');assert.equal(empty.metadata.layers.length,1);assert.equal(empty.metadata.layers[0].original,target);assert.deepEqual(empty.metadata.layers[0].engineRuns[0].style,first.engineRuns[0].style);require('../services/artcraft/snapshot.cjs').assertSnapshot(require('../services/artcraft/snapshot.cjs').snapshot(expected),require('../services/artcraft/snapshot.cjs').snapshot(empty.metadata));
  const again=await workflow.document('vectorcraft',out+'/empty-'+index+'.ai');
  try{await again.open(out+'/empty-'+index+'.ai');await again.replace(empty.metadata.layers[0].id,{original:target,target:'Restored 8000Hz'});await again.session.execute('layer.setProps',{id:empty.metadata.layers[0].id,name:first.name});await again.save(again.directory+'/restored.ai');assert.equal(again.warnings.length,0);await fs.copyFile(again.directory+'/restored.ai',out+'/restored-'+index+'.ai');}finally{again.close();}
  const restored=await workflow.read(out+'/restored-'+index+'.ai');assert.equal(restored.metadata.layers[0].original,'Restored 8000Hz');assert.deepEqual(restored.metadata.layers[0].engineRuns[0].style,first.engineRuns[0].style);assert.equal(restored.metadata.layers[0].name,first.name);cases.push({target,emptyObjectRetained:true,completeStyleRetained:true,nativeSnapshotRetained:true,restoreWriteSaveReopen:true});
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,cases,actualSourceCli:true,externalModel:false,adobe:false},null,2));console.log('PASS Vector empty native text:',out);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
