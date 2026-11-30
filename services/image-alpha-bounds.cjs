const fs=require('node:fs/promises');
function alphaBounds(image){if(image.isEmpty())throw Error('替换图片无法解码');const {width,height}=image.getSize(),bytes=image.toBitmap();let left=width,top=height,right=-1,bottom=-1;for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(bytes[(y*width+x)*4+3]>0){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}if(right<left)throw Error('图片完全透明，没有可见内容');return {size:[width,height],alpha:[left,top,right-left+1,bottom-top+1]};}
async function readAlpha(file,nativeImage=require('electron').nativeImage){return alphaBounds(nativeImage.createFromBuffer(await fs.readFile(file)));}
module.exports={alphaBounds,readAlpha};
