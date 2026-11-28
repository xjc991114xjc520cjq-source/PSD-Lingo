'use strict';
const {width,height}=require('../../localization-relations.cjs');
// Illustrator recipe highlights mirror the path while keeping the gradient's
// direction. Its origin follows the box; its length follows the approved scale.
const xy=p=>Array.isArray(p)?p:[p.x,p.y],point=p=>({x:p[0],y:p[1]});
function planAppearance(node,from,to){
 const appearance=structuredClone(node.appearance),updates=[],sx=width(to)/width(from),sy=height(to)/height(from),map=p=>[to[0]+(p[0]-from[0])*sx,-to[1]+(p[1]+from[1])*sy];
 for(const [index,item]of (appearance?.items||[]).entries()){
  const paint=item.paint;if(paint?.type!=='gradient')continue;
  const kind=paint.gradient?.kind;if(!['Linear','Radial'].includes(kind)||paint.freeform)throw Error('关系方案关联路径包含此旧方案格式未支持的渐变类型');
  let old=paint.geom;if(!old){const angle=(paint.angle||0)*Math.PI/180,d=[Math.cos(angle),-Math.sin(angle)],c=[(from[0]+from[2])/2,-(from[1]+from[3])/2],half=kind==='Radial'?Math.max(width(from),height(from))/2:(width(from)*Math.abs(d[0])+height(from)*Math.abs(d[1]))/2;old={start:kind==='Radial'?c:[c[0]-d[0]*half,c[1]-d[1]*half],end:[c[0]+d[0]*half,c[1]+d[1]*half],aspect:1};}
  old={...old,start:xy(old.start),end:xy(old.end),...(old.focal?{focal:xy(old.focal)}:{})};const delta=[old.end[0]-old.start[0],old.end[1]-old.start[1]],length=Math.hypot(...delta);if(length<=1e-9)throw Error('关系方案渐变向量没有可验证长度');
  const factor=Math.hypot(sx*delta[0]/length,sy*delta[1]/length),start=map(old.start),end=[start[0]+delta[0]*factor,start[1]+delta[1]*factor];
  const geom={start,end,aspect:old.aspect??1,...(old.focal?{focal:map(old.focal)}:{})};paint.geom={...geom,start:point(start),end:point(end),...(geom.focal?{focal:point(geom.focal)}:{})};paint.angle=Math.atan2(-(end[1]-start[1]),end[0]-start[0])*180/Math.PI;
  updates.push({index,stroke:item.kind==='stroke',geom});
 }
 return {appearance,updates};
}
async function apply(doc,id,planned){for(const {index,stroke,geom}of planned.updates)await doc.session.execute('paint.setGradientGeom',{id,item:index,stroke,start:geom.start,end:geom.end,aspect:geom.aspect*100,...(geom.focal?{focal:geom.focal}:{})});}
module.exports={planAppearance,apply};
