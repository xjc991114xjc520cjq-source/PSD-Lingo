'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{hashFile}=require('../photoshop-file-io.cjs');
const out=path.resolve('work/evidence/mixed-restrictions-'+Date.now());
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const w=new ArtcraftWorkflow({directory:out+'/sessions',nativeImage}),results=[];
 for(const threaded of [false,true]){
  const source=out+'/'+(threaded?'threaded':'overflow')+'.ai',seed=await w.document('vectorcraft',source);
  try{
   await seed.session.execute('file.new',{width:800,height:400});
   const {id}=await seed.session.execute('text.create',{x:40,y:40,text:'$12',font:'Arial',size:18,color:'#cc3311',area:{width:threaded?500:100,height:threaded?120:32}});
   await seed.session.execute('text.setStyle',{id,start:1,end:3,size:24});
   if(threaded)await seed.session.execute('text.thread.add',{from:id,rect:[40,200,500,120]});
   await seed.save(seed.directory+'/source.ai');await fs.copyFile(seed.directory+'/source.ai',source);
  }finally{seed.close();}
  const imported=await w.read(source),m=imported.metadata,l=m.layers.find(l=>l.original==='$12');assert.ok(l?.mixedStyleRuns?.length===2);
  if(threaded)assert.ok(m.nativeVectorThreads.some(t=>t.includes(l.id)&&t.length===2));
  const target=threaded?'USD 9999':'USD '+('9999999999 '.repeat(30)),edit={layerId:l.id,original:l.original,target,scale:1.25,anchor:'left',reason:'Actual native refusal verification',spans:[{text:'USD ',sourceStart:0},{text:target.slice(4),sourceStart:1}]};
  let error;try{await w.background(source,[],{fingerprint:imported.fingerprint,mixedTextEdits:[edit]});}catch(e){error=e.message;}
  assert.ok(error,'Unsafe mixed candidate must not produce a successful preview');assert.match(error,threaded?/线程|限制/:/overflow|fit|差异|超出/i);assert.equal(await hashFile(source),imported.fingerprint);results.push({threaded,error,sourceUnchanged:true});
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,realVectorCraft:true,adobeInvoked:false,results},null,2));console.log('PASS native mixed restrictions:',out);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
