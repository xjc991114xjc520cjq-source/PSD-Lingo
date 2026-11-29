'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {persistent,placement,mappedBox,multiply}=require('./native-text.cjs');
const identity=[1,0,0,0,1,0,0,0,1];
const styles=runs=>({textStyleRange:runs.map(r=>({from:r.start,to:r.end,textStyle:{engineStyle:structuredClone(r.style),fontPostScriptName:r.style.postscript_name||r.style.font_family,fontName:r.style.font_family,fontStyleName:r.style.font_style,size:r.style.size_pt,tracking:r.style.tracking,syntheticItalic:r.style.faux_italic,syntheticBold:r.style.faux_bold}}))});
async function inventory(doc,{deep=false,boardIds,signal}={},openedMetadata){
 const root=openedMetadata||await doc.inspect(),objects=[],issues=[];let count=0,documents=0;
 if(root.engine!=='photocraft'||!['PSD','PSB'].includes(root.format)||root.bitsPerChannel!==8||root.colorMode!==3)throw Error('PhotoCraft 模板扫描需要8位RGB PSD/PSB');
 function check(){signal?.throwIfAborted();if(doc.warnings.length)throw Error('模板原生读取存在格式差异：'+doc.warnings.join('；'));}
 async function visit(steps,matrix,inheritedBoard,inheritedVisible,depth){
  check();if(depth>6||++documents>512)throw Error('模板智能对象层级或数量超过扫描边界');
  // No native edit occurs between open, root validation and this visit. Nested
  // smart documents still inspect their own active document after editContents.
  const metadata=depth===0?root:await doc.inspect(),ids=persistent(metadata),text=new Map(metadata.layers.map(l=>[l.id,l]));
  // The native listing includes stored-content bounds for groups; inspect.bounds
  // only describes an individual cached surface. Neither is a final effect extent.
  const listed=await doc.session.execute('layer.list',{flat:true}),bounds=new Map(listed.layers.map(n=>[n.id,n.bounds]));
  if(metadata.bitsPerChannel!==8||metadata.colorMode!==3)throw Error('模板子文档不是8位RGB');
  async function walk(nodes,route,board,visible){for(const [index,n]of (nodes||[]).entries()){
   check();if(++count>15000)throw Error('模板对象超过15000');
   const adjustment=n.kind==='Adjustment'&&typeof n.adjustment?.kind==='string';
   const nativePath=[...route,index],chain=[...steps,{path:nativePath,name:n.name}],id=chain.map(s=>s.path.join('.')).join('/'),ownBoard=n.artboard&&depth===0?ids.get(n.id):undefined,owner=ownBoard??board,kind=adjustment?'adjustment':n.kind==='Type'?'text':/smart/i.test(n.kind)?'smart':n.children?'group':'pixel',localBox=adjustment?[0,0,metadata.width,metadata.height]:n.artboard?.rect||bounds.get(n.id)||n.bounds,l=text.get(n.id);
   if(!Array.isArray(localBox)||localBox.length!==4||!localBox.every(Number.isFinite))throw Error('模板对象缺少实际原生范围：'+JSON.stringify({id,name:n.name,kind:n.kind,bounds:n.bounds,artboard:n.artboard}));
   const value={id,steps:chain,name:n.name,kind,visible:visible&&n.visible!==false,box:mappedBox(localBox,matrix),localBox:[...localBox],boundsKind:n.artboard?'artboard':'stored-content',nativeCanvas:[metadata.width,metadata.height],boardId:owner??null,artboard:!!n.artboard,nativeKind:n.kind,clipped:!!n.clipped,nativePath,artboardBox:n.artboard?.rect||null,engine:'photocraft',persistentLayerId:ids.get(n.id),nativeRuntimeId:n.id,...(n.kind==='Shape'?{shape:true}:{}),locked:!!n.locked};
   // Adjustments have no own pixel surface. Keep the effect in the native tree;
   // this conservative document envelope is not a measured painted rectangle,
   // image slot, mask bound or permission to move the adjustment independently.
   if(adjustment)Object.assign(value,{boundsKind:'document-influence-envelope',boundsExact:false,independentLayout:false,adjustment:structuredClone(n.adjustment),hasMask:!!n.hasMask,hasVectorMask:!!n.hasVectorMask});
   if(l)Object.assign(value,{original:l.original,styles:styles(l.engineRuns),engineRuns:structuredClone(l.engineRuns),fonts:[...new Set(l.engineRuns.map(r=>r.style.postscript_name||r.style.font_family))]});objects.push(value);
   if(kind==='group'){if(!ownBoard||boardIds===undefined||boardIds.includes(ownBoard))await walk(n.children,nativePath,owner,value.visible);}
   else if(deep&&kind==='smart'){
    if(n.smartSource?.kind!=='embedded'){issues.push({objectId:id,name:n.name,error:'链接智能对象需先明确嵌入，不自动读取外部路径'});continue;}
    let mapping;try{mapping=placement(n.smartPlacement);}catch(e){issues.push({objectId:id,name:n.name,error:e.message});continue;}
    doc.addWarnings(await doc.session.execute('layer.smartObjects.editContents',{layer:n.id}));
    try{await visit(chain,multiply(matrix,mapping),owner,value.visible,depth+1);}catch(e){if(signal?.aborted)throw e;issues.push({objectId:id,name:n.name,error:e.message});}
    finally{await doc.session.request('doc.close',{});}
   }
  }}
  await walk(metadata.raw.layers,[],inheritedBoard,inheritedVisible);
 }
 if(boardIds!==undefined&&(!Array.isArray(boardIds)||new Set(boardIds).size!==boardIds.length||boardIds.some(id=>!require('./document.cjs').flatten(root.raw.layers).some(n=>n.artboard&&persistent(root).get(n.id)===id))))throw Error('模板扫描画板身份无效');
 await visit([],identity,null,true,0);check();return {objects,issues,width:root.width,height:root.height,backend:'artcraft',engine:'photocraft'};
}
function createInventoryReader({workflow}){
 return async(file,options={})=>{const w=typeof workflow==='function'?workflow():workflow,doc=await w.document('photocraft',file);
  try{const metadata=await doc.open(file);const result=await inventory(doc,options,metadata);if(options.image){const output=path.join(doc.directory,'template-reference.jpg');await doc.exportImage(output);require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'jpg');await fs.copyFile(output,options.image);}await doc.verifySource();return result;}finally{doc.close();}
 };
}
module.exports={inventory,createInventoryReader};
