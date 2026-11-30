'use strict';
const {nativeNodes}=require('./artwork.cjs'),{boardFields,boardKey,contains}=require('../../board-identity.cjs');
const near=(a,b)=>Math.abs(a-b)<.01;
const bounds=n=>Array.isArray(n.bounds)?n.bounds:[n.bounds?.x,n.bounds?.y,n.bounds?.width,n.bounds?.height];
function stacking(roots){
 nativeNodes(roots);const order=new Map();
 // VectorCraft children paint bottom to top. The shared container contract
 // uses smaller indices for objects in front, within the same native parent.
 function visit(children,parentId=null){children.forEach((n,i)=>{order.set(n.id,{parentId,stackIndex:children.length-1-i});visit(n.kind?.children||[],n.id);});}
 visit(roots);return order;
}
function safeNode(n){return n&&n.visible!==false&&!n.locked&&!n.mask&&!n.wrap&&!n.trace&&!n.perspective&&!n.intertwine&&!n.graph&&!n.shaper&&!n.dimension&&!n.appearance?.effects?.length&&!n.kind?.clip&&!n.kind?.template&&n.kind?.printable!==false;}
function plainRectangle(n,b){
 if(!safeNode(n)||n.kind?.type!=='path'||n.kind.guide||n.kind.clipping||!b?.every(Number.isFinite)||b[2]<=0||b[3]<=0)return false;
 const items=n.appearance?.items||[],fills=items.filter(i=>i.kind==='fill'&&i.paint?.type!=='none');
 if(fills.length!==1||fills[0].paint?.type!=='solid'||fills[0].visible===false||items.some(i=>!['fill','stroke'].includes(i.kind)||i.kind==='stroke'&&i.paint?.type!=='none'))return false;
 const paths=n.kind.path?.subpaths;if(paths?.length!==1||!paths[0].closed||paths[0].anchors?.length!==4)return false;
 const corners=new Set();
 for(const a of paths[0].anchors){
  // A plain corner has only an anchor; bezier handles and live corner specs
  // must not be mistaken for the four corners of a rectangle.
  if(Object.keys(a).some(k=>k!=='p')||!Array.isArray(a.p)||a.p.length!==2||!a.p.every(Number.isFinite))return false;
  const x=near(a.p[0],b[0])?0:near(a.p[0],b[0]+b[2])?1:-1,y=near(a.p[1],b[1])?0:near(a.p[1],b[1]+b[3])?1:-1;
  if(x<0||y<0||corners.has(x+':'+y))return false;corners.add(x+':'+y);
 }
 // Crossing the diagonal would form a bow-tie even with the same four corners.
 const points=paths[0].anchors.map(a=>a.p);return points.every((p,i)=>{const q=points[(i+1)%4];return near(p[0],q[0])!==near(p[1],q[1]);});
}
function catalogue(nodes,boards,roots){
 const full=nativeNodes(roots),order=stacking(roots),result=[];
 for(const summary of nodes){
  const node=full.get(summary.id),b=bounds(summary);if(!plainRectangle(node,b))continue;
  if(summary.ancestors.some(a=>{const parent=full.get(a.id);return !safeNode(parent)||!['layer','group'].includes(parent.kind.type)||parent.appearance?.items?.some(i=>i.paint?.type!=='none');}))continue;
  const matches=boards.filter(board=>b[0]<board.box[0]+board.box[2]&&b[0]+b[2]>board.box[0]&&b[1]<board.box[1]+board.box[3]&&b[1]+b[3]>board.box[1]);
  if(matches.length!==1||!contains(matches[0].box,b))continue;
  const board=matches[0];result.push({id:summary.id,name:summary.name||'VectorCraft 矩形',kind:'shape',shapeType:'rectangle',radii:[0,0,0,0],box:b,boardBox:board.box,boardNames:[board.name],...boardFields(board),issues:[],supported:true,nativeKind:'ai-rectangle',engine:'vectorcraft',group:summary.ancestors.map(a=>a.name).join(' / '),...order.get(summary.id)});
 }
 return result;
}
function validate(edits,metadata,textIds,{artworkHides=[],creations=[]}={}){
 const creationTexts=edits?.length?creations.map(job=>{const board=require('./creation.cjs').creationBoard(job,metadata);return {id:job.layerId,supported:true,...boardFields(board)};}):[];
 require('../../container-edit.cjs').validateContainerEdits(edits,{width:metadata.width,height:metadata.height,textIds,containers:metadata.containers});
 for(const edit of edits||[]){
  const shape=metadata.containers.find(c=>c.id===edit.layerId),text=[...metadata.layers,...creationTexts].find(l=>l.id===edit.textLayerId);
  if(!shape||(shape.nativeKind!=='ai-rectangle'||shape.engine!=='vectorcraft')&&(shape.nativeKind!=='photocraft-rectangle'||shape.engine!=='photocraft'))throw Error('当前Craft容器尚未接通验收');
  if(!text||!text.supported||boardKey(text)!==boardKey(shape)||!contains(shape.boardBox,edit.box,0))throw Error('Craft容器必须与关联文字在同一真实画板内');
  if(shape.engine==='photocraft')continue;
  if(edit.radii?.some(r=>r!==0)||edit.sourceRadii?.some(r=>r!==0))throw Error('VectorCraft 直角矩形容器暂不支持改变圆角');
  const nodes=nativeNodes(metadata.nativeVectorRoots),target=nodes.get(shape.id);
  const inside=n=>n?.id===target.id||(n?.kind?.children||[]).some(inside);
  if(artworkHides.some(e=>inside(nodes.get(Number(e.objectId.slice(2))))))throw Error('不能同时隐藏并调整同一容器或其父组');
 }
 return edits||[];
}
async function apply(doc,edits=[]){
 if(doc.kind==='photocraft')return require('./photo-containers.cjs').apply(doc,edits);
 for(const e of edits){
  await doc.session.execute('select.set',{ids:[e.layerId]});
  await doc.session.execute('object.setBounds',{x:e.box[0],y:e.box[1],width:e.box[2],height:e.box[3],reference:0,proportional:false,strokes:false,corners:false,patterns:false,objects:true});
  const after=await doc.inspect(),shape=after.containers.find(c=>c.id===e.layerId);
  if(!shape||shape.box.some((v,i)=>!near(v,e.box[i])))throw Error('VectorCraft 容器结果与批准预览不一致');
 }
}
module.exports={plainRectangle,catalogue,validate,apply,stacking};
