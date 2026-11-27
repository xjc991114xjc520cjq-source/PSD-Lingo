'use strict';
const {app,nativeImage}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
app.whenReady().then(async()=>{
 const root=path.resolve('work/evidence/delivery');await fs.mkdir(root,{recursive:true});const evidence=[];
 for(const kind of ['photocraft','vectorcraft']){
  const directory=await fs.mkdtemp(path.join(root,kind+'-')),workflow=new ArtcraftWorkflow({directory:path.join(directory,'sessions'),nativeImage}),source=path.join(directory,kind==='photocraft'?'source.psd':'source.ai');
  const seed=await workflow.document(kind,source);
  try{await seed.session.execute('file.new',{width:2600,height:200,name:'Large proof'});await seed.session.execute(kind==='photocraft'?'type.create':'text.create',{text:'Original',x:100,y:110,font:'Arial',size:40});const staged=path.join(seed.directory,path.basename(source));await seed.save(staged);await fs.copyFile(staged,source);}finally{seed.close();}
  const imported=await workflow.read(source),layer=imported.metadata.layers[0],target='Delivered large';
  const plan={version:1,records:[{id:'r',target,digest:require('../core.cjs').hash(target)}],files:[{path:source,name:path.basename(source),fingerprint:imported.fingerprint,jobs:[{layerId:layer.id,original:layer.original,target,recordId:'r',font:layer.font,size:layer.size,minSize:layer.size,box:layer.box}],deliveryBoards:[{name:'Entire',crop:[0,0,2600,200]}]}]};
  const results=await workflow.run(plan,path.join(directory,'output'));assert.equal(results[0].error,undefined,JSON.stringify(results));
  const result=results[0],board=result.delivery.boards[0];assert.equal(result.delivery.verified,true);assert.deepEqual([board.width,board.height],[2400,185]);assert.equal(board.scale,2400/2600);
  const visual=await require('../photoshop-delivery.cjs').deliveryVisual(result,{boardName:board.name,crop:board.crop},{nativeImage});assert.equal(visual.origin,'exported-jpeg');assert.equal(visual.deliveryEvidence.jpegPath,board.path);
  assert.equal(await hashFile(source),imported.fingerprint);await fs.writeFile(path.join(directory,'verified.json'),JSON.stringify({kind,sourceHash:imported.fingerprint,result,deliveryVisual:{origin:visual.origin,evidence:visual.deliveryEvidence},visualAcceptance:'pending'},null,2));evidence.push({kind,directory,size:[board.width,board.height]});
 }
 console.log('PASS large delivery:',JSON.stringify(evidence));
}).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>app.exit(process.exitCode||0));
