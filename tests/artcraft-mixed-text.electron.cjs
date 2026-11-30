'use strict';
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{hash}=require('../core.cjs'),{hashFile}=require('../photoshop-file-io.cjs'),{boardFields}=require('../board-identity.cjs');
const out=path.resolve('work/evidence/mixed-text-'+Date.now()),target='USD 9999.45',record={id:'r',target,digest:hash(target)};
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const w=new ArtcraftWorkflow({directory:out+'/sessions',nativeImage}),results=[];
 for(const area of [false,true]){
  const source=out+'/'+(area?'area':'point')+'.ai',seed=await w.document('vectorcraft',source);let beforeInk;
  try{
   await seed.session.execute('file.new',{width:1000,height:400});await seed.session.execute('artboard.setProps',{index:0,name:'Same'});await seed.session.execute('artboard.new',{x:1050,y:0,width:1000,height:400,name:'Same'});
   const created=await seed.session.execute('text.create',{x:400,y:150,text:'$A123.45',font:'Arial',size:18,color:'#cc3311',...(area?{area:{width:500,height:180}}:{})}),id=created.id,base=(await seed.text(id)).runs[0].style;
   const runs=[{text:'$',style:{...base,size:18,leading:25,baseline_shift:3,tracking:7}},{text:'A',style:{...base,size:22,leading:27,fill:{type:'solid',color:{model:'rgb',r:0,g:0,b:1}}}},{text:'123',style:{...base,size:40,font_style:'Bold',leading:44,baseline_shift:2,tracking:11}},{text:'.45',style:{...base,size:16,leading:22,fill:{type:'solid',color:{model:'rgb',r:0,g:.5,b:0}}}}];
   await seed.session.execute('text.editRange',{id,start:0,end:8,runs});await seed.session.execute('text.create',{x:1100,y:100,text:'Untouched source',font:'Arial',size:24,color:'#223344'});beforeInk=await seed.inkBounds(id);await seed.save(seed.directory+'/source.ai');await fs.copyFile(seed.directory+'/source.ai',source);
  }finally{seed.close();}
  const imported=await w.read(source),m=imported.metadata,l=m.layers.find(l=>l.original==='$A123.45'),untouched=m.layers.find(l=>l.original==='Untouched source');assert.ok(l.mixedStyleRuns.length===4);assert.deepEqual(l.issues,['混合文字样式尚不支持']);assert.equal(l.supported,false);
  for(const [i,anchor]of ['left','center','right'].entries()){
   const scale=[.75,1.25,1.6][i],edit={layerId:l.id,original:l.original,target,recordId:'r',sourceDigest:record.digest,part:'full',scale,anchor,reason:'Approved native mixed-style scaling and anchor verification',spans:[{text:'USD ',sourceStart:0},{text:'9999',sourceStart:2},{text:'.45',sourceStart:5}]},file={backend:'artcraft',engine:'vectorcraft',format:'AI',path:source,name:path.basename(source),fingerprint:imported.fingerprint,width:m.width,height:m.height,artboards:m.artboards,jobs:[],mixedTextEdits:[edit],deliveryBoards:m.artboards.map(b=>({name:b.name,...boardFields(b),crop:b.box}))},plan={version:1,records:[record],files:[file]},original=structuredClone(plan);
   const bg=await w.background(source,[],{fingerprint:imported.fingerprint,mixedTextEdits:[edit]});assert.deepEqual(plan,original);const receipt=(await w.run(plan,out+'/output'))[0];assert.equal(receipt.error,undefined,receipt.error);assert.equal(receipt.delivery.verified,true);assert.equal(receipt.delivery.boards.length,2);
   const doc=await w.document('vectorcraft',receipt.output);try{
    const after=await doc.open(receipt.output),actual=after.layers.find(a=>a.id===l.id);assert.equal(actual.original,target);assert.deepEqual(after.layers.find(a=>a.id===untouched.id).engineRuns,untouched.engineRuns);assert.deepEqual(after.layers.find(a=>a.id===untouched.id).box,untouched.box);
    const expected=[...target].map((_,n)=>{const sourceStyle=l.engineRuns.find(r=>(n<4?0:n<8?2:5)>=r.start&&(n<4?0:n<8?2:5)<r.end).style;return require('../services/artcraft/mixed-text.cjs').scaledStyle(sourceStyle,scale);});
    for(let n=0;n<target.length;n++){const style=actual.engineRuns.find(r=>n>=r.start&&n<r.end).style;require('../services/artcraft/snapshot.cjs').assertSnapshot(expected[n],style,'mixed character '+n);}
    const ink=await doc.inkBounds(l.id),factor=i/2;assert.ok(Math.abs(ink[0]+ink[2]*factor-beforeInk[0]-beforeInk[2]*factor)<.01);assert.equal(actual.engineNode.kind.xf[5],l.engineNode.kind.xf[5]);const image=(await require('../services/artcraft/overview.cjs').exportOverview(doc,after,nativeImage)).image;assert.ok(nativeImage.createFromDataURL(bg).toBitmap().equals(nativeImage.createFromDataURL(image).toBitmap()));await fs.writeFile(out+'/'+(area?'area':'point')+'-'+anchor+'.png',nativeImage.createFromDataURL(image).toPNG());results.push({area,anchor,scale,beforeInk,ink,receipt,backgroundEqualsReopenedPixels:true,allCharacterStylesVerified:true,unchangedOtherBoard:true});
   }finally{doc.close();}
   if(!i){await assert.rejects(w.background(source,[l.id],{fingerprint:imported.fingerprint,mixedTextEdits:[edit]}),/同时普通改字/);const forged=structuredClone(plan);forged.files[0].mixedTextEdits[0].original='changed';assert.match((await w.run(forged,out+'/forged'))[0].error,/来源/);}
  }
  assert.equal(await hashFile(source),imported.fingerprint);
 }
 await fs.writeFile(out+'/verified.json',JSON.stringify({passed:true,realVectorCraft:true,realUi:false,adobeInvoked:false,sourceUnchanged:true,results},null,2));console.log('PASS VectorCraft mixed text:',out);
}).then(()=>app.exit(0)).catch(async e=>{await fs.mkdir(out,{recursive:true});await fs.writeFile(out+'/error.txt',e.stack);console.error(e);app.exit(1)});
