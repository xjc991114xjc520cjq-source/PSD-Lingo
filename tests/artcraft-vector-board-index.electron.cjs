'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{createVectorBoardIndex}=require('../services/artcraft/vector-board-index.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const {createVectorInventoryReader}=require('../services/artcraft/vector-template-inventory.cjs');
if(!process.env.SPARKIT_VECTORCRAFT_EXE)throw Error('Explicit source binary required');
app.whenReady().then(async()=>{
 const directory=path.resolve('work/evidence/vector-board-index-'+Date.now());await fs.mkdir(directory,{recursive:true});
 const workflow=new ArtcraftWorkflow({directory,nativeImage}),source=path.join(directory,'source.ai'),seed=await workflow.document('vectorcraft',source);
 try{
  await seed.session.execute('file.new',{width:600,height:400});await seed.session.execute('artboard.setProps',{index:0,name:'Same'});await seed.session.execute('artboard.new',{x:650,y:40,width:450,height:300,name:'Same'});
  const text=await seed.session.execute('text.create',{x:30,y:100,text:'Stable source',font:'Arial',size:24}),shape=await seed.session.execute('shape.rectangle',{x:20,y:50,width:220,height:80});await seed.session.execute('paint.setFill',{color:'#11aa33'});const group=await seed.session.execute('object.group',{ids:[text.id,shape.id]});await seed.session.execute('layer.setProps',{id:group.id,name:'Footer'});
  const hidden=await seed.session.execute('shape.rectangle',{x:680,y:80,width:40,height:40});await seed.session.execute('layer.setProps',{id:hidden.id,name:'Hidden locked second',visible:false,locked:true});
  await seed.save(seed.directory+'/source.ai');await fs.copyFile(seed.directory+'/source.ai',source);
 }finally{seed.close();}
 const read=createVectorBoardIndex({workflow}),hash=await hashFile(source),a=await read(source),b=await read(source);
 assert.deepEqual(a,b,'separate native sessions must return identical index');assert.equal(await hashFile(source),hash);assert.equal(a.fingerprint,hash);assert.equal(a.format,'AI');assert.deepEqual(a.boards.map(b=>[b.id,b.name,b.box]),[[1,'Same',[0,0,600,400]],[2,'Same',[650,40,450,300]]]);
 const controller=new AbortController();controller.abort();await assert.rejects(read(source,{signal:controller.signal}),/abort/i);await assert.rejects(read(source+'.psd'),/AI/);
 const readInventory=createVectorInventoryReader({workflow}),image=path.join(directory,'reference.jpg'),inv=await readInventory(source,{image}),invAgain=await readInventory(source);
 assert.deepEqual(inv,invAgain);assert.equal(inv.engine,'vectorcraft');const label=inv.objects.find(o=>o.original==='Stable source'),footer=inv.objects.find(o=>o.name==='Footer');assert(label);assert.equal(label.boardId,1);assert.equal(label.kind,'text');assert(label.engineRuns.length);assert(label.styles.textStyleRange.length);assert.equal(footer.kind,'group');assert(label.nativePath.length>footer.nativePath.length);assert(footer.nativePath.every((v,i)=>label.nativePath[i]===v));
 const second=await readInventory(source,{boardIds:[2]});assert.equal(second.objects.length,1);assert.equal(second.objects[0].name,'Hidden locked second');assert.equal(second.objects[0].visible,false);assert.equal(second.objects[0].locked,true);assert.equal(second.objects[0].shape,true);await assert.rejects(readInventory(source,{boardIds:[3]}),/身份/);assert.equal((await fs.readFile(image)).readUInt16BE(),0xffd8);assert.equal(await hashFile(source),hash);
 const copyDoc=await workflow.document('vectorcraft',source);let copyReopened;const copyEvidence={};
 try{
  const original=await copyDoc.open(source),sourceImages=await copyDoc.exportBoards(copyDoc.directory+'/before',{format:'png'}),{nativeNodes}=require('../services/artcraft/artwork.cjs'),canonical=n=>{const {id,...rest}=n;return {...rest,...(n.kind?.children?{kind:{...n.kind,children:n.kind.children.map(canonical)}}:{})};};
  const roots=original.nativeVectorRoots.flatMap(n=>n.kind.type==='layer'?n.kind.children:[n]);assert.equal(roots.length,2);
  await copyDoc.session.execute('file.new',{width:600,height:400});await copyDoc.session.execute('artboard.setProps',{index:0,name:'Same'});await copyDoc.session.execute('artboard.new',{x:650,y:40,width:450,height:300,name:'Same'});
  const copied=await copyDoc.session.execute('edit.dropSelection',{sourceDocument:original.raw.uid,ids:roots.map(n=>n.id),grab:[0,0],at:[0,0]}),expected=await copyDoc.inspect(),byId=nativeNodes(expected.nativeVectorRoots);assert.equal(copied.ids.length,roots.length);
  for(let i=0;i<roots.length;i++)assert.deepEqual(canonical(byId.get(copied.ids[i])),canonical(roots[i]),'cross-document copy preserves complete native subtree including hidden/locked flags');
  const saved=copyDoc.directory+'/copied.ai';await copyDoc.save(saved);copyReopened=await workflow.document('vectorcraft',saved);const reopened=await copyReopened.open(saved);require('../services/artcraft/snapshot.cjs').assertSnapshot(require('../services/artcraft/snapshot.cjs').snapshot(expected),require('../services/artcraft/snapshot.cjs').snapshot(reopened));
  const afterImages=await copyReopened.exportBoards(copyReopened.directory+'/after',{format:'png'});for(let i=0;i<sourceImages.length;i++)assert(nativeImage.createFromBuffer(await fs.readFile(sourceImages[i].path)).toBitmap().equals(nativeImage.createFromBuffer(await fs.readFile(afterImages[i].path)).toBitmap()),'copied board native save/reopen pixels');
  await copyDoc.verifySource();copyEvidence.nativeSubtreesPreserved=true;copyEvidence.savedReopened=true;copyEvidence.boardPixelsEqual=true;copyEvidence.output=saved;
 }finally{copyReopened?.close();copyDoc.close();}
 const edit=await workflow.document('vectorcraft',source);try{await edit.open(source);await edit.session.execute('artboard.setProps',{index:1,x:660});await edit.save(edit.directory+'/changed.ai');await fs.copyFile(edit.directory+'/changed.ai',source);}finally{edit.close();}
 const changed=await read(source);assert.notEqual(changed.structureDigest,a.structureDigest);assert.notEqual(changed.fingerprint,a.fingerprint);assert.equal(changed.boards[1].box[0],660);
 const result={passed:true,errors:[],source,index:a,changed,inventory:inv,image,copyEvidence,sourceUnchangedByRead:true,independentSessionsStable:true};await fs.writeFile(path.join(directory,'verified.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({passed:true,directory}));
}).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1);});
