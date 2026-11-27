'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{nativeNodes}=require('../services/artcraft/artwork.cjs'),{hashFile}=require('../photoshop-file-io.cjs'),{boardFields}=require('../board-identity.cjs');
const root=path.resolve('work/evidence/artwork-'+Date.now());
const redCount=image=>{const b=nativeImage.createFromDataURL(image).toBitmap();let n=0;for(let i=0;i<b.length;i+=4)if(b[i+2]>180&&b[i+1]<80&&b[i]<80&&b[i+3]>200)n++;return n;};
app.whenReady().then(async()=>{
 await fs.mkdir(root,{recursive:true});const workflow=new ArtcraftWorkflow({directory:root+'/sessions',nativeImage}),source=root+'/source.ai',seed=await workflow.document('vectorcraft',source);
 try{await seed.session.execute('file.new',{width:600,height:400});await seed.session.execute('artboard.setProps',{index:0,name:'Same'});await seed.session.execute('artboard.new',{x:650,y:0,width:600,height:400,name:'Same'});
  for(let board=0;board<2;board++){
   const ids=[];for(let i=0;i<2;i++){ids.push((await seed.session.execute('shape.rectangle',{x:40+board*650+i*25,y:50,width:15,height:20})).id);await seed.session.execute('paint.setFill',{color:board?'#0000ff':'#ff0000'});await seed.session.execute('paint.setStroke',{none:true});}
   await seed.session.execute('select.set',{ids});await seed.session.execute('object.group',{});await seed.session.execute('text.create',{x:40+board*650,y:150,text:'Keep source '+board,font:'Arial',size:20,color:'#223344'});
  }
  const staged=seed.directory+'/source.ai';await seed.save(staged);await fs.copyFile(staged,source);
 }finally{seed.close();}
 const imported=await workflow.read(source),m=imported.metadata,objects=m.artworkObjects.filter(o=>o.kind==='outline-candidate');assert.equal(objects.length,2);const red=objects.find(o=>o.box[0]<600),blue=objects.find(o=>o.box[0]>600);assert.ok(red&&blue);assert.notEqual(red.boardKey,blue.boardKey);
 const inspected=await workflow.inspectArtwork(source,{fingerprint:imported.fingerprint,objectId:red.objectId});assert.equal(inspected.object.sourceIdentity,red.sourceIdentity);assert.ok(redCount(inspected.images[0])>400);assert.equal(redCount(inspected.images[1]),0);for(let i=0;i<2;i++)await fs.writeFile(root+'/inspect-'+i+'.png',nativeImage.createFromDataURL(inspected.images[i]).toPNG());
 const file={backend:'artcraft',engine:'vectorcraft',format:'AI',path:source,name:'source.ai',fingerprint:imported.fingerprint,width:m.width,height:m.height,artboards:m.artboards,jobs:[],artworkHides:[{objectId:red.objectId,sourceIdentity:red.sourceIdentity,reason:'Synthetic local before/after confirms the complete red group'}],deliveryBoards:m.artboards.map(b=>({name:b.name,...boardFields(b),crop:b.box}))},plan={version:1,records:[],files:[file]};
 const wrong=structuredClone(plan);wrong.files[0].artworkHides[0].sourceIdentity='stale';const rejected=(await workflow.run(wrong,root+'/rejected'))[0];assert.match(rejected.error,/来源/);assert.equal(rejected.output,undefined);
 const missing=structuredClone(plan);missing.files[0].deliveryBoards=missing.files[0].deliveryBoards.slice(1);assert.match((await workflow.run(missing,root+'/missing'))[0].error,/未覆盖图形/);
 const bg=await workflow.background(source,[],{fingerprint:imported.fingerprint,artworkHides:file.artworkHides});assert.equal(redCount(bg),0);
 const receipt=(await workflow.run(plan,root+'/output'))[0];assert.equal(receipt.error,undefined,receipt.error);assert.equal(receipt.delivery.verified,true);assert.equal(receipt.delivery.boards.length,2);
 const reopened=await workflow.document('vectorcraft',receipt.output);try{const after=await reopened.open(receipt.output),nodes=nativeNodes(after.nativeVectorRoots);assert.equal(nodes.get(Number(red.objectId.slice(2))).visible,false);assert.notEqual(nodes.get(Number(blue.objectId.slice(2))).visible,false);assert.deepEqual(after.layers.map(l=>l.original),m.layers.map(l=>l.original));await reopened.exportImage(reopened.directory+'/reopened.png');}finally{reopened.close();}
 for(const b of receipt.delivery.boards){const visual=await require('../photoshop-delivery.cjs').deliveryVisual(receipt,{boardKey:b.boardKey,boardId:b.boardId,crop:b.crop},{nativeImage});assert.equal(visual.deliveryEvidence.jpegPath,b.path);}
 assert.equal(await hashFile(source),imported.fingerprint);await fs.writeFile(root+'/verified.json',JSON.stringify({passed:true,realVectorCraft:true,realUi:false,adobeInvoked:false,duplicateBoards:true,inspectedCrop:inspected.crop,sourceUnchanged:true,identityForgeryRejected:true,missingBoardRejected:true,receipt},null,2));console.log('PASS VectorCraft artwork:',root);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(root,{recursive:true});await fs.writeFile(root+'/error.txt',e.stack);console.error(e);app.exit(1)});
