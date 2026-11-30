'use strict';
const {flatten}=require('./document.cjs');
const {nativeNodes}=require('./artwork.cjs');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const bounds=n=>Array.isArray(n?.bounds)?n.bounds:[n?.bounds?.x,n?.bounds?.y,n?.bounds?.width,n?.bounds?.height];
const valid=b=>b.length===4&&b.every(Number.isFinite)&&b[2]>=0&&b[3]>=0;
const contains=(a,b)=>b[0]>=a[0]&&b[1]>=a[1]&&b[0]+b[2]<=a[0]+a[2]&&b[1]+b[3]<=a[1]+a[3];
const intersects=(a,b)=>b[2]===0||b[3]===0?contains(a,b):a[0]<b[0]+b[2]&&b[0]<a[0]+a[2]&&a[1]<b[1]+b[3]&&b[1]<a[1]+a[3];

function retainedBoards(before,after,deletedIds){
 const retained=before.artboards.filter(b=>!deletedIds.includes(b.id));
 if(after.artboards.length!==retained.length)throw Error('Vector删除后的完整画板目录数量变化');
 return new Map(retained.map((source,i)=>{
  const output=after.artboards[i];
  if(output.id!==i+1||output.name!==source.name||!same(output.box,source.box))throw Error('Vector删除后的画板顺序、原名或完整范围变化');
  return [source.id,output];
 }));
}

function prepareDeletion(metadata,plan,guides=[]){
 const deletedIds=plan.deleteBoardIds||[],records=plan.productTemplate?.deletedBoards||[];
 if(!Array.isArray(deletedIds)||new Set(deletedIds).size!==deletedIds.length||records.length!==deletedIds.length)throw Error('Vector删除画板批准清单不一致');
 const deleted=metadata.artboards.filter(b=>deletedIds.includes(b.id)),retained=metadata.artboards.filter(b=>!deletedIds.includes(b.id));
 if(deleted.length!==deletedIds.length||!retained.length||deleted.some(b=>{const r=records.find(r=>r.boardId===b.id);return !r||r.name!==b.name||!same(r.box,b.box)||!same(r.nativePath,b.nativePath)||!r.reason?.trim();}))throw Error('Vector删除画板原生身份或批准依据失效');
 if(plan.productTemplate?.requests?.some(r=>deletedIds.includes(r.boardId)))throw Error('Vector删除画板不能同时制作模板');
 const nodes=nativeNodes(metadata.nativeVectorRoots),raw=new Map(flatten(metadata.raw.layers).map(n=>[n.id,n])),ids=[],removed=new Set();
 if(!deleted.length)return {ids,removed,indices:[],deletedIds,retained};
 const remove=n=>{removed.add(n.id);for(const c of n.kind.children||[])remove(c);};
 function visit(n){
  if(n.kind.type==='rulerguide')return;
  const children=n.kind.children||[];
  if(n.kind.type==='layer'&&!n.kind.clip){for(const c of children)visit(c);return;}
  const box=bounds(raw.get(n.id));if(!valid(box))throw Error('Vector删除画板对象缺少完整原生范围：'+n.id);
  const hits=deleted.filter(b=>intersects(b.box,box));
  if(!hits.length)return;
  if(deleted.some(b=>contains(b.box,box))&&!retained.some(b=>intersects(b.box,box))){
   // Keep layer containers (the native document must retain a layer), including
   // their options. Every child of a wholly owned layer is still checked.
   if(n.kind.type==='layer'){for(const c of children)visit(c);}else{ids.push(n.id);remove(n);}return;
  }
  // A plain group can hold independent objects on several boards. Clipping,
  // masks and compound objects are indivisible when their ownership is shared.
  if(n.kind.type==='group'&&!n.kind.clip&&!n.mask){for(const c of children)visit(c);return;}
  throw Error('Vector删除画板存在跨板或范围不明确的原生对象：'+n.id);
 }
 for(const n of metadata.nativeVectorRoots)visit(n);
 // guide.list is sorted by native node ID (Document::ruler_guides), rather
 // than layer order. Check every row before trusting its public board index.
 const parents=new Map();function parentIndex(n){for(const c of n.kind.children||[]){parents.set(c.id,n);parentIndex(c);}}for(const n of metadata.nativeVectorRoots)parentIndex(n);
 const guideNodes=[...nodes.values()].filter(n=>n.kind.type==='rulerguide').sort((a,b)=>a.id-b.id);
 if(!Array.isArray(guides)||guides.length!==guideNodes.length)throw Error('Vector删除画板参考线目录不完整');
 guideNodes.forEach((n,i)=>{const g=guides[i],parent=parents.get(n.id);
  if(g.index!==i||g.vertical!==n.kind.vertical||g.pos!==n.kind.pos||parent?.kind.type!=='layer'||g.layer!==parent.id||(g.artboard===undefined)!==(n.kind.artboard===undefined)||g.artboard!==undefined&&(!Number.isInteger(g.artboard)||!metadata.artboards[g.artboard]))throw Error('Vector删除画板参考线身份失效');
  if(g.artboard!==undefined&&deletedIds.includes(metadata.artboards[g.artboard].id))removed.add(n.id);
 });
 for(const thread of metadata.nativeVectorThreads||[]){if(thread.some(id=>removed.has(id))&&!thread.every(id=>removed.has(id)))throw Error('Vector删除画板不能截断跨板文字线程');}
 return {ids,removed,indices:deleted.map(b=>metadata.artboards.indexOf(b)),deletedIds,retained};
}
function verifyThreads(before,after,removed){
 const expected=(before.nativeVectorThreads||[]).filter(t=>!t.every(id=>removed.has(id)));
 if(!same(expected,after.nativeVectorThreads||[]))throw Error('Vector删除画板影响了保留的原生文字线程');
}
module.exports={prepareDeletion,retainedBoards,verifyThreads};
