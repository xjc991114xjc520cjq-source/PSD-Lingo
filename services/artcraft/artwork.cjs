'use strict';
const {hash}=require('../../core.cjs');
const {boardFields,contains}=require('../../board-identity.cjs');
const box=n=>Array.isArray(n.bounds)?n.bounds:[n.bounds?.x,n.bounds?.y,n.bounds?.width,n.bounds?.height];
const valid=b=>b?.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0;
function nativeNodes(roots){
 const map=new Map();
 function visit(n,depth){if(depth>256||map.size>=100000||!Number.isSafeInteger(n.id)||n.id<=0||map.has(n.id))throw Error('VectorCraft 原生对象目录身份或规模无效');map.set(n.id,n);for(const child of n.kind?.children||[])visit(child,depth+1);}
 for(const n of roots)visit(n,0);return map;
}
function pureVector(root){
 const state={nodes:0,points:0,paths:0};
 function visit(n,inheritedFill=false,depth=0){
  if(depth>256||++state.nodes>600||n.visible===false||n.locked||n.mask||n.trace)return false;
  const kind=n.kind,items=n.appearance?.items||[];
  if(!kind||kind.clip||kind.template||kind.printable===false||items.some(i=>i.kind!=='fill'&&i.kind!=='stroke'))return false;
  const filled=items.some(i=>i.kind==='fill'&&i.paint?.type&&i.paint.type!=='none')||inheritedFill;
  if(items.some(i=>i.kind==='stroke'&&i.paint?.type!=='none'))return false;
  if(kind.type==='group'||kind.type==='compound')return !!kind.children?.length&&kind.children.every(child=>visit(child,kind.type==='compound'&&filled,depth+1));
  if(kind.type!=='path'||kind.guide||kind.clipping||!filled||!kind.path?.subpaths?.length)return false;
  for(const p of kind.path.subpaths){if(!p.closed||!p.anchors?.length)return false;state.points+=p.anchors.length;if(state.points>12000)return false;}
  state.paths++;return true;
 }
 return visit(root)&&state.paths>=2?state.paths:0;
}
function catalogue(nodes,boards,roots){
 const full=nativeNodes(roots),objects=[];
 for(const n of nodes){
  if(!['Group','Type'].includes(n.kind)||[...n.ancestors,n].some(a=>a.visible===false||a.locked))continue;
  if(n.ancestors.some(a=>{const k=full.get(a.id)?.kind;return !k||k.clip||k.template||k.printable===false;}))continue;
  const b=box(n);if(!valid(b))continue;
  const matches=boards.filter(board=>b[0]<board.box[0]+board.box[2]&&b[0]+b[2]>board.box[0]&&b[1]<board.box[1]+board.box[3]&&b[1]+b[3]>board.box[1]);
  if(matches.length!==1)continue;
  const board=matches[0];if(!contains(board.box,b)||b[2]>board.box[2]*.9||b[3]>board.box[3]*.2)continue;
  const node=full.get(n.id);if(!node)throw Error('VectorCraft 原生对象目录不完整');
  const paths=n.kind==='Group'?pureVector(node):0;if(n.kind==='Group'&&!paths)continue;
  objects.push({objectId:(n.kind==='Type'?'t:':'g:')+n.id,sourceIdentity:hash(JSON.stringify({node,board})),kind:n.kind==='Type'?'editable-text':'outline-candidate',name:n.name,box:b,boardBox:board.box,boardNames:[board.name],...boardFields(board),layerId:n.kind==='Type'?n.id:null,paths,ancestorIds:n.ancestors.filter(a=>a.kind==='Group').map(a=>'g:'+a.id)});
 }
 return objects;
}
module.exports={catalogue,nativeNodes,pureVector};
