'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),JSZip=require('jszip');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{createProductCopyEngine}=require('../services/artcraft/product-copy.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const {mappingRecords,productCopyPlan}=require('../sku-product-copy.cjs');
const out=path.resolve('work/evidence/vector-product-copy-'+Date.now());app.setPath('userData',out+'/profile');app.on('window-all-closed',()=>{});
if(!process.env.SPARKIT_VECTORCRAFT_EXE)throw Error('Explicit source VectorCraft executable required');
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const source=out+'/source.ai',workbook=out+'/products.xlsx',workflow=new ArtcraftWorkflow({directory:out+'/sessions',nativeImage}),seed=await workflow.document('vectorcraft',source);
 try{
  await seed.session.execute('file.new',{width:960,height:260});await seed.session.execute('artboard.setProps',{index:0,x:0,y:0,width:300,height:250,name:'Same'});
  for(let i=0;i<3;i++){
   const x=i*330;if(i)await seed.session.execute('artboard.new',{x,y:0,width:300,height:250,name:'Same'});
   const shape=await seed.session.execute('shape.rectangle',{x:x+20,y:20,width:70,height:70});await seed.session.execute('paint.setFill',{color:['#cc3311','#1144cc','#11aa33'][i]});await seed.session.execute('paint.setStroke',{none:true});
   const text=await seed.session.execute('text.create',{x:x+30,y:190,text:i===2?'SKIP KEEP':'$99',font:'Arial',size:28,color:'#223344'});
   if(i<2)await seed.session.execute('text.setRangeStyle',{id:text.id,start:0,end:1,size:16,fill:'#aa1100',baselineShift:3});
   await seed.session.execute('object.group',{ids:[shape.id,text.id]});
  }
  await seed.save(seed.directory+'/source.ai');assert.deepEqual(seed.warnings,[]);await fs.copyFile(seed.directory+'/source.ai',source);
 }finally{seed.close();}
 const zip=new JSZip();zip.file('xl/workbook.xml','<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Products" r:id="s"/></sheets></workbook>');zip.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="s" Target="worksheets/sheet1.xml"/></Relationships>');zip.file('xl/worksheets/sheet1.xml','<worksheet><sheetData>'+[159,259].map((price,i)=>'<row><c r="A'+(i+2)+'" t="inlineStr"><is><t>Same</t></is></c><c r="C'+(i+2)+'"><v>'+price+'</v></c></row>').join('')+'</sheetData></worksheet>');await fs.writeFile(workbook,await zip.generateAsync({type:'nodebuffer'}));
 const nativeProvider=require('../services/artcraft/vector-template.cjs').createVectorProductProvider({workflow}),store=require('../services/sku-product-mappings.cjs').createProductMappings(()=>out+'/mappings',{nativeProvider}),analyzed=await store.analyze({source,workbook,selection:{sheet:'Products',fields:[{key:'price',column:'C'}]}}),mapping=await store.approve({id:analyzed.id,identityDigest:analyzed.report.identityDigest,choices:analyzed.source.boards.map((b,i)=>i===2?{boardId:b.id,action:'skip',reason:'Retain original third board'}:{boardId:b.id,action:'use',rowId:analyzed.report.rows[i].id,reason:'Explicit price row on same-name board'}),skipUnusedRows:true});
 const fingerprint=await hashFile(source),sourceRef={path:source,fingerprint},engine=createProductCopyEngine({workflow,readMapping:id=>store.read(id)}),metadata=await engine.inspect({source:sourceRef,mapping}),records=mappingRecords(mapping);
 assert.equal(metadata.layers.length,2);assert(metadata.layers.every(l=>l.supported));assert.equal(new Set(metadata.layers.map(l=>l.id)).size,2);
 const argsFor=anchor=>({boards:mapping.approved.boards.filter(b=>b.action==='use').map(b=>{const l=metadata.layers.find(l=>l.boardId===b.boardId),record=records.find(r=>r.context.boardId===b.boardId);return {boardId:b.boardId,copyRegion:[0,0,1,1],changes:[{layerId:l.id,original:l.original,recordIds:[record.id],prefix:'$',anchor,spans:[{text:'$',sourceStart:0},{text:record.target,sourceStart:1}],reason:'Approved source price only'}]};})});
 const main=await fs.readFile('main.cjs','utf8'),context={require:require('node:module').createRequire(path.resolve('main.cjs')),path,hashFile,fs,psBusy:false,batchBusy:false,imported:new Map([[source,fingerprint]]),importedMetadata:new Map([[source,{metadata:(await workflow.read(source)).metadata}]]),productMappings:store,vectorProductTemplateEngine:{},craftProductCopyEngine:engine},runMain=require('node:vm').runInNewContext('('+main.slice(main.indexOf('async function runArtboards('),main.indexOf('\nconst agentIntegration=')).trim()+')',context),results=[];
 for(const anchor of ['left','center','right']){
  const plan=productCopyPlan(metadata,mapping,argsFor(anchor),records),result=await runMain({source:sourceRef,plan,directory:out+'/'+anchor});assert.equal(result.engine,'vectorcraft');assert.equal(result.delivery.verified,true);assert.equal(result.boards.length,3);
  const opened=await workflow.document('vectorcraft',result.output),original=await workflow.document('vectorcraft',source);
  try{
   const after=await opened.open(result.output),before=await original.open(source),originals=await original.exportBoards(original.directory+'/source-jpg',{format:'jpg'});
   for(const board of metadata.artboards){
    const output=result.boards.find(b=>b.boardId===board.id),old=before.layers.find(l=>l.boardId===board.id),current=after.layers.find(l=>l.id===old.id),image=nativeImage.createFromBuffer(await fs.readFile(output.image)),reference=nativeImage.createFromBuffer(await fs.readFile(output.sourceImage));assert(image.crop({x:0,y:0,width:300,height:100}).toBitmap().equals(reference.crop({x:0,y:0,width:300,height:100}).toBitmap()));
    if(board.id===3){assert.equal(current.original,'SKIP KEEP');assert.deepEqual(current.engineRuns,old.engineRuns);assert((await fs.readFile(output.image)).equals(await fs.readFile(originals.find(b=>b.id===3).path)));}
    else {assert.equal(current.original,'$'+records.find(r=>r.context.boardId===board.id).target);const factor={left:0,center:.5,right:1}[anchor];assert(Math.abs(old.box[0]+old.box[2]*factor-current.box[0]-current.box[2]*factor)<.05);assert.deepEqual(current.engineRuns.map(r=>r.style),old.engineRuns.map(r=>r.style));}
   }
  }finally{opened.close();original.close();}
  const tampered=structuredClone(plan);tampered.boards[0].changes[0].target='$999';await assert.rejects(engine.validate({source:sourceRef,plan:tampered}),/批准|计划|字段/);assert.equal(await hashFile(source),fingerprint);results.push({anchor,output:result.output,boards:result.boards,saveReopen:true,mixedStyles:true,productPixels:true,skipJpegIdentical:true});
 }
 const savedScans=JSON.parse(JSON.stringify(engine.capture([metadata.productCopyScanId]))),restored=createProductCopyEngine({workflow,readMapping:id=>store.read(id)});restored.restore(savedScans);await restored.validate({source:sourceRef,plan:productCopyPlan(metadata,mapping,argsFor('left'),records)});
 const ui=await require('./helpers/artcraft-product-copy-ui.cjs')({dir:out+'/ui',source,workflow,mapping,args:argsFor('left'),runMain,context,store});assert.equal(ui.projectRecoveryPassed,true);assert.equal(ui.duplicateBoardSelectionPassed,true);
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,errors:[],sourceUnchanged:await hashFile(source)===fingerprint,sameNameBoards:true,restoredScan:true,actualMainFunction:true,ui,results,fullMainStartup:false,adobe:false,externalModel:false},null,2));console.log('PASS Vector product copy:',out);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
