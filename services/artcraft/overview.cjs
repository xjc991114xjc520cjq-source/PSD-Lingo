'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const MAX_PIXELS=16000000;
function overviewGeometry(metadata){
 const boards=metadata.artboards;
 if(!boards?.length)throw Error('多画板预览缺少画板边界');
 for(const b of boards)if(!Array.isArray(b.box)||b.box.length!==4||!b.box.every(Number.isSafeInteger)||b.box[0]<0||b.box[1]<0||b.box[2]<=0||b.box[3]<=0)throw Error('多画板预览暂不接受负坐标或非整数画板边界');
 for(let i=0;i<boards.length;i++)for(let j=0;j<i;j++){
  const a=boards[i].box,b=boards[j].box;
  if(a[0]<b[0]+b[2]&&b[0]<a[0]+a[2]&&a[1]<b[1]+b[3]&&b[1]<a[1]+a[3])throw Error('多画板预览暂不接受重叠画板');
 }
 const width=Math.max(metadata.width,...boards.map(b=>b.box[0]+b.box[2])),height=Math.max(metadata.height,...boards.map(b=>b.box[1]+b.box[3]));
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0||!Number.isSafeInteger(width*height))throw Error('多画板预览边界超出安全数值范围');
 return {width,height};
}
function previewGeometry({width,height}){
 const scale=Math.min(1,4096/Math.max(width,height),Math.sqrt(MAX_PIXELS/(width*height)));
 return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))};
}
async function exportOverview(doc,metadata,nativeImage,{readOnlyImport=false}={}){
 const {width,height}=overviewGeometry(metadata);
 const preview=previewGeometry({width,height});
 if(!nativeImage)throw Error('多画板整体预览需要图片解码与合成支持');
 const directory=path.join(doc.directory,'overview-boards');
 const outputs=readOnlyImport?await doc.exportInspectedBoards(directory,metadata,{format:'png'}):await doc.exportBoards(directory,{format:'png'});
 require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'png');
 if(outputs.length!==metadata.artboards.length)throw Error('多画板预览导出数量不符');
 // Bound only the display bitmap. Metadata and native per-board exports retain
 // source dimensions; large empty gaps must never allocate a full-canvas bitmap.
 const bitmap=Buffer.alloc(preview.width*preview.height*4);
 for(let i=0;i<outputs.length;i++){
  const output=outputs[i],board=metadata.artboards[i];
  if(output.id!==board.id||JSON.stringify(output.box)!==JSON.stringify(board.box))throw Error('多画板预览导出顺序或边界变化');
  const image=nativeImage.createFromBuffer(await fs.readFile(output.path)),size=image.getSize();
  if(image.isEmpty()||size.width!==board.box[2]||size.height!==board.box[3])throw Error('多画板预览实际像素尺寸与画板不符');
  const left=Math.floor(board.box[0]*preview.width/width),top=Math.floor(board.box[1]*preview.height/height);
  const right=Math.min(preview.width,Math.max(left+1,Math.floor((board.box[0]+board.box[2])*preview.width/width)));
  const bottom=Math.min(preview.height,Math.max(top+1,Math.floor((board.box[1]+board.box[3])*preview.height/height)));
  const targetWidth=right-left,targetHeight=bottom-top;
  if(targetWidth<=0||targetHeight<=0)throw Error('画板缩略图边界无效');
  const scaled=targetWidth===size.width&&targetHeight===size.height?image:image.resize({width:targetWidth,height:targetHeight,quality:'best'});
  const pixels=scaled.toBitmap({scaleFactor:1});
  if(pixels.length!==targetWidth*targetHeight*4)throw Error('多画板预览像素缓冲区不完整');
  for(let y=0;y<targetHeight;y++)pixels.copy(bitmap,((y+top)*preview.width+left)*4,y*targetWidth*4,(y+1)*targetWidth*4);
 }
 const image=nativeImage.createFromBitmap(bitmap,{width:preview.width,height:preview.height,scaleFactor:1});
 if(image.isEmpty())throw Error('多画板整体预览合成失败');
 return {width,height,previewWidth:preview.width,previewHeight:preview.height,image:image.toDataURL(),outputs};
}
module.exports={overviewGeometry,previewGeometry,exportOverview};
