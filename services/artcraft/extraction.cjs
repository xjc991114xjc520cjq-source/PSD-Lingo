'use strict';
const {boardKey,boardFields,contains}=require('../../board-identity.cjs');
const {validateExtractedContainers}=require('../../container-extraction.cjs');
function sourceNodes(metadata){const rows=[];function visit(list,ancestors=[]){list.forEach((n,i)=>{rows.push({...n,stackIndex:i,ancestors});visit(n.children||[],[...ancestors,n]);});}visit(metadata.raw.layers);return rows;}
const overlaps=(a,b)=>Array.isArray(a)&&a[0]<b[0]+b[2]&&a[0]+a[2]>b[0]&&a[1]<b[1]+b[3]&&a[1]+a[3]>b[1];
function prepare(metadata,items=[],fingerprint,{textActions=[]}={}){
 if(!items.length)return metadata;
 if(metadata.engine!=='photocraft')throw Error('VectorCraft 拆分容器尚未接通验收');
 validateExtractedContainers(items,{width:metadata.width,height:metadata.height,fingerprint,layers:metadata.layers});
 const nodes=sourceNodes(metadata),byId=new Map(nodes.map(n=>[n.id,n])),safe=require('./photo-containers.cjs').safe,containers=[...metadata.containers],insertions=[];
 const parent=n=>n.ancestors.at(-1)?.id??null;
 const peers=new Map(nodes.map(n=>[(parent(n)??'root')+':'+n.stackIndex,n]));
 const base=n=>peers.get((parent(n)??'root')+':'+(n.stackIndex-1))?.clipped;
 const allowed=n=>n&&safe(n)&&!base(n)&&n.ancestors.every(a=>safe(a)&&!base(byId.get(a.id)));
 for(const e of items){
  const anchor=metadata.layers.find(l=>l.id===e.anchorTextId),n=byId.get(anchor.id),board=metadata.artboards.find(b=>boardKey(b)===boardKey(anchor)),cleanup=e.cleanupBox||e.box;
  if(!board||!contains(board.box,e.box,0)||!contains(board.box,cleanup,0)||metadata.artboards.filter(b=>overlaps(b.box,cleanup)).length!==1||!allowed(n))throw Error('拆分容器原生文字/分组/画板定位不安全');
  const texts=nodes.filter(t=>t.kind==='Type'&&t.visible!==false&&t.ancestors.every(a=>a.visible!==false)&&overlaps(t.bounds,cleanup));
  if(texts.some(t=>parent(t)!==parent(n)||!allowed(t)||textActions.some(a=>a.layerId===t.id)))throw Error('拆分容器覆盖不同分组或受限文字，无法安全定位');
  const bottom=texts.reduce((a,b)=>a.stackIndex>b.stackIndex?a:b,n);insertions.push({id:e.id,bottomId:bottom.id,parentId:parent(n),boardKey:boardKey(board)});
  containers.push({id:e.id,name:e.name,kind:'shape',shapeType:'rectangle',box:[...e.box],radii:[...e.radii],issues:[],supported:true,extracted:true,engine:'photocraft',nativeKind:'photocraft-rectangle',...boardFields(board),boardBox:board.box,boardNames:[board.name],parentId:parent(n),stackIndex:bottom.stackIndex+.5});
 }
 return {...metadata,containers,extractionInsertions:insertions};
}
async function materialize(doc,items=[],edits=[],prepared){
 if(!items.length)return edits||[];
 const mappings=new Map();
 for(const e of items){const anchor=prepared.extractionInsertions.find(i=>i.id===e.id);
  await doc.session.execute('layer.select',{layer:anchor.bottomId});
  const clean=await doc.session.execute('shape.create',{kind:'rect',rect:e.cleanupBox||e.box,radii:[0,0,0,0],fill:e.background,name:e.name+' · 原容器清理'});
  await doc.session.execute('layer.moveTo',{layer:clean.layer,target:anchor.bottomId,position:'below'});
  const shape=await doc.session.execute('shape.create',{kind:'roundedRect',rect:e.box,radii:e.radii,fill:e.fill,name:e.name});
  await doc.session.execute('layer.moveTo',{layer:shape.layer,target:clean.layer,position:'above'});mappings.set(e.id,shape.layer);
  const after=await doc.inspect(),native=after.containers.find(c=>c.id===shape.layer),cleanup=after.containers.find(c=>c.id===clean.layer);
  if(!native||!cleanup||native.parentId!==anchor.parentId||cleanup.parentId!==anchor.parentId||boardKey(native)!==anchor.boardKey||boardKey(cleanup)!==anchor.boardKey)throw Error('拆分容器原生图层层级或画板核验失败');
 }
 return (edits||[]).map(e=>({...e,layerId:e.layerId<0?mappings.get(e.layerId):e.layerId}));
}
module.exports={prepare,materialize};
