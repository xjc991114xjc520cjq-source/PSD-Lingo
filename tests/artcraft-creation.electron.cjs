'use strict';
const {app,nativeImage}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{hash}=require('../core.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const patchedPhoto=process.env.SPARKIT_CRAFT_PATCHED_PHOTO==='1';
if(patchedPhoto&&!process.env.SPARKIT_PHOTOCRAFT_EXE)throw Error('Explicit patched executable required');
app.whenReady().then(async()=>{
 const root=path.resolve('work/evidence/creation-workflow');await fs.mkdir(root,{recursive:true});const results=[];
 for(const kind of ['vectorcraft','photocraft']){
  const directory=await fs.mkdtemp(path.join(root,kind+'-')),workflow=new ArtcraftWorkflow({directory:path.join(directory,'sessions'),nativeImage,executables:{photocraft:process.env.SPARKIT_PHOTOCRAFT_EXE}}),source=path.join(directory,'source.'+(kind==='vectorcraft'?'ai':'psd'));
  const seed=await workflow.document(kind,source);
  try{await seed.session.execute('file.new',{width:640,height:480,...(kind==='photocraft'?{resolution:144}:{})});
   if(kind==='vectorcraft'){await seed.session.execute('artboard.setProps',{index:0,name:'Same'});await seed.session.execute('artboard.new',{x:700,y:30,width:640,height:480,name:'Same'});}
   if(kind==='photocraft'&&patchedPhoto){await seed.session.execute('layer.new.artboard',{name:'Same',rect:[0,0,640,480]});await seed.session.execute('layer.new.artboard',{name:'Same',rect:[700,30,640,480]});}
   await seed.session.execute(kind==='photocraft'?'type.create':'text.create',{text:'Retained source',x:40,y:350,font:'Arial',size:20,color:'#336699'});
   const staged=path.join(seed.directory,path.basename(source));await seed.save(staged);await fs.copyFile(staged,source);
  }finally{seed.close();}
  const imported=await workflow.read(source),metadata=imported.metadata,catalog=await workflow.fonts(kind),face=catalog.find(f=>f.family==='Arial'&&f.style==='Bold');assert.ok(face);
  const unchangedBackground=await workflow.background(source,[-1,-2],{fingerprint:imported.fingerprint});assert.deepEqual(nativeImage.createFromDataURL(unchangedBackground).toBitmap(),nativeImage.createFromDataURL(imported.preview).toBitmap());
  await assert.rejects(workflow.background(source,[999999],{fingerprint:imported.fingerprint}),/不存在/);
  const records=['Added first','Added second'].map((target,i)=>({id:'r'+i,target,digest:hash(target)}));
  const jobs=records.map((r,i)=>{const board=metadata.artboards[i]||metadata.artboards[0],box=[board.box[0]+40,board.box[1]+40+i*110,500,80];return {layerId:-i-1,name:r.target,original:'',target:r.target,recordId:r.id,font:face.name,size:28,minSize:28,alignment:i?'right':'center',box,nativeCreation:{color:'#112233',boardName:board.name,boardBox:board.box,...require('../board-identity.cjs').boardFields(board)},previewLayout:{text:r.target,breaks:[],font:face.name,weight:'original',size:28,leading:36,tracking:10,stretchX:100,stretchY:100,box}};});
  const file={path:source,name:path.basename(source),fingerprint:imported.fingerprint,width:metadata.width,height:metadata.height,engine:kind,backend:'artcraft',format:imported.format,artboards:metadata.artboards,jobs,deliveryBoards:metadata.artboards.map(b=>({name:b.name,...require('../board-identity.cjs').boardFields(b),crop:b.box}))},plan={version:1,records,files:[file]},destination=path.join(directory,'output');
  const forged=structuredClone(plan);forged.files[0].jobs[0].previewLayout.text='Unapproved';await assert.rejects(workflow.run(forged,destination),/预览排版文字/);
  if(kind==='vectorcraft'||patchedPhoto){
   const incomplete=structuredClone(plan);incomplete.files[0].deliveryBoards=incomplete.files[0].deliveryBoards.slice(0,1);const receipt=await workflow.run(incomplete,destination);assert.match(receipt[0].error,/未覆盖/);assert.equal(receipt[0].output,undefined);await assert.rejects(fs.access(destination));
  }
  const receipt=(await workflow.run(plan,destination))[0];await fs.writeFile(path.join(directory,'receipt.json'),JSON.stringify(receipt,null,2));
  assert.equal(await hashFile(source),imported.fingerprint);
  if(kind==='photocraft'&&!patchedPhoto){
   assert.match(receipt.error,/font_style/);assert.ok(receipt.output);assert.equal(receipt.delivery,undefined);assert.equal(receipt.createdLayers,undefined);
   await fs.writeFile(path.join(directory,'verified.json'),JSON.stringify({kind,featureStatus:'failed-native-roundtrip',protection:'font-style-loss-rejected',outputNotAccepted:receipt.output,sourceUnchanged:true},null,2));
  }else{
   assert.equal(receipt.error,undefined,JSON.stringify(receipt));assert.equal(receipt.createdLayers.length,2);assert.equal(new Set(receipt.createdLayers.map(l=>l.layerId)).size,2);assert.equal(receipt.delivery.verified,true);assert.equal(receipt.delivery.boards.length,2);
   const reopened=await workflow.document(kind,receipt.output);
   try{const after=await reopened.open(receipt.output);assert.equal(after.layers.length,3);const preserved=after.layers.find(l=>l.original==='Retained source');assert.equal(preserved.original,metadata.layers[0].original);assert.deepEqual(preserved.engineRuns,metadata.layers[0].engineRuns);assert.deepEqual(preserved.box,metadata.layers[0].box);
    for(const [i,mapping] of receipt.createdLayers.entries()){assert.equal(mapping.workspaceLayerId,-i-1);const layer=after.layers.find(l=>l.id===mapping.layerId);assert.equal(layer.original,records[i].target);assert.equal(layer.boardId,mapping.boardId);assert.deepEqual(layer.boardBox,metadata.artboards[i].box);}
   }finally{reopened.close();}
   for(const board of receipt.delivery.boards){const visual=await require('../photoshop-delivery.cjs').deliveryVisual(receipt,{boardKey:board.boardKey,boardId:board.boardId,crop:board.crop},{nativeImage});assert.equal(visual.deliveryEvidence.jpegPath,board.path);}
   await fs.writeFile(path.join(directory,'verified.json'),JSON.stringify({kind,featureStatus:'backend-workflow-passed',receipt,sourceUnchanged:true,untouchedTextPreserved:true,unapprovedPreviewRejected:true,missingBoardRejectedBeforeWrite:true,assistantAndRecovery:'not-tested-here',visualAcceptance:'pending'},null,2));
  }
  results.push({kind,directory,featureStatus:kind==='vectorcraft'||patchedPhoto?'backend-workflow-passed':'failed-native-roundtrip'});
 }
 console.log('Craft creation workflow:',JSON.stringify(results));
}).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>app.exit(process.exitCode||0));
