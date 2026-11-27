// Real Electron nativeImage decoding/cropping; no Adobe, customer files or model calls.
const {app,nativeImage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {boardFields}=require('../board-identity.cjs');
const out=process.env.SPARKIT_NATIVE_OUTPUT;if(!out)throw Error('Set SPARKIT_NATIVE_OUTPUT');
app.whenReady().then(async()=>{
 await fs.mkdir(out,{recursive:true});const output=path.join(out,'independent-fixture.bin');await fs.writeFile(output,'Synthetic delivery fixture');
 const specs=[{name:'Same',boardId:1,crop:[0,0,160,100]},{name:'Same',boardId:2,crop:[210,30,120,80]}].map(b=>({...b,...boardFields(b)}));
 const boards=[];for(const [i,b]of specs.entries()){const [,,width,height]=b.crop,bitmap=Buffer.alloc(width*height*4);for(let p=0;p<width*height;p++){bitmap[p*4]=i?210:10;bitmap[p*4+1]=p%width<width/2?30:70;bitmap[p*4+2]=i?10:210;bitmap[p*4+3]=255;}const image=nativeImage.createFromBitmap(bitmap,{width,height}),dest=path.join(out,'board-'+b.boardId+'.jpg');await fs.writeFile(dest,image.toJPEG(100));boards.push({...b,path:dest});}
 const evidence=[];for(const format of ['illustrator','photoshop']){
  const api=require('../'+format+'-delivery.cjs'),result={output,delivery:{reopened:true,boards:structuredClone(boards).reverse()}};await api.verifyDelivery(result,{expectedBoards:specs});assert.equal(result.delivery.verified,true);
  for(const spec of specs){const visual=await api.deliveryVisual(result,{boardKey:spec.boardKey,crop:spec.crop}),image=nativeImage.createFromDataURL(visual.dataURL),pixel=image.toBitmap();assert.equal(visual.deliveryEvidence.boardKey,spec.boardKey);assert.equal(visual.deliveryEvidence.boardId,spec.boardId);assert.deepEqual(image.getSize(),{width:spec.crop[2],height:spec.crop[3]});assert.ok(spec.boardId===1?pixel[2]>pixel[0]+100:pixel[0]>pixel[2]+100,'wrong same-name image');const detail=await api.deliveryVisual(result,{boardId:spec.boardId,crop:[spec.crop[0]+5,spec.crop[1]+5,20,15]});assert.deepEqual(nativeImage.createFromDataURL(detail.dataURL).getSize(),{width:20,height:15});evidence.push({format,...spec,jpegPath:visual.deliveryEvidence.jpegPath});}
  await assert.rejects(api.deliveryVisual(result,{boardName:'Same'}),/不唯一/);const byCrop=await api.deliveryVisual(result,{boardName:'Same',crop:specs[1].crop});assert.equal(byCrop.deliveryEvidence.boardId,2);
  const one={output,delivery:{reopened:true,boards:[structuredClone(boards[1])]}};await api.verifyDelivery(one,{expectedBoards:[specs[1]]});assert.equal((await api.deliveryVisual(one,{boardName:'Same'})).deliveryEvidence.boardId,2);
  await assert.rejects(api.verifyDelivery({output,delivery:{reopened:true,boards:[structuredClone(boards[0])]}},{expectedBoards:specs}),/数量|范围/);
 }
 await fs.writeFile(path.join(out,'verified.json'),JSON.stringify({passed:true,actualElectronImageRouting:true,duplicateNamesPreserved:true,reversedDeliveryOrder:true,singleBoard:true,evidence},null,2));
}).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>app.exit(process.exitCode||0));
