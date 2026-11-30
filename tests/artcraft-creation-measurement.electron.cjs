'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{hash}=require('../core.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const root=path.resolve('work/evidence/creation-measurement-'+Date.now());
app.whenReady().then(async()=>{
 await fs.mkdir(root,{recursive:true});const results=[];
 for(const kind of ['photocraft','vectorcraft']){
  const directory=path.join(root,kind),workflow=new ArtcraftWorkflow({directory:directory+'/sessions',nativeImage}),source=directory+'/source.'+(kind==='photocraft'?'psd':'ai');
  const seed=await workflow.document(kind,source);
  try{await seed.session.execute('file.new',{width:600,height:400});await seed.session.execute(kind==='photocraft'?'type.create':'text.create',{text:'Retained source',x:40,y:90,font:'Arial',size:20});const staged=seed.directory+'/seed.'+(kind==='photocraft'?'psd':'ai');await seed.save(staged);await fs.copyFile(staged,source);}finally{seed.close();}
  const imported=await workflow.read(source),board=imported.metadata.artboards[0],face=(await workflow.fonts(kind)).find(f=>f.family==='Arial'&&f.style==='Bold'),target='Final assistant label';assert.ok(face);
  const plan={version:1,records:[{id:'approved',target,digest:hash(target)}],files:[{backend:'artcraft',engine:kind,path:source,name:path.basename(source),format:imported.format,width:600,height:400,fingerprint:imported.fingerprint,artboards:imported.metadata.artboards,jobs:[{layerId:-1,name:'Added label',original:'',target,recordId:'approved',font:face.name,size:30,minSize:30,alignment:'center',box:[25,160,550,100],nativeCreation:{color:'#112233',boardName:board.name,boardBox:board.box,...require('../board-identity.cjs').boardFields(board)},previewLayout:{text:target,breaks:[],size:30,font:face.name,tracking:0,leading:36,weight:'original',stretchX:100,stretchY:100,box:[157.44873046875,160,285.1025390625,22]}}]}]};
  const original=structuredClone(plan),measured=await workflow.previewCreations(plan);assert.deepEqual(plan,original);
  const proposed=measured.plan.files[0].jobs[0],glyph=measured.previews[0].createdLayers[0].glyphBox;
  assert.deepEqual(proposed.previewLayout.box,glyph);assert.equal(proposed.previewLayout.size,30);assert.equal(proposed.previewLayout.text,target);assert.deepEqual(proposed.nativeCreation,original.files[0].jobs[0].nativeCreation);assert.ok(require('../board-identity.cjs').contains(proposed.box,glyph));
  await fs.writeFile(directory+'/preview.png',nativeImage.createFromDataURL(measured.previews[0].image).toPNG());assert.equal(await hashFile(source),imported.fingerprint);
  const stale=structuredClone(plan);stale.files[0].fingerprint='0'.repeat(64);await assert.rejects(workflow.previewCreations(stale),/原稿已变化/);
  const forged=structuredClone(plan);forged.files[0].jobs[0].previewLayout.text='Not approved';await assert.rejects(workflow.previewCreations(forged),/预览排版文字/);
  const tiny=structuredClone(plan);tiny.files[0].jobs[0].box=[25,160,550,10];await assert.rejects(workflow.previewCreations(tiny),/实际字形超出批准排版区域/);
  const receipt=(await workflow.run(measured.plan,directory+'/output'))[0];
  if(kind==='photocraft'){assert.equal(glyph[3],24);assert.match(receipt.error,/font_style/);assert.ok(receipt.output);assert.equal(receipt.delivery,undefined);}else assert.equal(receipt.error,undefined,receipt.error);
  assert.equal(await hashFile(source),imported.fingerprint);results.push({kind,measuredGlyphBox:glyph,sourceUnchanged:true,approvedSizeUnchanged:true,originalPlanUnchanged:true,actualNativeImage:true,productionStatus:kind==='photocraft'?'failed-font-style-roundtrip':'passed-native-roundtrip',receipt});
 }
 await fs.writeFile(root+'/verified.json',JSON.stringify({measurementPassed:true,uiConnected:false,adobeInvoked:false,results},null,2));console.log('PASS creation measurement:',root);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(root,{recursive:true});await fs.writeFile(root+'/error.txt',e.stack);console.error(e);app.exit(1)});
