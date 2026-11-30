'use strict';
const {contains}=require('../../board-identity.cjs');
const {assertSnapshot}=require('./snapshot.cjs');
function metadataFor(metadata,mapping,regions){
 const m=require('./vector-artboards.cjs').vectorNativeMetadata(metadata);
 if(mapping.source.indexProvider?.engine!=='vectorcraft')throw Error('Vector产品文案缺少可信原生索引');
 for(const b of mapping.source.boards)require('./product-board-preview.cjs').boardIdentity(m,mapping.source.boards,b.id);
 const adopted=new Set(mapping.approved.boards.filter(b=>b.action==='use').map(b=>b.boardId)),layers=[],issues=[];
 for(const l of m.layers){
  const owners=m.artboards.filter(b=>contains(b.box,l.box));
  if(owners.length!==1){issues.push({layerId:l.id,reason:'Vector文字没有唯一完整画板归属'});continue;}
  const b=owners[0];if(!adopted.has(b.id)||!l.visible)continue;
  const r=regions?.[b.id]||[0,0,1,1],region=[b.box[0]+r[0]*b.box[2],b.box[1]+r[1]*b.box[3],r[2]*b.box[2],r[3]*b.box[3]];
  if(!contains(region,l.box))continue;
  const problems=[...l.previewIssues],node=l.engineNode?.kind;
  try{require('./typography-source.cjs').assertSource(m,{layerId:l.id,original:l.original,font:l.font});}catch(e){problems.push(e.message);}
  if(!node||!['point','area'].includes(node.kind?.kind)||node.vertical||node.dynamicText||node.wrap?.length||node.ruby?.length||(m.nativeVectorThreads||[]).some(t=>t.includes(l.id)))problems.push('Vector产品文字存在路径、竖排、环绕或线程限制');
  if(!l.original.trim())problems.push('空文字对象不能作为批准字段来源');
  layers.push({...l,id:'craft-product:vector:'+l.id,nativeRuntimeId:l.id,persistentLayerId:l.id,nativePath:[...l.enginePath],boardId:b.id,boardKey:'id:'+b.id,boardNames:[b.name],boardBox:[...b.box],issues:problems,supported:!problems.length,mixedStyleRuns:l.engineRuns.map(r=>({from:r.start,to:r.end,signature:JSON.stringify(r.style)}))});
 }
 return {...m,layers,artboards:m.artboards.map(b=>({...b,nativeRuntimeId:b.id})),productCopyScanIssues:issues,productCopyScanSkipped:[]};
}
function assertScope(before,after,ids){
 const edited=new Set(ids);
 const tree=nodes=>(nodes||[]).map(n=>{
  const copy={...n,kind:{...n.kind}};
  if(edited.has(n.id)){
   if(n.kind.type!=='text')throw Error('Vector产品修改目标不是原生文字');
   copy.kind.runs=[];copy.kind.xf=[...n.kind.xf];copy.kind.xf[4]=0;
  }
  if(n.kind.children)copy.kind.children=tree(n.kind.children);
  return copy;
 });
 assertSnapshot({roots:tree(before.nativeVectorRoots),threads:before.nativeVectorThreads},{roots:tree(after.nativeVectorRoots),threads:after.nativeVectorThreads},'Vector产品修改范围');
}
module.exports={metadataFor,assertScope};
