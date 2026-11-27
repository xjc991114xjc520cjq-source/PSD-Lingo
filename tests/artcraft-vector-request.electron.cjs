'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const out=path.resolve('work/evidence/vector-request-'+Date.now());if(!process.env.SPARKIT_VECTORCRAFT_EXE)throw Error('Explicit source VectorCraft required');
app.setPath('userData',out+'/profile');app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const workflow=new(require('../services/artcraft/workflow.cjs').ArtcraftWorkflow)({directory:out+'/sessions',nativeImage}),source=out+'/source.ai',doc=await workflow.document('vectorcraft',source);
 try{
  await doc.session.execute('file.new',{width:640,height:400});const text=await doc.session.execute('text.create',{text:'Nested 1000Hz',x:40,y:80,font:'Arial',size:24,color:'#102030'}),base=(await doc.text(text.id)).runs[0].style;
  await doc.session.execute('text.editRange',{id:text.id,start:0,end:13,runs:[{text:'Nested ',style:base},{text:'1000Hz',style:{...base,size:28,font_style:'Bold',fill:{type:'solid',color:{model:'rgb',r:.137,g:.267,b:.667}}}}]});
  const shape=await doc.session.execute('shape.rectangle',{x:20,y:25,width:30,height:20});await doc.session.execute('paint.setFill',{color:'#cc3311'});await doc.session.execute('paint.setStroke',{none:true});const group=await doc.session.execute('object.group',{ids:[text.id,shape.id]});const second=await doc.session.execute('shape.rectangle',{x:90,y:25,width:20,height:20});await doc.session.execute('paint.setFill',{color:'#1133cc'});await doc.session.execute('object.group',{ids:[group.id,second.id]});
  await doc.session.execute('text.create',{text:'Root untouched',x:30,y:330,font:'Arial',size:20,color:'#000000'});await doc.save(doc.directory+'/source.ai');assert.deepEqual(doc.warnings,[]);await fs.copyFile(doc.directory+'/source.ai',source);
 }finally{doc.close();}
 const metadata=(await workflow.read(source)).metadata,mixed=metadata.layers.find(l=>l.original==='Nested 1000Hz');assert(mixed.enginePath.length>=3);assert.equal(mixed.mixedStyleRuns.length,2);
 const {validatePlan,hash}=require('../core.cjs'),{hashFile}=require('../photoshop-file-io.cjs'),sourceText=(await fs.readFile('main.cjs','utf8')).replace(/\r\n/g,'\n'),mainRequire=require('node:module').createRequire(path.resolve('main.cjs'));
 const context={require:mainRequire,path,fs,hash,hashFile,validatePlan,psBusy:false,batchBusy:false,imported:new Map(),importedMetadata:new Map(),protectedAction(){},actualMetadata:async f=>(await workflow.read(f.path,{preview:false})).metadata,craft:()=>workflow,illustrator:{isIllustrator:require('../illustrator.cjs').isIllustrator,runPlan:()=>assert.fail('Adobe must stay unused')},executePhotoshopPlan:()=>assert.fail('Adobe must stay unused'),...require('../native-text-objects.cjs'),...require('../container-edit.cjs'),...require('../container-extraction.cjs'),...require('../artwork-visibility.cjs')};
 const check=sourceText.slice(sourceText.indexOf('async function checkPlan('),sourceText.indexOf('\napp.whenReady()',sourceText.indexOf('async function checkPlan(')));
 // Select only the actual function, excluding adjacent main initialization.
 const run=sourceText.slice(sourceText.indexOf('async function runPhotoshop('),sourceText.indexOf('\nasync function finalizeLanguageBatchLearning'));
 vm.createContext(context);vm.runInContext(check+'\n'+run+'\nthis.runExport=runPhotoshop',context);
 await require('./helpers/artcraft-request-flow-ui.cjs')({out,source,workflow,context,vector:true,runExport:context.runExport,runMain:()=>assert.fail('Vector ordinary copy must not use Photo native text route')});
 const evidence=JSON.parse(await fs.readFile(out+'/request-flow/verified.json','utf8')),final=await workflow.read(evidence.output.results[0].output,{preview:false}),before=await workflow.read(evidence.source.path,{preview:false});
 assert.deepEqual(final.metadata.layers.map(l=>l.original).sort(),['Nested 8000Hz','Root retained','Sale 11.20','Sale\n11.20'].sort());
 const original=before.metadata.layers.find(l=>l.original==='Nested 1000Hz'),actual=final.metadata.layers.find(l=>l.id===original.id);assert.equal(actual.original,'Nested 8000Hz');assert.deepEqual(actual.enginePath,original.enginePath);assert.deepEqual(actual.engineRuns.map(r=>r.style),original.engineRuns.map(r=>r.style));assert.deepEqual(actual.engineRuns.map(r=>r.text),['Nested ','8000Hz']);
 await fs.writeFile(out+'/native-reopened.json',JSON.stringify({passed:true,exactTargets:true,mixedAllStylesPreserved:true,originalObjectAndGroupPathPreserved:true,enginePath:actual.enginePath,source:evidence.source,output:evidence.output.results[0].output,mixedRuns:actual.engineRuns},null,2));
 console.log('PASS Vector demand lifecycle:',out);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
