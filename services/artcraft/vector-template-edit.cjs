'use strict';
const {flatten}=require('./document.cjs'),{assertSnapshot}=require('./snapshot.cjs');
const canonical=n=>{const {id,...rest}=n;return {...rest,...(n.kind?.children?{kind:{...n.kind,children:n.kind.children.map(canonical)}}:{})};};
function locate(metadata,object){
 if(object.steps?.length!==1)throw Error('Vector模板对象路径无效');let list=metadata.raw.layers,node;
 for(const index of object.steps[0].path){node=list?.[index];list=node?.children;}
 if(!node||node.name!==object.name||node.id!==object.persistentLayerId)throw Error('Vector模板对象原生身份已变化');return node;
}
function subtree(metadata,roots){return new Set(flatten(metadata.raw.layers).filter(n=>roots.includes(n.id)||n.ancestors.some(a=>roots.includes(a.id))).map(n=>n.id));}
function preserved(before,after,removed,inserted){
 const prune=(nodes,exclude)=>nodes.filter(n=>!exclude.has(n.id)).map(n=>({...n,...(n.kind?.children?{kind:{...n.kind,children:prune(n.kind.children,exclude)}}:{})}));
 assertSnapshot(prune(before.nativeVectorRoots,removed),prune(after.nativeVectorRoots,inserted),'Vector模板修改范围外原生对象');
}
async function apply(doc,{root,catalog,actions,signal,onProgress}){
 const before=await doc.inspect(),objects=new Map(catalog.objects.map(o=>[o.id,o])),ancestor=require('../../sku-template-plan.cjs').ancestor;
 if(root.document&&(root.id!=='@document'||root.steps?.length!==1||root.steps[0].path.length||JSON.stringify(root.box)!==JSON.stringify([0,0,before.width,before.height])))throw Error('Vector整文档模板身份失效');
 if(actions.some(a=>!['text','layout','remove','appearance','price-reflow','gift-replace'].includes(a.mode)))throw Error('Vector模板此原生操作尚未完成验收');
 // Copy complete native layers for a document root, retaining layer-specific
 // appearance and stacking rather than flattening its contents into a group.
 const rootIds=root.document?before.raw.layers.map(n=>n.id):[locate(before,root).id];if(!rootIds.length)throw Error('Vector模板没有完整原生根对象');const inside=subtree(before,rootIds);
 const resolved=actions.map(a=>{const o=objects.get(a.objectId);if(!o||!ancestor(root,o)||JSON.stringify(a.steps)!==JSON.stringify(o.steps))throw Error('Vector模板操作不属于批准根对象');const n=locate(before,o);if(!inside.has(n.id))throw Error('Vector模板操作越出原生根对象');return {...a,id:n.id};});
 const gifts=resolved.filter(a=>a.mode==='gift-replace').map(a=>require('./vector-template-gifts.cjs').prepare(before,a));
 const reflows=resolved.filter(a=>a.mode==='price-reflow').map(a=>require('./template-price.cjs').prepare(before,a));
 for(const a of resolved.filter(a=>a.mode==='text')){signal?.throwIfAborted();for(const font of a.fonts)await doc.resolveFont(font);await doc.replace(a.id,a);await doc.session.execute('layer.setProps',{id:a.id,name:objects.get(a.objectId).name});}
 for(const a of resolved.filter(a=>a.mode==='appearance')){signal?.throwIfAborted();await require('./vector-template-appearance.cjs').apply(doc,a.id,a.appearance);}
 const bounds=async()=>new Map(flatten((await doc.inspect()).raw.layers).map(n=>[n.id,Array.isArray(n.bounds)?n.bounds:[n.bounds.x,n.bounds.y,n.bounds.width,n.bounds.height]]));
 for(const a of resolved.filter(a=>a.mode==='layout')){signal?.throwIfAborted();const b=(await bounds()).get(a.id);await doc.session.execute('object.move',{ids:[a.id],dx:a.x-b[0]-a.anchorX*b[2],dy:a.y-b[1]-a.anchorY*b[3]});}
 const deletes=resolved.filter(a=>a.mode==='remove').map(a=>a.id);if(deletes.length)await doc.session.execute('layer.delete',{ids:deletes});
 for(const a of reflows){const proposed=require('./template-price.cjs').propose(a,await bounds());for(const m of proposed.moves)await doc.session.execute('object.move',{ids:[m.id],dx:m.dx,dy:m.dy});const final=await bounds();for(const item of proposed.items){const bs=item.ids.map(id=>final.get(id)),x=Math.min(...bs.map(b=>b[0])),y=Math.min(...bs.map(b=>b[1])),actual=[x,y,Math.max(...bs.map(b=>b[0]+b[2]))-x,Math.max(...bs.map(b=>b[1]+b[3]))-y];assertSnapshot(item.final,actual,'Vector价格组重排实际范围');}}
 for(const gift of gifts)await require('./vector-template-gifts.cjs').apply(doc,gift,{signal,onProgress});
 const after=await doc.inspect();preserved(before,after,inside,subtree(after,rootIds));if(doc.warnings.length)throw Error('Vector模板编辑存在格式差异：'+doc.warnings.join('；'));return {ids:rootIds,metadata:after};
}
module.exports={locate,subtree,preserved,canonical,apply};
