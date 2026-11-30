'use strict';
const {app,nativeImage,BrowserWindow}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
const {overviewGeometry}=require('../services/artcraft/overview.cjs');
const {hashFile}=require('../photoshop-file-io.cjs');
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const root=path.resolve('work/evidence/overview');await fs.mkdir(root,{recursive:true});
 const directory=await fs.mkdtemp(path.join(root,'vectorcraft-'));
 const workflow=new ArtcraftWorkflow({directory:path.join(directory,'sessions'),nativeImage}),source=path.join(directory,'source.ai');
 const seed=await workflow.document('vectorcraft',source);
 try{
  await seed.session.execute('file.new',{width:160,height:100,name:'Overview'});
  await seed.session.execute('artboard.setProps',{index:0,name:'Same'});
  await seed.session.execute('artboard.new',{x:210,y:30,width:120,height:80,name:'Same'});
  for(const [x,y,text]of [[15,45,'FIRST'],[220,75,'SECOND']])await seed.session.execute('text.create',{text,x,y,font:'Arial',size:18});
  const staged=path.join(seed.directory,'source.ai');await seed.save(staged);await fs.copyFile(staged,source);
 }finally{seed.close();}
 const sourceHash=await hashFile(source),imported=await workflow.read(source);
 assert.deepEqual([imported.metadata.width,imported.metadata.height],[330,110]);
 assert.equal(imported.metadata.artboards.length,2);assert.equal(imported.metadata.layers.length,2);
 for(const layer of imported.metadata.layers)assert.equal(layer.boardNames.length,1);
 const image=nativeImage.createFromDataURL(imported.preview);assert.deepEqual(image.getSize(),{width:330,height:110});
 await fs.writeFile(path.join(directory,'overview.png'),image.toPNG());
 const doc=await workflow.document('vectorcraft',source);
 try{
  await doc.open(source);const outputs=await doc.exportBoards(path.join(doc.directory,'independent'),{format:'png'});
  for(const output of outputs){const actual=image.crop({x:output.box[0],y:output.box[1],width:output.box[2],height:output.box[3]}).toBitmap(),expected=nativeImage.createFromBuffer(await fs.readFile(output.path)).toBitmap();assert.deepEqual(actual,expected);}
 }finally{doc.close();}
 const pixels=image.toBitmap();assert.equal(pixels[(20*330+190)*4+3],0,'gap alpha');
 const hidden=await workflow.background(source,imported.metadata.layers.map(l=>l.id),{fingerprint:sourceHash});
 const background=nativeImage.createFromDataURL(hidden);assert.deepEqual(background.getSize(),image.getSize());
 await fs.writeFile(path.join(directory,'hidden.png'),background.toPNG());
 const window=new BrowserWindow({show:false,width:720,height:300,webPreferences:{contextIsolation:true}});
 try{
  const html='<body style="background:#ddd;font:16px sans-serif"><p>Original: both boards at source coordinates</p><img id="original"><p>Both text objects hidden</p><img id="hidden"></body>';
  await window.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
  await window.webContents.executeJavaScript(`Promise.all([['original',${JSON.stringify(imported.preview)}],['hidden',${JSON.stringify(hidden)}]].map(([id,src])=>new Promise((resolve,reject)=>{const image=document.getElementById(id);image.onload=resolve;image.onerror=reject;image.src=src})))`);
  await fs.writeFile(path.join(directory,'comparison.png'),(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 }finally{window.destroy();}
 for(const b of imported.metadata.artboards){const rect={x:b.box[0],y:b.box[1],width:b.box[2],height:b.box[3]};assert.notDeepEqual(background.crop(rect).toBitmap(),image.crop(rect).toBitmap(),'each board text hidden');}
 assert.equal(await hashFile(source),sourceHash);
 const metadata=structuredClone(imported.metadata);metadata.artboards[1].box[0]=-10;assert.throws(()=>overviewGeometry(metadata),/负坐标/);
 metadata.artboards[1].box[0]=100;assert.throws(()=>overviewGeometry(metadata),/重叠/);
 metadata.artboards[1].box[0]=210.5;assert.throws(()=>overviewGeometry(metadata),/非整数/);
 const records=imported.metadata.layers.map((l,i)=>({id:'r'+i,target:i===0?'NEW ONE':'NEW TWO',digest:require('../core.cjs').hash(i===0?'NEW ONE':'NEW TWO')}));
 const file={path:source,name:'source.ai',fingerprint:sourceHash,engine:'vectorcraft',jobs:imported.metadata.layers.map((l,i)=>({layerId:l.id,original:l.original,target:records[i].target,recordId:records[i].id,font:l.font,size:l.size,minSize:l.size,box:l.box})),deliveryBoards:imported.metadata.artboards.map((b,i)=>({name:'Board '+(i+1),crop:[...b.box]}))};
 const failure=await workflow.run({version:1,records,files:[{...file,deliveryBoards:file.deliveryBoards.slice(0,1)}]},path.join(directory,'output'));
 assert.match(failure[0].error,/未覆盖/);assert.equal(failure[0].output,undefined);
 const receipts=await workflow.run({version:1,records,files:[file]},path.join(directory,'output'));
 assert.equal(receipts[0].error,undefined,JSON.stringify(receipts));const result=receipts[0];
 assert.equal(result.delivery.verified,true);assert.equal(result.delivery.reopened,true);assert.equal(result.jpg,undefined);assert.equal(result.jpgFiles.length,2);
 assert.deepEqual(result.delivery.boards.map(b=>[b.width,b.height]),[[160,100],[120,80]]);
 const delivered=await workflow.document('vectorcraft',result.output);
 try{const reopened=await delivered.open(result.output);assert.deepEqual(reopened.layers.map(l=>l.original),records.map(r=>r.target));}finally{delivered.close();}
 for(const b of result.delivery.boards){
  const visual=await require('../photoshop-delivery.cjs').deliveryVisual(result,{boardName:b.name,crop:b.crop},{nativeImage});assert.equal(visual.deliveryEvidence.jpegPath,b.path);assert.equal(visual.deliveryEvidence.board,b.name);
 }
 assert.notEqual(result.delivery.boards[0].hash,result.delivery.boards[1].hash);assert.equal(await hashFile(source),sourceHash);
 await fs.writeFile(path.join(directory,'delivery.json'),JSON.stringify(receipts,null,2));
 const altered=result.delivery.boards[1];await fs.appendFile(altered.path,'tamper');await assert.rejects(require('../photoshop-delivery.cjs').deliveryVisual(result,{boardName:altered.name,crop:altered.crop},{nativeImage}),/已变化/);
 await fs.writeFile(path.join(directory,'verified.json'),JSON.stringify({sourceHash,boards:imported.metadata.artboards,overviewSize:image.getSize(),perBoardPixels:'equal-to-independent-export',background:'both-boards-hidden',sourceUnchanged:true,run:'two-board-native-reopen-and-verified-delivery',deliveryVisual:'each-board-routed-and-tamper-rejected',visualAcceptance:'pending'},null,2));
 console.log('PASS VectorCraft multi-board overview:',directory);
}).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>app.exit(process.exitCode||0));
