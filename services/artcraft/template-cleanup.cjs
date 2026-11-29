'use strict';
const {flatten}=require('./document.cjs'),{assertSnapshot,snapshot}=require('./snapshot.cjs');
const {persistent}=require('./native-text.cjs');
async function apply(doc,before,requests=[],{signal}={}){
 if(!requests.length)return {metadata:before,boards:new Map()};
 const photo=doc.kind==='photocraft',nodes=flatten(before.raw.layers),ids=photo?persistent(before):null,selected=[],boards=new Map();
 for(const r of requests){
  const b=before.artboards.find(b=>(photo?ids.get(b.id):b.id)===r.boardId);
  if(r.mode!=='hide'||r.confirmed!==true||!b||r.name!==b.name||JSON.stringify(r.box)!==JSON.stringify(b.box)||!r.oldObjects?.length)throw Error('跳过画板清理的完整身份或批准失效');
  for(const o of r.oldObjects){const n=require(photo?'./template-compose.cjs':'./vector-template-edit.cjs').locate(before,o);if(photo&&!nodes.find(x=>x.id===n.id).ancestors.some(a=>a.id===b.id)||!photo&&o.boardId!==b.id)throw Error('清理对象不属于批准的跳过画板');selected.push(n.id);}
  boards.set(b.id,r);
 }
 if(new Set(selected).size!==selected.length)throw Error('清理对象原生身份重复');
 const expected=structuredClone(before),subtree=new Set(nodes.filter(n=>selected.includes(n.id)||n.ancestors.some(a=>selected.includes(a.id))).map(n=>n.id));
 for(const n of flatten(expected.raw.layers))if(selected.includes(n.id)){const walk=list=>{for(const item of list){if(item.id===n.id)item.visible=false;walk(item.children||[]);}};walk(expected.raw.layers);}
 for(const l of expected.layers){if(subtree.has(l.id))l.hidden=true;if(selected.includes(l.id)&&l.engineNode)l.engineNode.visible=false;}
 if(expected.nativeVectorRoots)for(const id of selected)require('./artwork.cjs').nativeNodes(expected.nativeVectorRoots).get(id).visible=false;
 for(const id of selected){signal?.throwIfAborted();doc.addWarnings(await doc.session.execute('layer.setProps',photo?{layer:id,visible:false}:{id,visible:false}));}
 const read=await doc.inspect(),actual=photo?await require('./embedded-identity.cjs').capture(doc,read,{requireAll:true}):require('./vector-artboards.cjs').vectorNativeMetadata(read);
 const e=snapshot(expected),a=snapshot(actual);
 if(!photo){
  // Native node geometry remains exact. Inspector ancestor bounds are derived
  // from visible children and legitimately shrink after hiding a child.
  const ancestors=new Set(nodes.filter(n=>selected.includes(n.id)).flatMap(n=>n.ancestors.map(a=>a.id)));
  const derived=list=>{for(const n of list){if(ancestors.has(n.id))delete n.bounds;derived(n.children||[]);}};derived(e.tree);derived(a.tree);
 }
 assertSnapshot(e,a,'跳过画板仅隐藏批准旧底部');
 return {metadata:actual,boards};
}
async function verifyPixels(workflow,originals,cleaned,requests,metadata,boards){
 for(const b of metadata.artboards){const a=originals.find(x=>x.id===b.id),c=cleaned.find(x=>x.id===b.id);if(!a||!c)throw Error('跳过画板清理图片身份缺失');const first=workflow.nativeImage.createFromPath(a.path),last=workflow.nativeImage.createFromPath(c.path),size=first.getSize();assertSnapshot(size,last.getSize(),'清理前后完整画板像素尺寸');const x=first.toBitmap(),y=last.toBitmap();if(x.length!==y.length)throw Error('清理像素尺寸变化');const regions=boards.has(b.id)?[boards.get(b.id).region]:[];for(let i=0;i<x.length;i+=4){if(x[i]===y[i]&&x[i+1]===y[i+1]&&x[i+2]===y[i+2]&&x[i+3]===y[i+3])continue;const px=(i/4)%size.width+b.box[0],py=Math.floor(i/4/size.width)+b.box[1];if(!regions.some(r=>px>=r[0]-.5&&py>=r[1]-.5&&px<r[0]+r[2]+.5&&py<r[1]+r[3]+.5))throw Error('清理改变了批准底部范围以外的实际像素');}}
}
module.exports={apply,verifyPixels};
