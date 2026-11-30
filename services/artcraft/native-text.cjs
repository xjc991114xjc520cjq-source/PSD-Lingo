'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs'),{flatten}=require('./document.cjs'),{assertSnapshot}=require('./snapshot.cjs');
const samePath=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const identity=[1,0,0,0,1,0,0,0,1];
function placement(value){
 if(!value||value.warp)throw Error('智能对象缺少实际变换信息或带有尚未验证的Warp');
 const a=value.transform,m=value.perspective||a?.length===6&&[a[0],a[2],a[4],a[1],a[3],a[5],0,0,1];
 if(!Array.isArray(m)||m.length!==9||!m.every(Number.isFinite)||Math.abs(m[0]*(m[4]*m[8]-m[5]*m[7])-m[1]*(m[3]*m[8]-m[5]*m[6])+m[2]*(m[3]*m[7]-m[4]*m[6]))<1e-12)throw Error('智能对象实际变换矩阵无效或不可逆');return m;
}
function multiply(a,b){return Array.from({length:9},(_,i)=>[0,1,2].reduce((s,k)=>s+a[Math.floor(i/3)*3+k]*b[k*3+i%3],0));}
function mappedBox(box,m){const points=[[box[0],box[1]],[box[0]+box[2],box[1]],[box[0],box[1]+box[3]],[box[0]+box[2],box[1]+box[3]]].map(([x,y])=>{const w=m[6]*x+m[7]*y+m[8];if(!Number.isFinite(w)||w<=1e-9)throw Error('智能对象变换穿过投影无穷远');return [(m[0]*x+m[1]*y+m[2])/w,(m[3]*x+m[4]*y+m[5])/w];});const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);return [Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)];}
function assertFrames(box,frames){let current=box;for(const frame of [...frames].reverse()){if(!require('../../board-identity.cjs').contains(frame.canvas,current))throw Error('修改后的深层文字超出中间智能对象画布');current=mappedBox(current,frame.matrix);}return current;}
function persistent(metadata){
 const nodes=flatten(metadata.raw.layers),entries=metadata.raw.psdExportLayerIds;
 if(!Array.isArray(entries)||entries.length!==nodes.length)throw Error('深层文字需要完整持久对象身份，请使用已验证的PhotoCraft源码产物');
 const ids=new Map(entries.map(e=>[e.id,e.psdId]));if(ids.size!==nodes.length||new Set(ids.values()).size!==nodes.length||nodes.some(n=>!ids.has(n.id)||!Number.isSafeInteger(ids.get(n.id))||ids.get(n.id)<0))throw Error('深层对象持久身份缺失或重复');return ids;
}
function canonical(metadata,ids){
 const contentIds=new Map();for(const n of flatten(metadata.raw.layers))if(n.smartContents&&!contentIds.has(n.smartContents.id))contentIds.set(n.smartContents.id,ids.get(n.id));
 const tree=list=>list.map(({id,psdId,selected,smartSource,smartContents,...n})=>({...n,id:ids.get(id),...(smartSource?{smartSource:{kind:smartSource.kind}}:{}),...(smartContents?{smartContents:{id:contentIds.get(smartContents.id),instances:smartContents.instances}}:{}),children:tree(n.children||[])}));
 return {width:metadata.width,height:metadata.height,mode:metadata.colorMode,depth:metadata.bitsPerChannel,resolution:metadata.resolution,tree:tree(metadata.raw.layers),shapes:metadata.nativePhotoShapes.map(s=>({...s,layer:ids.get(s.layer)})),layers:metadata.layers.map(l=>({id:ids.get(l.id),original:l.original,box:l.box,runs:l.engineRuns,transform:l.transform,paragraphs:l.paragraphs}))};
}
function check(doc){if(doc.warnings.length)throw Error('PhotoCraft 深层原稿存在格式差异：'+doc.warnings.join('；'));}
async function catalogue(doc,{boardIds,includeHidden=false,collectFontIssues=false}={}){
 const root=await doc.inspect();if(root.bitsPerChannel!==8||root.colorMode!==3||!['PSD','PSB'].includes(root.format))throw Error('PhotoCraft 深层文字需要8位RGB PSD/PSB');check(doc);
 const rootIds=persistent(root),nativeBoards=flatten(root.raw.layers).filter(n=>n.artboard);
 if(nativeBoards.some(n=>!root.raw.layers.some(r=>r.id===n.id)))throw Error('嵌套原生画板尚未完成深层流程验证');
 const boards=nativeBoards.length?nativeBoards.map(n=>({id:rootIds.get(n.id),boardKey:'id:'+rootIds.get(n.id),name:n.name,box:n.artboard.rect,nativePath:[rootIds.get(n.id)],nativeRuntimeId:n.id})):[{id:-1,boardKey:'canvas',name:'整个画布',box:[0,0,root.width,root.height],nativePath:[]}];
 const requested=boardIds||boards.map(b=>b.id);if(!Array.isArray(requested)||!requested.length||new Set(requested).size!==requested.length||requested.some(id=>!boards.some(b=>b.id===id)))throw Error('请使用当前原生画板ID');
 const rows=[],issues=[],skipped=[],documents={};let count=0;
 async function visit(route,aliasRoute,matrix,inherited,owner,frames){
  if(route.length>16)throw Error('智能对象嵌套超过16层，已停止扫描');if(++count>512)throw Error('智能对象文档数量超过512，已停止扫描');
  const metadata=await doc.inspect(),ids=persistent(metadata),nodes=flatten(metadata.raw.layers),key=route.map(s=>s.psdId).join('/');documents[key]=canonical(metadata,ids);
  if(metadata.bitsPerChannel!==8||metadata.colorMode!==3)throw Error('嵌套内容不是8位RGB，不能继续原生修改');
  function nodeOwner(n){if(route.length)return owner;const ancestors=[...n.ancestors,n],b=boards.find(b=>b.id===-1||ancestors.some(a=>a.artboard&&ids.get(a.id)===b.id));return b;}
  const contents=new Map();for(const n of nodes)if(n.smartContents&&!contents.has(n.smartContents.id))contents.set(n.smartContents.id,ids.get(n.id));
  for(const l of metadata.layers){
   const node=nodes.find(n=>n.id===l.id),board=nodeOwner(node);if(!board){skipped.push({route,layerId:ids.get(l.id),name:l.name,reason:'文字没有唯一原生画板归属'});continue;}if(!requested.includes(board.id))continue;
   const problems=[...inherited,...l.issues].filter(i=>!includeHidden||!['隐藏文字层','智能对象或分组已隐藏'].includes(i));if(l.engineText.warp)problems.push('变形文字尚未完成深层修改验收');
   const id='craft-native:'+route.map(s=>s.psdId).concat(ids.get(l.id)).join('/'),box=mappedBox(l.box,matrix);
   if(!problems.length)for(const font of new Set(l.engineRuns.map(r=>r.style.postscript_name||r.style.font_family))){try{await doc.resolveFont(font);}catch(e){if(!collectFontIssues||!e.message.startsWith('该引擎中字体款式不存在或身份不唯一：'))throw e;problems.push('缺少字体 '+font);}}
   rows.push({...l,id,nativeRuntimeId:l.id,nativePath:l.enginePath.map(id=>ids.get(id)),route:structuredClone(route),persistentLayerId:ids.get(l.id),aliasKey:aliasRoute.concat(ids.get(l.id)).join('/'),box,localBox:[...l.box],nativeCanvas:[0,0,metadata.width,metadata.height],nativeFrames:frames,localToRoot:matrix,boardId:board.id,boardKey:board.boardKey,boardNames:[board.name],boardBox:[...board.box],depth:route.length,group:route.map(s=>s.name).concat(l.group||[]).filter(Boolean).join(' / '),visible:!inherited.some(i=>/隐藏/.test(i))&&l.visible,issues:problems,supported:!problems.length,mixedStyleRuns:l.engineRuns.map(r=>({from:r.start,to:r.end,signature:JSON.stringify(r.style)}))});
  }
  for(const node of nodes.filter(n=>/smart/i.test(n.kind))){
   const board=nodeOwner(node);if(!board){skipped.push({route,layerId:ids.get(node.id),name:node.name,reason:'智能对象没有原生画板归属'});continue;}if(!requested.includes(board.id))continue;
   const psdId=ids.get(node.id),step={psdId,name:node.name},problems=[...inherited];
   if(node.visible===false||node.ancestors.some(a=>a.visible===false))problems.push('智能对象或分组已隐藏');if(node.locked||node.ancestors.some(a=>a.locked))problems.push('智能对象或分组已锁定');
   if(!route.length&&nodes.some(n=>n.smartContents?.id===node.smartContents?.id&&(!nodeOwner(n)||!requested.includes(nodeOwner(n).id))))problems.push('共享智能对象包含未扫描的画板或画板外实例，请读取全部关联画板后重试');
   let mapping;try{if(node.smartSource?.kind!=='embedded')throw Error('链接对象不自动读取外部文件');mapping=placement(node.smartPlacement);}catch(e){issues.push({boardId:board.id,route:[...route,step],reason:e.message});continue;}
   await doc.session.execute('layer.smartObjects.editContents',{layer:node.id});
   try{const child=await doc.session.inspect();await visit([...route,step],[...aliasRoute,contents.get(node.smartContents.id)],multiply(matrix,mapping),problems,board,[...frames,{canvas:[0,0,child.width,child.height],matrix:mapping}]);}
   finally{await doc.session.request('doc.close',{});}
  }
 }
 await visit([],[],identity,[],null,[]);check(doc);
 return {metadata:{...root,containers:[],layers:rows,artboards:boards,documentCanvas:!nativeBoards.length,nativeTextIssues:issues,nativeTextSkipped:skipped,engineUnsupported:issues},documents};
}
function rowSignature(row){const {nativeRuntimeId,enginePath,parentId,engineText,...stable}=row;const {layer,...text}=engineText;return {...stable,engineText:text};}
function assertChanges(before,after,changes){
 const edits=new Map(changes.map(c=>[c.layerId,c]));for(const row of before.metadata.layers){const actual=after.metadata.layers.find(l=>l.id===row.id),c=edits.get(row.id);if(!actual)throw Error('深层文字修改后对象身份丢失');if(!c)assertSnapshot(rowSignature(row),rowSignature(actual),'未修改深层文字');else if(actual.original!==c.target)throw Error('批准深层文字写入不一致');}
 // Only text payloads and bounds on their true ancestor paths may change.
 for(const [key,a]of Object.entries(before.documents)){
  const b=after.documents[key];if(!b)throw Error('深层文档修改后丢失');const local=changes.filter(c=>before.metadata.layers.find(l=>l.id===c.layerId).route.map(s=>s.psdId).join('/')===key),affected=new Set();
  for(const row of before.metadata.layers.filter(l=>edits.has(l.id))){const parts=row.route.map(s=>s.psdId);if(key===parts.slice(0,key?key.split('/').length:0).join('/')){const depth=key?key.split('/').length:0;if(parts[depth]!=null)affected.add(parts[depth]);else for(const id of row.nativePath)affected.add(id);}}
  const clean=(doc)=>{const tree=list=>list.map(n=>{const v={...n,children:tree(n.children)};if(affected.has(n.id)||v.children.some(c=>c.affected)){delete v.bounds;v.affected=true;}if(local.some(c=>before.metadata.layers.find(l=>l.id===c.layerId).persistentLayerId===n.id))delete v.text;return v;});return {...doc,tree:tree(doc.tree),layers:doc.layers.filter(l=>!local.some(c=>before.metadata.layers.find(r=>r.id===c.layerId).persistentLayerId===l.id))};};
  assertSnapshot(clean(a),clean(b),'深层修改范围.'+key);
 }
}
function createNativeTextEngine({workflow}){
 const scans=new Map(),w=()=>typeof workflow==='function'?workflow():workflow;
 async function open(source){const doc=await w().document('photocraft',source.path);try{await doc.open(source.path);if(doc.sourceHash!==source.fingerprint)throw Error('深层文字原稿已变化');return doc;}catch(e){doc.close();throw e;}}
 async function validate({source,plan}){
  const scan=scans.get(plan.nativeTextScanId);if(!scan||!samePath(scan.source.path,source.path)||scan.source.fingerprint!==source.fingerprint||await hashFile(source.path)!==source.fingerprint)throw Error('原生文字定位已失效，请重新inspect_native_text');
  require('../../photoshop-artboard-plan.cjs').validateArtboardPlan(plan,scan.data.metadata);if(plan.operation!=='edit'||plan.deleteBoardIds?.length||plan.productMapping||plan.productTemplate)throw Error('深层文字修改必须保留原生画板');
  const format=path.extname(source.path).slice(1).toUpperCase();if(plan.outputFormat!=='auto'&&plan.outputFormat!==format)throw Error('深层文字必须保留源PSD/PSB格式');
  const changes=plan.boards.flatMap(b=>b.changes);if(!changes.length)throw Error('没有原生文字修改');
  for(const c of changes){const row=scan.data.metadata.layers.find(l=>l.id===c.layerId);if(!row?.supported)throw Error('深层文字存在未解决限制：'+row?.issues?.join('；'));const aliases=scan.data.metadata.layers.filter(l=>l.aliasKey===row.aliasKey),intent=c=>JSON.stringify([c.original,c.target,c.spans,c.anchor,c.layout]);for(const alias of aliases){const other=changes.find(c=>c.layerId===alias.id);if(!other||intent(other)!==intent(c))throw Error('共享智能对象的全部实例必须批准相同文案、样式及局部布局');}}
  return {scan,changes,format};
 }
 return {validate,
 capture(ids){return {schema:1,engine:'photocraft-native',scans:[...scans].filter(([id])=>ids.includes(id))};},
 restore(value){if(value?.schema!==1||value.engine!=='photocraft-native')return;for(const [id,scan]of value.scans||[])if(scan?.data?.metadata?.nativeTextScanId===id&&scan?.source?.fingerprint)scans.set(id,structuredClone(scan));while(scans.size>8)scans.delete(scans.keys().next().value);},
 async inspect({source,boardIds,scanId}){const prior=scanId&&scans.get(scanId);if(scanId&&(!prior||!samePath(prior.source.path,source.path)||prior.source.fingerprint!==source.fingerprint))throw Error('原生扫描来源已变化');const selected=boardIds?[...new Set([...(prior?.boardIds||[]),...boardIds])]:undefined,doc=await open(source);try{const data=await catalogue(doc,{boardIds:selected}),id='craft-native:'+crypto.randomUUID();data.metadata.nativeTextScanId=id;scans.set(id,{source:structuredClone(source),data,boardIds:selected||data.metadata.artboards.map(b=>b.id)});while(scans.size>8)scans.delete(scans.keys().next().value);await doc.verifySource();return data.metadata;}finally{doc.close();}},
 async run({source,plan,directory,onProgress=()=>{}}){
  const {scan,changes,format}=await validate({source,plan}),doc=await open(source);let reopened;
  try{
   const before=await catalogue(doc,{boardIds:scan.boardIds});assertSnapshot(scan.data.documents,before.documents,'深层扫描原稿');assertSnapshot(scan.data.metadata.layers.map(rowSignature),before.metadata.layers.map(rowSignature),'深层扫描目录');const originals=await doc.exportBoards(doc.directory+'/source-jpg',{format:'jpg'});onProgress({label:'在 PhotoCraft 副本中修改深层文字并逐层回嵌',indeterminate:true});
   const applied=new Set();for(const c of changes){const row=scan.data.metadata.layers.find(l=>l.id===c.layerId);if(applied.has(row.aliasKey))continue;applied.add(row.aliasKey);let depth=0;
    try{for(const step of row.route){const meta=await doc.inspect(),ids=persistent(meta),node=flatten(meta.raw.layers).find(n=>ids.get(n.id)===step.psdId);if(!node||node.name!==step.name||!/smart/i.test(node.kind)||node.smartSource?.kind!=='embedded')throw Error('嵌套对象来源已变化');await doc.session.execute('layer.smartObjects.editContents',{layer:node.id});depth++;}
     const meta=await doc.inspect(),ids=persistent(meta),layer=meta.layers.find(l=>ids.get(l.id)===row.persistentLayerId);if(!layer||layer.original!==c.original)throw Error('深层原文已变化');await doc.replace(layer.id,c);if(c.layout?.typography)await doc.applyTypography(layer.id,c.layout.typography);if(c.layout?.leading!==undefined)await doc.session.execute('type.setStyle',{layer:layer.id,leading:c.layout.leading/(meta.resolution/72)/(layer.scaleY||1)});if(c.layout?.offset)await doc.session.execute('type.edit',{layer:layer.id,move:c.layout.offset});doc.addWarnings(await doc.session.execute('layer.setProps',{layer:layer.id,name:row.name}));
     const actual=(await doc.inspect()).layers.find(l=>l.id===layer.id);if(!require('../../board-identity.cjs').contains(row.nativeCanvas,actual.box))throw Error('修改后的深层文字超出本对象画布，请调整原生局部布局');assertFrames(actual.box,row.nativeFrames);
     while(depth){const saved=await doc.session.execute('layer.smartObjects.saveContents',{});if(!saved.updated)throw Error('智能对象回嵌失败');await doc.session.request('doc.close',{});depth--;}
    }catch(e){doc.close();throw e;}
   }
   const expected=await catalogue(doc,{boardIds:scan.boardIds});assertChanges(before,expected,changes);check(doc);
   for(const c of changes){const l=expected.metadata.layers.find(l=>l.id===c.layerId),b=expected.metadata.artboards.find(b=>b.id===l.boardId);if(!require('../../board-identity.cjs').contains(b.box,l.box))throw Error('修改后的深层文字超出批准画板');}
   const png=await doc.exportBoards(doc.directory+'/expected-png',{format:'png'}),staged=doc.directory+'/native-edited.'+format.toLowerCase();await doc.save(staged);check(doc);reopened=await w().document('photocraft',staged);await reopened.open(staged);const actual=await catalogue(reopened,{boardIds:scan.boardIds});assertSnapshot(expected.documents,actual.documents,'深层保存重开');
   const images=await reopened.exportBoards(reopened.directory+'/reopened-png',{format:'png'});if(images.length!==png.length)throw Error('深层保存重开画板数量变化');for(let i=0;i<png.length;i++)if(!w().nativeImage.createFromBuffer(await fs.readFile(png[i].path)).toBitmap().equals(w().nativeImage.createFromBuffer(await fs.readFile(images[i].path)).toBitmap()))throw Error('深层保存重开实际像素变化');
   const actualRoot=await reopened.inspect(),selection=require('./delivery.cjs').deliverySelection({jobs:[]},actualRoot);await fs.mkdir(directory,{recursive:true});const stem=(plan.documentName||'Native')+'-PhotoCraft-'+crypto.randomUUID(),delivery=await require('./delivery.cjs').exportDelivery(reopened,actualRoot,selection,{nativeImage:w().nativeImage,destination:directory,stem});
   delivery.boards=delivery.boards.map((b,i)=>{const stable=actual.metadata.artboards[i];return {...b,boardId:stable.id,boardKey:stable.boardKey,nativeBoardId:b.boardId,sourceBoardId:stable.id,planIndex:plan.boards.findIndex(p=>p.templateId===stable.id),box:[...stable.box],sourceBox:[...stable.box],image:b.path,checks:plan.boards.find(p=>p.templateId===stable.id).changes};});for(let i=0;i<delivery.boards.length;i++){const b=delivery.boards[i];b.sourceImage=path.join(directory,stem+'.source-'+i+'.jpg');await fs.copyFile(originals[i].path,b.sourceImage,require('node:fs').constants.COPYFILE_EXCL);}
   const output=path.join(directory,stem+'.'+format.toLowerCase());await fs.copyFile(staged,output,require('node:fs').constants.COPYFILE_EXCL);await require('../../photoshop-delivery.cjs').verifyDelivery({output,delivery},{nativeImage:w().nativeImage,expectedBoards:actual.metadata.artboards.map(b=>({name:b.name,boardId:b.id,boardKey:b.boardKey,crop:b.box}))});await doc.verifySource();await reopened.verifySource();
   return {output,format,reopened:true,boards:delivery.boards,delivery,metadata:{...actual.metadata,nativeTextScanId:plan.nativeTextScanId,layers:actual.metadata.layers.map(l=>{const c=changes.find(c=>c.layerId===l.id);return {...l,...(c?{customText:c.target,recordId:c.recordIds[0],nativeVerifiedText:true,nativeLayout:c.layout}:{})};})},fingerprint:await hashFile(output),sourceFingerprint:source.fingerprint,artifactFingerprints:await Promise.all(delivery.boards.flatMap(b=>[b.path,b.sourceImage]).map(async file=>({path:file,hash:await hashFile(file)}))),engine:'photocraft',visualAcceptance:'pending'};
  }finally{reopened?.close();doc.close();}
 }
 };
}
module.exports={createNativeTextEngine,catalogue,persistent,canonical,placement,mappedBox,multiply,assertChanges,assertFrames};
