'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),JSZip=require('jszip');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{createProductCopyEngine}=require('../services/artcraft/product-copy.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const {mappingRecords,productCopyPlan}=require('../sku-product-copy.cjs');
const out=path.resolve('work/evidence/craft-product-copy-'+Date.now());app.setPath('userData',out+'/profile');app.on('window-all-closed',()=>{});
if(!process.env.SPARKIT_PHOTOCRAFT_EXE)throw Error('Explicit source PhotoCraft executable required');
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const results=[],uiReports=[];
 for(const extension of ['psd','psb']){
  const dir=out+'/'+extension,source=dir+'/source.'+extension,workbook=dir+'/products.xlsx',workflow=new ArtcraftWorkflow({directory:dir+'/sessions',nativeImage}),seed=await workflow.document('photocraft',source);await fs.mkdir(dir,{recursive:true});
  try{
   await seed.session.execute('file.new',{width:800,height:230});
   for(let i=0;i<3;i++){
    const x=i*270,board=await seed.session.execute('layer.new.artboard',{name:['N9 White','N9 Blue','Spare'][i],rect:[x,0,250,220],background:'white'});
    const shape=await seed.session.execute('shape.create',{kind:'rect',rect:[x+10,10,70,70],fill:i===0?'#cc3311':i===1?'#1144cc':'#11aa33',name:'Product pixels '+i});
    await seed.session.execute('layer.moveTo',{layer:shape.layer,target:board.layer,position:'into'});
    const text=await seed.session.execute('type.create',{x:x+30,y:150,text:i===2?'SKIP KEEP':'$99',font:'Arial',size:28,color:'#223344'});
    await seed.session.execute('layer.moveTo',{layer:text.layer,target:board.layer,position:'into'});
    if(i<2)await seed.session.execute('type.setStyle',{layer:text.layer,range:[0,1],size:16,color:'#aa1100',baselineShift:3});
   }
   await seed.save(seed.directory+'/source.'+extension);await fs.copyFile(seed.directory+'/source.'+extension,source);
  }finally{seed.close();}
  const z=new JSZip();z.file('xl/workbook.xml','<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Products" r:id="s"/></sheets></workbook>');z.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="s" Target="worksheets/sheet1.xml"/></Relationships>');z.file('xl/worksheets/sheet1.xml','<worksheet><sheetData>'+['White','Blue'].map((v,i)=>'<row>'+['N9 '+v,'N9','199'].map((t,j)=>`<c r="${String.fromCharCode(65+j)}${i+2}" t="inlineStr"><is><t>${t}</t></is></c>`).join('')+'</row>').join('')+'</sheetData></worksheet>');await fs.writeFile(workbook,await z.generateAsync({type:'nodebuffer'}));
  const store=require('../services/sku-product-mappings.cjs').createProductMappings(()=>dir+'/mappings'),mapping=await store.analyze({source,workbook,selection:{sheet:'Products',nameColumn:'A',codeColumn:'B',fields:[{key:'price',column:'C'}]}});
  const approved=await store.approve({id:mapping.id,identityDigest:mapping.report.identityDigest,choices:mapping.report.boards.map(b=>({boardId:b.boardId,action:b.name==='Spare'||b.boardName==='Spare'?'skip':'use',rowId:mapping.report.rows.find(r=>r.name===(b.name||b.boardName))?.id,reason:'Approved product price fixture'}))});
  const original=await hashFile(source),engine=createProductCopyEngine({workflow,readMapping:id=>store.read(id)}),sourceRef={path:source,fingerprint:original};
  const main=await fs.readFile('main.cjs','utf8'),start=main.indexOf('async function runArtboards('),end=main.indexOf('\nconst agentIntegration=',start),context={require,path,hashFile,fs,psBusy:false,batchBusy:false,imported:new Map([[source,original]]),importedMetadata:new Map([[source,{metadata:{backend:'artcraft'}}]]),productMappings:store,craftProductCopyEngine:engine};
  const runMain=require('node:vm').runInNewContext('('+main.slice(start,end).trim()+')',context);
  await assert.rejects(runMain({source:sourceRef,metadataOnly:true}),/尚未接通/);assert.equal(context.psBusy,false);
  context.psBusy=true;await assert.rejects(runMain({source:sourceRef,metadataOnly:true,productMapping:approved.id}),/正在运行/);context.psBusy=false;
  const metadata=await runMain({source:sourceRef,metadataOnly:true,productMapping:approved.id});assert.equal(context.psBusy,false);
  assert.equal(metadata.layers.length,2);assert.equal(metadata.productCopyScanIssues.length,0);assert.ok(metadata.artboards.some(b=>b.id!==b.nativeRuntimeId));
  const records=mappingRecords(approved),baseArgs={boards:approved.approved.boards.filter(b=>b.action==='use').map(b=>{const l=metadata.layers.find(l=>l.boardId===b.boardId);assert.equal(l.original,'$99');return {boardId:b.boardId,copyRegion:[0,0,1,1],changes:[{layerId:l.id,original:l.original,recordIds:[records.find(r=>r.context.boardId===b.boardId).id],prefix:'$',spans:[{text:'$',sourceStart:0},{text:'199',sourceStart:1}],anchor:'right',reason:'Approved workbook price'}]};})};
  for(const anchor of ['left','center','right']){
   const args=structuredClone(baseArgs);for(const b of args.boards)b.changes[0].anchor=anchor;const plan=productCopyPlan(metadata,approved,args,records);
   const forged=structuredClone(plan);forged.boards.find(b=>b.changes.length).changes[0].target='$999';await assert.rejects(engine.run({source:{path:source,fingerprint:original},plan:forged,directory:dir+'/forged'}),/批准字段/);
   const resumed=createProductCopyEngine({workflow,readMapping:id=>store.read(id)});resumed.restore(JSON.parse(JSON.stringify(engine.capture([metadata.productCopyScanId]))));
   context.craftProductCopyEngine=resumed;const result=await runMain({source:sourceRef,plan,directory:dir+'/'+anchor});assert.equal(context.psBusy,false);assert.equal(result.reopened,true);assert.equal(result.delivery.verified,true);assert.equal(result.boards.length,3);assert.equal(result.visualAcceptance,'pending');
   assert.equal((await runMain({source:sourceRef,plan,prepared:result})).reused,true);const damaged=structuredClone(result);damaged.artifactFingerprints[0].hash='invalid';await assert.rejects(runMain({source:sourceRef,plan,prepared:damaged}),/核验图已变化/);assert.equal(context.psBusy,false);
   const opened=await workflow.document('photocraft',result.output),originalDoc=await workflow.document('photocraft',source);
   try{
    const after=await opened.open(result.output),before=await originalDoc.open(source);
    for(const b of metadata.artboards){const outputBoard=result.boards.find(v=>v.boardId===b.id),nativeBoard=after.artboards.find(a=>a.id===outputBoard.nativeBoardId),old=before.layers.find(l=>l.enginePath.includes(b.nativeRuntimeId)),current=after.layers.find(l=>l.enginePath.includes(nativeBoard.id));assert.ok(old&&current);
     const img=nativeImage.createFromBuffer(await fs.readFile(outputBoard.image));assert.deepEqual(img.getSize(),{width:250,height:220});const originalImage=nativeImage.createFromBuffer(await fs.readFile(outputBoard.sourceImage));assert.ok(img.crop({x:0,y:0,width:250,height:90}).toBitmap().equals(originalImage.crop({x:0,y:0,width:250,height:90}).toBitmap()),'Product imagery outside text must keep identical pixels');
     if(b.name==='Spare'){assert.equal(current.original,'SKIP KEEP');assert.deepEqual(current.engineRuns,old.engineRuns);assert.deepEqual(current.box,old.box);const beforeExports=await originalDoc.exportBoards(originalDoc.directory+'/before',{format:'jpg'});assert.ok((await fs.readFile(beforeExports.find(v=>v.id===b.nativeRuntimeId).path)).equals(await fs.readFile(outputBoard.image)),'Skipped board JPEG must be byte-identical');}
     else {assert.equal(current.original,'$199');const factor={left:0,center:.5,right:1}[anchor];assert.ok(Math.abs(old.box[0]+old.box[2]*factor-current.box[0]-current.box[2]*factor)<=1.01,'Actual glyph anchor preserved');for(let i=0;i<4;i++){const style=current.engineRuns.find(r=>r.start<=i&&r.end>i).style,sourceStyle=old.engineRuns.find(r=>r.start<=(i?1:0)&&r.end>(i?1:0)).style;assert.deepEqual(style,sourceStyle);}assert.equal(current.engineText.transform[5],old.engineText.transform[5]);}
    }
   }finally{opened.close();originalDoc.close();}
   assert.equal(await hashFile(source),original);results.push({extension,anchor,realSaveReopen:true,allCharacterStyles:true,glyphAnchor:true,threeBoardJpg:true,skipUnchanged:true,productPixelsUnchanged:true,restoredScan:true,forgedPlanRejected:true,sourceUnchanged:true,actualMainFunction:true,preparedRevalidated:true,output:result.output});
  }
  const confined=structuredClone(baseArgs);for(const b of confined.boards){const l=metadata.layers.find(l=>l.id===b.changes[0].layerId),board=metadata.artboards.find(a=>a.id===b.boardId);b.copyRegion=[(l.box[0]-board.box[0])/board.box[2],(l.box[1]-board.box[1])/board.box[3],l.box[2]/board.box[2],l.box[3]/board.box[3]];}await assert.rejects(engine.run({source:sourceRef,plan:productCopyPlan(metadata,approved,confined,records),directory:dir+'/overflow'}),/实际字形超出/);
  if(extension==='psd'){context.craftProductCopyEngine=engine;const ui=await require('./helpers/artcraft-product-copy-ui.cjs')({dir,source,workflow,mapping:approved,args:baseArgs,runMain,context,store});uiReports.push({extension,configurePreviewDeliveryPassed:ui.configurePreviewDeliveryPassed,undoRedoPassed:ui.undoRedoPassed,projectRecoveryPassed:ui.projectRecoveryPassed,recoveryError:ui.recoveryError,evidence:dir+'/ui-verified.json'});}
  const plan=productCopyPlan(metadata,approved,baseArgs,records);await fs.appendFile(workbook,Buffer.from([0]));await assert.rejects(engine.run({source:{path:source,fingerprint:original},plan,directory:dir+'/stale'}),/已变化/);
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,scope:'native-product-copy-only',completeProductWorkflow:false,realPhotoCraft:true,adobeInvoked:false,externalModel:false,fullMainProcess:false,nestedObjects:false,overflowRefused:true,uiReports,results},null,2));console.log('PASS native Craft product copy; shared UI undo/recovery remain incomplete:',out);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
