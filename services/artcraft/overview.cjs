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
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0||width*height>MAX_PIXELS)throw Error('多画板预览超出当前完整像素合成上限');
 return {width,height};
}
async function exportOverview(doc,metadata,nativeImage){
 const {width,height}=overviewGeometry(metadata);
 if(!nativeImage)throw Error('多画板整体预览需要图片解码与合成支持');
 const outputs=await doc.exportBoards(path.join(doc.directory,'overview-boards'),{format:'png'});
 if(doc.exportWarnings.length)throw Error('多画板预览导出报告格式差异：'+doc.exportWarnings.join('；'));
 if(outputs.length!==metadata.artboards.length)throw Error('多画板预览导出数量不符');
 // Disjoint boards are copied without rescaling. Gaps retain alpha=0; source coordinates stay intact.
 const bitmap=Buffer.alloc(width*height*4);
 for(let i=0;i<outputs.length;i++){
  const output=outputs[i],board=metadata.artboards[i];
  if(output.id!==board.id||JSON.stringify(output.box)!==JSON.stringify(board.box))throw Error('多画板预览导出顺序或边界变化');
  const image=nativeImage.createFromBuffer(await fs.readFile(output.path)),size=image.getSize();
  if(image.isEmpty()||size.width!==board.box[2]||size.height!==board.box[3])throw Error('多画板预览实际像素尺寸与画板不符');
  const pixels=image.toBitmap({scaleFactor:1});
  if(pixels.length!==size.width*size.height*4)throw Error('多画板预览像素缓冲区不完整');
  for(let y=0;y<size.height;y++)pixels.copy(bitmap,((y+board.box[1])*width+board.box[0])*4,y*size.width*4,(y+1)*size.width*4);
 }
 const image=nativeImage.createFromBitmap(bitmap,{width,height,scaleFactor:1});
 if(image.isEmpty())throw Error('多画板整体预览合成失败');
 return {width,height,image:image.toDataURL(),outputs};
}
module.exports={overviewGeometry,exportOverview};
