'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {boardKey,boardFields}=require('../../board-identity.cjs');
const sameBox=(a,b)=>Array.isArray(a)&&a.length===4&&a.every((v,i)=>Math.abs(v-b[i])<.01);
function deliverySelection(file,metadata){
 const boards=metadata.artboards;
 const requested=file.deliveryBoards||boards.map(b=>({name:b.name||'画板',...boardFields(b),crop:[...b.box]}));
 require('../../photoshop-delivery.cjs').validateBoards(requested);
 const selection=requested.map(b=>{
  const matches=boards.map((board,index)=>({board,index})).filter(x=>sameBox(b.crop,x.board.box));
  if(matches.length!==1)throw Error('ArtCraft 交付范围必须对应唯一完整画板；局部裁切尚待验收：'+b.name);
  const actual=matches[0].board;
  if(b.boardKey&&b.boardKey!==boardKey(actual)||b.boardId!=null&&String(b.boardId)!==String(actual.id))throw Error('ArtCraft 交付画板身份与实际边界不一致');
  return {...b,...boardFields(actual),crop:[...b.crop],index:matches[0].index};
 });
 if(new Set(selection.map(b=>b.index)).size!==selection.length)throw Error('ArtCraft 交付画板重复');
 const edits=[...(file.jobs||[]),...(file.mixedTextEdits||[]),...(file.typographyEdits||[]),...(file.textActions||[])];
 for(const edit of edits){
  const layer=edit.nativeCreation?boardFields(require('./creation.cjs').creationBoard(edit,metadata)):metadata.layers.find(l=>l.id===edit.layerId);
  if(!layer||!layer.boardKey&&layer.boardId==null||!selection.some(b=>boardKey(b)===boardKey({boardKey:layer.boardKey,boardId:layer.boardId})))throw Error('ArtCraft 交付范围未覆盖修改对象的独立画板：'+edit.layerId);
 }
 for(const edit of file.artworkHides||[]){const object=metadata.artworkObjects?.find(o=>o.objectId===edit.objectId);if(!object||!selection.some(b=>boardKey(b)===boardKey(object)))throw Error('ArtCraft 交付范围未覆盖图形对象的独立画板：'+edit.objectId);}
 for(const edit of file.containerEdits||[]){const object=metadata.containers?.find(o=>o.id===edit.layerId);if(!object||!selection.some(b=>boardKey(b)===boardKey(object)))throw Error('ArtCraft 交付范围未覆盖容器的独立画板：'+edit.layerId);}
 for(const item of file.extractedContainers||[]){const object=metadata.containers?.find(o=>o.id===item.id);if(!object||!selection.some(b=>boardKey(b)===boardKey(object)))throw Error('ArtCraft 交付范围未覆盖拆分容器的独立画板：'+item.id);}
 return selection;
}
async function exportDelivery(doc,metadata,selection,{nativeImage,destination,stem}){
 if(!nativeImage)throw Error('ArtCraft 逐画板交付需要实际图片解码支持');
 const outputs=await doc.exportBoards(path.join(doc.directory,'delivery-boards'),{format:'jpg'}),boards=[];
 require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'jpg');
 if(outputs.length!==metadata.artboards.length)throw Error('ArtCraft 交付图片数量不符');
 const named=require('../../board-export-files.cjs').boardFiles(selection),jpgDirectory=path.join(destination,stem+'-JPG');await fs.mkdir(jpgDirectory,{recursive:true});
 for(let i=0;i<selection.length;i++){
  const selected=selection[i],output=outputs[selected.index];
  if(!output||output.id!==selected.boardId||!sameBox(output.box,selected.crop))throw Error('ArtCraft 交付画板身份或范围变化');
  const bytes=await fs.readFile(output.path);let image=nativeImage.createFromBuffer(bytes);
  const size=image.getSize();if(image.isEmpty()||size.width!==Math.round(selected.crop[2])||size.height!==Math.round(selected.crop[3]))throw Error('ArtCraft 交付画板图片解码或原始尺寸不符：'+selected.name);
  const scale=Math.min(1,2400/Math.max(selected.crop[2],selected.crop[3]));
  if(scale<1)image=image.resize({width:Math.max(1,Math.round(selected.crop[2]*scale)),height:Math.max(1,Math.round(selected.crop[3]*scale)),quality:'best'});
  const target=path.join(jpgDirectory,named[i].file);
  await fs.writeFile(target,scale<1?image.toJPEG(95):bytes,{flag:'wx'});
  boards.push({name:selected.name,...boardFields(selected),crop:[...selected.crop],path:target,scale});
 }
 return {reopened:true,verified:false,boards,rasterWarnings:[...doc.exportWarnings]};
}
module.exports={deliverySelection,exportDelivery,sameBox};
