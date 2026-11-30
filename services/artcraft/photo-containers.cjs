'use strict';
const {boardFields,contains}=require('../../board-identity.cjs');
const near=(a,b)=>Math.abs(a-b)<.01;
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>near(v,b[i]));
function rectangleKnots([x,y,w,h],radii){
 const [tl,tr,br,bl]=require('../../rectangle-shape.cjs').normalizeRadii(radii,[x,y,w,h]),x1=x+w,y1=y+h,k=.5522847498307934,knots=[];
 const corner=p=>({anchor:p,in:p,out:p,smooth:false});
 if(![tl,tr,br,bl].some(r=>r>0))return [[x,y],[x1,y],[x1,y1],[x,y1]].map(corner);
 const arc=(a,b,c,d,r)=>{if(!r)knots.push(corner(a));else knots.push({anchor:a,in:a,out:c,smooth:false},{anchor:b,in:d,out:b,smooth:false});};
 arc([x1-tr,y],[x1,y+tr],[x1-tr+k*tr,y],[x1,y+tr-k*tr],tr);
 arc([x1,y1-br],[x1-br,y1],[x1,y1-br+k*br],[x1-br+k*br,y1],br);
 arc([x+bl,y1],[x,y1-bl],[x+bl-k*bl,y1],[x,y1-bl+k*bl],bl);
 arc([x,y+tl],[x+tl,y],[x,y+tl-k*tl],[x+tl-k*tl,y],tl);
 knots.unshift(knots.pop());const out=[];
 const identical=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-12);
 for(const n of knots){const last=out.at(-1);if(last&&identical(last.anchor,n.anchor))last.out=n.out;else out.push(n);}
 if(out.length>1&&identical(out[0].anchor,out.at(-1).anchor)){out[0].in=out.pop().in;}
 return out;
}
function liveRectangle(s){
 const c=s?.live,b=c?.rect,r=c?.radii,p=s?.path,sub=p?.subpaths?.[0];
 if(c?.kind!=='rect'||!['rect','roundedRect'].includes(s.kind)||!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[2]<=0||b[3]<=0||!Array.isArray(r)||r.length!==4||!r.every(v=>Number.isFinite(v)&&v>=0)||typeof s.fill!=='string'||!/^#[\da-f]{6}$/i.test(s.fill)||s.stroke!=null||!p||p.inverted||p.fillRule!=='nonzero'||p.subpaths?.length!==1||!sub.closed||sub.op!=='combine')return false;
 const expected=rectangleKnots(b,r),actual=sub.knots;
 return actual?.length===expected.length&&actual.every((n,i)=>n.smooth===false&&['anchor','in','out'].every(key=>same(n[key],expected[i][key])));
}
function safe(n){return n.visible!==false&&!n.locked&&!Object.values(n.locks||{}).some(Boolean)&&!n.hasMask&&!n.hasVectorMask&&!n.clipped&&!n.effects?.items?.length&&!n.advancedBlending&&!n.blendIf&&!n.channels&&n.opacity===1&&n.fill===1&&['Normal','Pass Through'].includes(n.blend);}
function catalogue(nodes,boards,shapes){
 const result=[],shapeById=new Map(shapes.map(s=>[s.layer,s])),peers=new Map(nodes.map(n=>[(n.ancestors.at(-1)?.id??'root')+':'+n.stackIndex,n])),blocked=new Set();
 for(const n of nodes)if(n.clipped){const base=peers.get((n.ancestors.at(-1)?.id??'root')+':'+(n.stackIndex+1));if(base)blocked.add(base.id);}
 for(const n of nodes){const s=shapeById.get(n.id);if(!s||!safe(n)||blocked.has(n.id)||n.ancestors.some(a=>!safe(a)||blocked.has(a.id))||!liveRectangle(s))continue;
  const b=s.live.rect,matches=boards.filter(board=>b[0]<board.box[0]+board.box[2]&&b[0]+b[2]>board.box[0]&&b[1]<board.box[1]+board.box[3]&&b[1]+b[3]>board.box[1]);if(matches.length!==1||!contains(matches[0].box,b,0))continue;
  const board=matches[0];result.push({id:n.id,name:n.name,kind:'shape',shapeType:'rectangle',radii:[...s.live.radii],box:[...b],...boardFields(board),boardBox:board.box,boardNames:[board.name],supported:true,issues:[],nativeKind:'photocraft-rectangle',engine:'photocraft',group:n.ancestors.map(a=>a.name).join(' / '),parentId:n.ancestors.at(-1)?.id??null,stackIndex:n.stackIndex});
 }
 return result;
}
async function apply(doc,edits=[]){for(const e of edits){const result=await doc.session.execute('shape.edit',{layer:e.layerId,rect:e.box,radii:e.radii});if(!liveRectangle(result)||!same(result.live.rect,e.box)||!same(result.live.radii,e.radii))throw Error('PhotoCraft 容器结果与批准区域/圆角不一致');}}
module.exports={catalogue,apply,liveRectangle,rectangleKnots,safe};
