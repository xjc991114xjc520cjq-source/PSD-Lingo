'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{hash}=require('../core.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const root=path.resolve('work/evidence/combined-preview-'+Date.now());
const patchedPhoto=process.env.SPARKIT_CRAFT_PATCHED_PHOTO==='1';
if(patchedPhoto&&!process.env.SPARKIT_PHOTOCRAFT_EXE)throw Error('Patched PhotoCraft validation requires an explicit test executable');
app.whenReady().then(async()=>{
 await fs.mkdir(root,{recursive:true});const results=[];
 for(const kind of ['photocraft','vectorcraft']){
  const directory=root+'/'+kind,workflow=new ArtcraftWorkflow({directory:directory+'/sessions',nativeImage,executables:{photocraft:process.env.SPARKIT_PHOTOCRAFT_EXE}}),source=directory+'/source.'+(kind==='photocraft'?'psd':'ai'),seed=await workflow.document(kind,source);
  try{
   await seed.session.execute('file.new',{width:800,height:600});
   for(const [i,text]of ['Retained source','Old copy','Font label','Hide me','Clear me','USD 123.45'].entries()){
    const r=await seed.session.execute(kind==='photocraft'?'type.create':'text.create',{text,x:i===5?400:40,y:i===5?140:60+i*90,font:'Arial',size:20,color:'#334455'});
    if(i===5&&kind==='vectorcraft')await seed.session.execute('text.setStyle',{id:r.id,start:4,end:7,size:32});
   }
   const staged=seed.directory+'/source.'+(kind==='photocraft'?'psd':'ai');await seed.save(staged);await fs.copyFile(staged,source);
  }finally{seed.close();}
  const imported=await workflow.read(source),metadata=imported.metadata,board=metadata.artboards[0],face=(await workflow.fonts(kind)).find(f=>f.family==='Arial'&&f.style==='Bold'),get=text=>metadata.layers.find(l=>l.original===text);assert.ok(face);
  const records=['Updated copy','Approved addition','USD 9999.45'].map((target,i)=>({id:'r'+i,target,digest:hash(target)})),l=get('Old copy');
  const ordinary={layerId:l.id,name:l.name,original:l.original,font:l.font,size:l.size,minSize:l.minSize,box:l.box,alignment:l.alignment,recordId:'r0',target:records[0].target};
  const creation={layerId:-1,name:'New label',original:'',font:face.name,size:30,minSize:30,box:[350,300,400,100],alignment:'center',recordId:'r1',target:records[1].target,nativeCreation:{color:'#112233',boardName:board.name,boardBox:board.box,...require('../board-identity.cjs').boardFields(board)},previewLayout:{text:records[1].target,breaks:[],size:30,font:face.name,tracking:0,leading:36,weight:'original',stretchX:100,stretchY:100,box:[400,300,300,30]}};
  const file={backend:'artcraft',engine:kind,path:source,name:path.basename(source),format:imported.format,fingerprint:imported.fingerprint,width:800,height:600,artboards:metadata.artboards,jobs:[ordinary,creation],typographyEdits:[{layerId:get('Font label').id,original:'Font label',font:get('Font label').font,typography:{font:face.name,tracking:8,sizeScale:1.2}}],textActions:['Hide me','Clear me'].map((t,i)=>{const l=get(t);return {layerId:l.id,mode:i?'clear':'hidden',original:l.original,font:l.font,size:l.size,box:l.box,reason:'Explicit combined preview fixture'};}),deliveryBoards:[{name:board.name,...require('../board-identity.cjs').boardFields(board),crop:board.box}]};
  if(kind==='vectorcraft'){const l=get('USD 123.45');file.mixedTextEdits=[{layerId:l.id,original:l.original,target:records[2].target,recordId:'r2',sourceDigest:records[2].digest,part:'full',scale:1,anchor:'left',reason:'Approved digits with preserved mixed sizes',spans:[{text:'USD ',sourceStart:0},{text:'9999',sourceStart:4},{text:'.45',sourceStart:7}]}];}
  const plan={version:1,records,files:[file]},original=structuredClone(plan),preview=await workflow.previewCreations(plan);assert.deepEqual(plan,original);await fs.writeFile(directory+'/preview.png',nativeImage.createFromDataURL(preview.previews[0].image).toPNG());
  const forged=structuredClone(plan);forged.files[0].jobs[0].original='Different source';await assert.rejects(workflow.previewCreations(forged),/原始文字/);
  const invalidTypography=structuredClone(plan);invalidTypography.files[0].typographyEdits[0].font='Different source font';await assert.rejects(workflow.previewCreations(invalidTypography),/原始对象已变化/);
  const receipt=(await workflow.run(preview.plan,directory+'/output'))[0];if(kind==='photocraft'&&!patchedPhoto){assert.match(receipt.error,/document.tree.0.id/);assert.equal(receipt.delivery,undefined);}else{assert.equal(receipt.error,undefined,receipt.error);assert.equal(receipt.delivery.verified,true);}
  assert.ok(receipt.output);const reopened=await workflow.document(kind,receipt.output);
  try{
   const after=await reopened.open(receipt.output),retained=after.layers.find(l=>l.id===get('Retained source').id);assert.equal(retained.original,'Retained source');assert.deepEqual(retained.engineRuns,get('Retained source').engineRuns);assert.deepEqual(retained.box,get('Retained source').box);
   assert.equal(after.layers.find(l=>l.id===get('Old copy').id).original,'Updated copy');assert.equal(after.layers.find(l=>l.id===get('Hide me').id).hidden,true);assert.equal(after.layers.some(l=>l.original==='Clear me'),false);if(kind==='photocraft'){const reused=after.layers.find(l=>l.id===get('Clear me').id);assert.equal(reused.original,'USD 123.45');}assert.ok(after.layers.some(l=>l.original==='Approved addition'));if(kind==='photocraft'&&patchedPhoto){assert.ok(after.raw.psdExportLayerIds);assert.equal(after.layers.find(l=>l.id===receipt.createdLayers[0].layerId).original,'Approved addition');}
   const typography=after.layers.find(l=>l.id===get('Font label').id);assert.equal(typography.font,kind==='photocraft'?'Arial-BoldMT':'Arial');if(kind==='vectorcraft')assert.equal(typography.fontStyle,'Bold');assert.equal(typography.tracking,8);assert.ok(Math.abs(typography.size-24)<.05);
   if(kind==='vectorcraft'){const mixed=after.layers.find(l=>l.id===get('USD 123.45').id);assert.equal(mixed.original,'USD 9999.45');assert.ok(mixed.engineRuns.some(r=>r.style.size===32));const output=reopened.directory+'/final.png';await reopened.exportImage(output);assert.deepEqual(nativeImage.createFromPath(output).toBitmap(),nativeImage.createFromDataURL(preview.previews[0].image).toBitmap());}
   if(kind==='photocraft'&&patchedPhoto){const output=reopened.directory+'/final.png';await reopened.exportImage(output);assert.ok(nativeImage.createFromPath(output).toBitmap().equals(nativeImage.createFromDataURL(preview.previews[0].image).toBitmap()),'patched PhotoCraft reopened pixels must match the combined native preview');await fs.copyFile(output,directory+'/reopened.png');}
  }finally{reopened.close();}
  assert.equal(await hashFile(source),imported.fingerprint);results.push({engine:kind,patchedPhoto:kind==='photocraft'&&patchedPhoto,ordinaryCopy:true,newText:true,fontChange:true,hide:true,clear:true,mixedCopy:kind==='vectorcraft',untouchedSourceObjectPreserved:true,sourceHashUnchanged:true,previewImageSaved:true,productionStatus:kind==='photocraft'&&!patchedPhoto?'failed-runtime-layer-identity-roundtrip':'native-reopen-jpeg-and-preview-pixels-passed',receipt});
 }
 await fs.writeFile(root+'/verified.json',JSON.stringify({combinedBackendPreviewPassed:true,businessUiVerified:false,adobeInvoked:false,results},null,2));console.log('PASS combined native preview:',root);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(root,{recursive:true});await fs.writeFile(root+'/error.txt',e.stack);console.error(e);app.exit(1)});
