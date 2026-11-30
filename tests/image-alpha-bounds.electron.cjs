const {app,nativeImage}=require('electron'),assert=require('node:assert/strict');
app.whenReady().then(()=>{
 const {alphaBounds}=require('../services/image-alpha-bounds.cjs'),bytes=Buffer.alloc(8*6*4);
 for(let y=2;y<5;y++)for(let x=1;x<6;x++){const offset=(y*8+x)*4;bytes[offset+2]=255;bytes[offset+3]=x===1?1:255;}
 const image=nativeImage.createFromBitmap(bytes,{width:8,height:6,scaleFactor:1});
 assert.deepEqual(alphaBounds(image),{size:[8,6],alpha:[1,2,5,3]});
 assert.deepEqual(alphaBounds(nativeImage.createFromBuffer(image.toPNG())),{size:[8,6],alpha:[1,2,5,3]});
 assert.throws(()=>alphaBounds(nativeImage.createFromBitmap(Buffer.alloc(8*6*4),{width:8,height:6,scaleFactor:1})),/完全透明/);
 console.log(JSON.stringify({passed:true,platform:process.platform,partialAlphaIncluded:true,pngRoundtrip:true,nativeAdobe:false}));app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
