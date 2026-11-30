'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs'),{snapshot,assertSnapshot}=require('./snapshot.cjs'),{nativeNodes}=require('./artwork.cjs');
function vectorNativeMetadata(m){
 if(m.engine!=='vectorcraft'||m.format!=='AI'||m.bitsPerChannel!==8||m.colorMode!==3||!m.artboards.length)throw Error('VectorCraft画板制作需要8位RGB AI完整原生目录');
 if(m.artboards.some((b,i)=>b.id!==i+1||!Array.isArray(b.box)||b.box.length!==4||!b.box.every(Number.isFinite)||b.box[2]<=0||b.box[3]<=0))throw Error('VectorCraft完整画板身份或范围无效');
 nativeNodes(m.nativeVectorRoots);
 return {...m,artboards:m.artboards.map(b=>({...b,nativePath:[b.id]})),layers:m.layers.map(l=>({...l,nativePath:[...l.enginePath],mixedStyleRuns:l.engineRuns.map(r=>({from:r.start,to:r.end,signature:JSON.stringify(r.style)}))}))};
}
const canonical=n=>{const {id,...rest}=n;return {...rest,...(n.kind?.children?{kind:{...n.kind,children:n.kind.children.map(canonical)}}:{})};};
function createVectorArtboardEngine({workflow}){
 const w=()=>typeof workflow==='function'?workflow():workflow,check=d=>{if(d.warnings.length)throw Error('VectorCraft画板格式差异：'+d.warnings.join('；'));};
 const open=async source=>{const doc=await w().document('vectorcraft',source.path);try{const metadata=vectorNativeMetadata(await doc.open(source.path));if(doc.sourceHash!==source.fingerprint)throw Error('画板原稿已变化');check(doc);for(const l of metadata.layers.filter(l=>l.visible))for(const r of l.engineRuns)await doc.resolveFont(r.style.font_family+' · '+r.style.font_style);return {doc,metadata};}catch(e){doc.close();throw e;}};
 const validate=(plan,m)=>require('../../photoshop-artboard-plan.cjs').validateArtboardPlan(plan,m);
 const pixels=async f=>w().nativeImage.createFromBuffer(await fs.readFile(f)).toBitmap();
 return {
 async inspect({source}){const {doc,metadata}=await open(source);try{await doc.verifySource();return metadata;}finally{doc.close();}},
 async validate({source,plan}){const {doc,metadata}=await open(source);try{validate(plan,metadata);await doc.verifySource();}finally{doc.close();}},
 async run({source,plan,directory,onProgress=()=>{}}){
  if(plan.productMapping||plan.productTemplate||plan.nativeTextScanId||plan.productCopyScanId||plan.deleteBoardIds?.length)throw Error('画板制作不能混用产品或深层文字计划');
  const {doc,metadata:before}=await open(source);let reopened;
  try{
   const planned=validate(plan,before),compose=!plan.operation||plan.operation==='compose',originals=await doc.exportBoards(doc.directory+'/source-jpg',{format:'jpg'}),sourcePng=await doc.exportBoards(doc.directory+'/source-png',{format:'png'}),refs=[];
   require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'jpg');
   onProgress({label:'在VectorCraft副本中复制、命名和排列批准画板',indeterminate:true});
   let stageX=Math.max(...before.artboards.map(b=>b.box[0]+b.box[2]),...before.raw.layers.flatMap(function bounds(n){return [Array.isArray(n.bounds)?n.bounds[0]+n.bounds[2]:n.bounds?.x+n.bounds?.width||0,...(n.children||[]).flatMap(bounds)];}))+100;
   for(let i=0;i<planned.length;i++){
    const b=planned[i];let index,map=new Map();
    if(b.mode==='blank'){const r=await doc.session.execute('artboard.new',{x:stageX,y:0,width:b.box[2],height:b.box[3],name:b.name});index=r.index;stageX+=b.box[2]+100;}
    else if(compose){
     const srcIndex=before.artboards.findIndex(v=>v.id===b.templateId),src=before.artboards[srcIndex];if(!src)throw Error('VectorCraft模板画板身份无效');
     const copiedResult=await doc.session.execute('artboard.move',{index:srcIndex,dx:stageX-src.box[0],dy:-src.box[1],copy:true,moveArt:true,lockedAndHidden:true,patterns:true}),r={...copiedResult,ids:copiedResult.moved};index=r.index;
     // Place the copy beyond all original objects and boards. Independently move the source in a
     // separate source session and compare complete native nodes, including hidden/locked art.
     const copied=await doc.inspect(),copyBoard=copied.artboards[index],probe=await w().document('vectorcraft',source.path);
     try{
      await probe.open(source.path);await probe.session.execute('artboard.setProps',{index:srcIndex,locked:false});
      const moved=await probe.session.execute('artboard.move',{index:srcIndex,dx:copyBoard.box[0]-src.box[0],dy:copyBoard.box[1]-src.box[1],moveArt:true,lockedAndHidden:true,patterns:true}),expected=await probe.inspect(),a=nativeNodes(expected.nativeVectorRoots),actual=nativeNodes(copied.nativeVectorRoots);
      if(moved.moved.length!==r.ids.length)throw Error('画板复制未保留完整原生对象');
      const pair=(s,t)=>{if(!s||!t)throw Error('Vector画板复制缺少原生对象');map.set(s.id,t.id);const ac=s.kind?.children||[],bc=t.kind?.children||[];for(let j=0;j<ac.length;j++)pair(ac[j],bc[j]);};
      for(let j=0;j<r.ids.length;j++){const src=a.get(moved.moved[j]),copy=actual.get(r.ids[j]);if(!src||!copy)throw Error('Vector画板复制对象定位失败');assertSnapshot(canonical(src),canonical(copy),'Vector画板复制完整原生对象');pair(src,copy);}await probe.verifySource();check(probe);
     }finally{probe.close();}
     const boards=await doc.exportBoards(doc.directory+'/copy-'+i,{format:'png'});if(!(await pixels(sourcePng[srcIndex].path)).equals(await pixels(boards[index].path)))throw Error('复制画板后实际像素变化');
     stageX=Math.max(stageX,copyBoard.box[0]+copyBoard.box[2]+100);
    }else{index=before.artboards.findIndex(v=>v.id===b.templateId);map=new Map(before.layers.map(l=>[l.id,l.id]));}
    refs.push({index,map,planned:b,planIndex:i});
   }
   if(compose){
    const ids=[];const roots=n=>{if(n.kind?.type==='layer'){for(const c of n.kind.children||[])roots(c);}else ids.push(n.id);};for(const root of before.nativeVectorRoots)roots(root);
    if(ids.length)await doc.session.execute('layer.delete',{ids});
    await doc.session.execute('artboard.delete',{indices:before.artboards.map((_,i)=>i)});for(const r of refs)r.index-=before.artboards.length;
   }
   for(const r of refs)for(const c of r.planned.changes){const original=before.layers.find(l=>l.id===c.layerId),id=r.map.get(c.layerId);if(!id||!original||original.issues.length||original.previewIssues.length)throw Error('画板文字暂不支持当前原生修改');await doc.replace(id,c);await doc.session.execute('layer.setProps',{id,name:original.name});}
   const stationary=await doc.exportBoards(doc.directory+'/stationary',{format:'png'});
   const props=refs.map(r=>({index:r.index,name:r.planned.name,...(!['rename','edit'].includes(plan.operation)?{x:r.planned.box[0],y:r.planned.box[1],width:r.planned.box[2],height:r.planned.box[3]}:{})}));
   await doc.session.execute('artboard.setProps',{artboards:props,moveArt:!['rename','edit'].includes(plan.operation),lockedAndHidden:true,patterns:true});
   const expected=await doc.inspect();check(doc);if(plan.operation==='rename')assertSnapshot(before.nativeVectorRoots,expected.nativeVectorRoots,'重命名保留全部原生对象');if(expected.artboards.length!==planned.length)throw Error('批准画板数量不一致');
   for(const r of refs){const b=expected.artboards[r.index];if(!b||b.name!==r.planned.name)throw Error('批准画板身份或名称不一致');assertSnapshot(r.planned.box,b.box,'批准画板范围');for(const c of r.planned.changes){const l=expected.layers.find(l=>l.id===r.map.get(c.layerId));if(l?.original!==c.target||!require('../../board-identity.cjs').contains(b.box,l.box))throw Error('批准画板文字或实际字形范围不一致');}}
   const staged=doc.directory+'/edited.ai';await doc.save(staged);check(doc);await doc.verifySource();reopened=await w().document('vectorcraft',staged);const after=await reopened.open(staged);check(reopened);assertSnapshot(snapshot(expected),snapshot(after));
   const moved=await reopened.exportBoards(reopened.directory+'/png',{format:'png'});for(const r of refs)if(!(await pixels(stationary[r.index].path)).equals(await pixels(moved[r.index].path)))throw Error('画板移动或保存重开后实际像素变化');
   require('./raster-warnings.cjs').assertRasterWarnings(reopened.exportWarnings,'png');
   await fs.mkdir(directory,{recursive:true});const stem=(plan.documentName||'Artboards')+'-VectorCraft-'+crypto.randomUUID(),selection=refs.map(r=>{const b=after.artboards[r.index];return {name:b.name,boardId:b.id,boardKey:'id:'+b.id,crop:b.box,index:r.index};});
   const delivery=await require('./delivery.cjs').exportDelivery(reopened,after,selection,{nativeImage:w().nativeImage,destination:directory,stem});
   for(let i=0;i<refs.length;i++){const b=delivery.boards[i],r=refs[i];Object.assign(b,{image:b.path,box:[...r.planned.box],sourceBox:[...r.planned.sourceBox],sourceBoardId:r.planned.templateId,planIndex:i,checks:r.planned.changes});if(r.planned.mode==='duplicate'){const original=originals.find(b=>b.id===r.planned.templateId);b.sourceImage=path.join(directory,stem+'.source-'+i+'.jpg');await fs.copyFile(original.path,b.sourceImage,require('node:fs').constants.COPYFILE_EXCL);}}
   const output=path.join(directory,stem+'.ai');await fs.copyFile(staged,output,require('node:fs').constants.COPYFILE_EXCL);await require('../../photoshop-delivery.cjs').verifyDelivery({output,delivery},{nativeImage:w().nativeImage,expectedBoards:selection});
   const layers=after.layers.map(l=>{let c;for(const r of refs)for(const change of r.planned.changes)if(r.map.get(change.layerId)===l.id)c=change;return {...l,...(c?{customText:c.target,recordId:c.recordIds[0],nativeVerifiedText:true}:{})};});
   await doc.verifySource();await reopened.verifySource();return {output,format:'AI',reopened:true,boards:delivery.boards,delivery,metadata:{...after,layers},fingerprint:await hashFile(output),sourceFingerprint:source.fingerprint,artifactFingerprints:await Promise.all(delivery.boards.flatMap(b=>[b.path,...(b.sourceImage?[b.sourceImage]:[])]).map(async p=>({path:p,hash:await hashFile(p)}))),engine:'vectorcraft',visualAcceptance:'pending'};
  }finally{reopened?.close();doc.close();}
 }
 };
}
module.exports={vectorNativeMetadata,createVectorArtboardEngine};
