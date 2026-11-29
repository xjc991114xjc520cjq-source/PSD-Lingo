'use strict';
const path=require('node:path');
const {flatten}=require('./document.cjs'),{persistent}=require('./native-text.cjs');
const {capture}=require('./embedded-identity.cjs');
const routeKey=steps=>steps.map(s=>s.path.join('.')).join('/');
async function applyTemplateActions(doc,{workflow,root,catalog,actions,signal,onProgress=()=>{}}){
 const objects=new Map(catalog.objects.map(o=>[o.id,o])),ancestor=require('../../sku-template-plan.cjs').ancestor;
 for(const a of actions){const o=objects.get(a.objectId);if(!o||!ancestor(root,o)||JSON.stringify(o.steps)!==JSON.stringify(a.steps))throw Error('模板操作不属于批准根对象或路径已变化');if(a.mode==='layout'&&o.kind==='adjustment')throw Error('调整层没有独立像素范围，请移动其所属原生组');}
 let serial=0,rootId;
 async function visit(batch,depth){
  signal?.throwIfAborted();if(depth>6)throw Error('模板嵌套超过扫描边界');
  const metadata=await capture(doc,await doc.inspect(),{requireAll:true}),ids=persistent(metadata),nodes=flatten(metadata.raw.layers),direct=[],nested=new Map();
  const locate=a=>{const step=a.steps[depth],expected=objects.get(routeKey(a.steps.slice(0,depth+1)));let list=metadata.raw.layers,n;for(const i of step.path){n=list?.[i];list=n?.children;}if(!n||!expected||n.name!==step.name||ids.get(n.id)!==expected.persistentLayerId)throw Error('模板嵌套对象的名称或持久身份失效');return n;};
  for(const a of batch){const n=locate(a);if(depth===0&&routeKey([a.steps[0]])===root.id)rootId=n.id;if(a.steps.length===depth+1)direct.push({...a,id:n.id});else{if(!nested.has(n.id))nested.set(n.id,{node:n,actions:[]});nested.get(n.id).actions.push(a);}}
  // Capture local paths before any child replacement or deletion can change the directory.
  const deletion=require('./template-compose.cjs').removalClosure(metadata,direct.filter(a=>a.mode==='remove').map(a=>a.id)),reflows=direct.filter(a=>a.mode==='price-reflow').map(a=>require('./template-price.cjs').prepare(metadata,a)),gifts=direct.filter(a=>a.mode==='gift-replace').map(a=>require('./template-gifts.cjs').prepare(metadata,a));
  for(const {node,actions:sub}of nested.values()){
   onProgress({label:'在 PhotoCraft 副本中验证嵌套模板',indeterminate:true});signal?.throwIfAborted();if(!/smart/i.test(node.kind)||node.smartSource?.kind!=='embedded')throw Error('模板嵌套目标必须为文档内嵌入智能对象');
   let id=node.id;
   if(node.smartContents.instances>1){
    id=(await doc.session.execute('layer.smartObjects.newSmartObjectViaCopy',{layer:id})).layer;
    if(!Number.isInteger(id))throw Error('智能对象独立副本缺少身份');
    await doc.session.execute('layer.setProps',{layer:id,name:node.name,locks:node.locks});
    await doc.session.execute('layer.delete',{layer:node.id});
    for(const a of direct)if(a.id===node.id)a.id=id;
    if(rootId===node.id)rootId=id;
   }
   doc.addWarnings(await doc.session.execute('layer.smartObjects.editContents',{layer:id}));
   await visit(sub,depth+1);
   const expected=await capture(doc,await doc.inspect(),{requireAll:true}),file=path.join(doc.directory,'nested-template-'+(++serial)+'.psb');
   const png=file+'.png';await doc.exportImage(png);await doc.save(file);
   // Reopen the exact native child before embedding it. Embedding this PSB avoids a later
   // pcraft-to-PSB conversion changing the proved payload during the parent save.
   const reopened=await workflow.document('photocraft',file);
   try{const actual=await capture(reopened,await reopened.open(file),{requireAll:true});require('./roundtrip-identity.cjs').verifyRoundtripIdentity(expected,actual);const actualPng=path.join(reopened.directory,'child.png');await reopened.exportImage(actualPng);require('./raster-warnings.cjs').assertRasterWarnings(reopened.exportWarnings,'png');const fs=require('node:fs/promises');if(!workflow.nativeImage.createFromBuffer(await fs.readFile(png)).toBitmap().equals(workflow.nativeImage.createFromBuffer(await fs.readFile(actualPng)).toBitmap()))throw Error('嵌套模板子文档重开像素变化');if(reopened.warnings.length)throw Error('模板子文档重开存在格式差异：'+reopened.warnings.join('；'));}finally{reopened.close();}
   await doc.session.request('doc.close',{});
   doc.addWarnings(await doc.session.request('doc.replaceSmartObject',{layer:id,path:file}));
  }
  for(const a of direct.filter(a=>a.mode==='text')){for(const font of a.fonts)await doc.resolveFont(font);await doc.replace(a.id,a);await doc.session.execute('layer.setProps',{layer:a.id,name:nodes.find(n=>n.id===a.id)?.name||objects.get(a.objectId).name});}
  for(const a of direct.filter(a=>a.mode==='appearance'))doc.addWarnings(await doc.session.execute('type.setStyle',{layer:a.id,fauxItalic:a.appearance.syntheticItalic}));
  for(const a of direct.filter(a=>a.mode==='layout')){const b=(await doc.session.execute('layer.list',{flat:true})).layers.find(n=>n.id===a.id)?.bounds;if(!b)throw Error('模板布局对象没有实际范围');doc.addWarnings(await doc.session.execute('edit.transform',{layer:a.id,matrix:[1,0,0,1,a.x-b[0]-a.anchorX*b[2],a.y-b[1]-a.anchorY*b[3]]}));}
  for(const id of deletion)await doc.session.execute('layer.delete',{layer:id});
  for(const a of reflows)await require('./template-price.cjs').apply(doc,a);
  for(const gift of gifts)await require('./template-gifts.cjs').apply(doc,gift,{signal,onProgress});
 }
 // A group root need not itself have an action.
 const initial=await capture(doc,await doc.inspect(),{requireAll:true});let list=initial.raw.layers,node;
 if(root.document){if(root.id!=='@document'||root.steps.length!==1||root.steps[0].path.length||JSON.stringify(root.box)!==JSON.stringify([0,0,initial.width,initial.height]))throw Error('整文档模板身份失效');}
 else{for(const i of root.steps[0].path){node=list?.[i];list=node?.children;}if(!node||persistent(initial).get(node.id)!==root.persistentLayerId||node.name!==root.name)throw Error('模板根对象身份失效');rootId=node.id;}
 await visit(actions,0);
 const actual=await capture(doc,await doc.inspect(),{requireAll:true}),expected=structuredClone(initial);
 const subtree=(metadata,id)=>new Set(flatten(metadata.raw.layers).filter(n=>n.id===id||n.ancestors.some(a=>a.id===id)).map(n=>n.id));
 // Only reference additions/removals within the approved root can change an outside
 // source's instance count. Its identity, embedded bytes and all other fields stay exact.
 const references=(m,ids)=>{const counts=new Map();for(const n of flatten(m.raw.layers))if(ids.has(n.id)&&n.smartContents)counts.set(n.smartContents.id,(counts.get(n.smartContents.id)||0)+1);return counts;},oldReferences=references(initial,root.document?new Set(flatten(initial.raw.layers).map(n=>n.id)):subtree(initial,node.id)),newReferences=references(actual,root.document?new Set(flatten(actual.raw.layers).map(n=>n.id)):subtree(actual,rootId));
 function adjustInstances(nodes){for(const n of nodes){if(n.smartContents)n.smartContents.instances+=(newReferences.get(n.smartContents.id)||0)-(oldReferences.get(n.smartContents.id)||0);adjustInstances(n.children||[]);}}
 adjustInstances(expected.raw.layers);
 if(root.document){
  // Make one portable root only after every approved reference has been resolved and edited.
  // Moving layers must preserve both their stacking order and the rendered document.
  const fs=require('node:fs/promises'),beforePng=path.join(doc.directory,'document-template-before.png'),afterPng=path.join(doc.directory,'document-template-grouped.png');await doc.exportImage(beforePng);
  rootId=(await doc.session.execute('layer.new.group',{name:root.name})).layer;
  if(!Number.isInteger(rootId))throw Error('整文档模板分组没有原生身份');
  doc.addWarnings(await doc.session.execute('layer.moveTo',{layers:actual.raw.layers.map(n=>n.id),target:rootId,position:'into'}));
  const grouped=await capture(doc,await doc.inspect(),{requireAll:true}),group=grouped.raw.layers.find(n=>n.id===rootId);
  if(grouped.raw.layers.length!==1||!group)throw Error('整文档模板分组遗漏原生对象');
  const clean=nodes=>nodes.map(({selected,...n})=>({...n,...(n.children?{children:clean(n.children)}:{})}));
  require('./snapshot.cjs').assertSnapshot(clean(actual.raw.layers),clean(group.children),'整文档分组内容和顺序');
  await doc.exportImage(afterPng);require('./raster-warnings.cjs').assertRasterWarnings(doc.exportWarnings,'png');
  if(!workflow.nativeImage.createFromBuffer(await fs.readFile(beforePng)).toBitmap().equals(workflow.nativeImage.createFromBuffer(await fs.readFile(afterPng)).toBitmap()))throw Error('整文档模板分组像素变化');
 }else require('./template-compose.cjs').sourcePreserved(expected,actual,subtree(initial,node.id),subtree(actual,rootId));
 if(doc.warnings.length)throw Error('模板嵌套制作存在格式差异：'+doc.warnings.join('；'));return rootId;
}
module.exports={applyTemplateActions};
