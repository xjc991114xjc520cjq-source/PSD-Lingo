'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../../photoshop-file-io.cjs');
const {nativeNodes}=require('./artwork.cjs'),{vectorNativeMetadata}=require('./vector-artboards.cjs');
const {snapshot,assertSnapshot}=require('./snapshot.cjs');
const {contains,boardFields,selectBoard}=require('../../board-identity.cjs');
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const canonical=n=>{const {id,...rest}=n;return {...rest,...(n.kind?.children?{kind:{...n.kind,children:n.kind.children.map(canonical)}}:{})};};
function alphaPixels(image){
 const {width,height}=image.getSize();if(image.isEmpty()||!width||!height)throw Error('图片无法解码');
 const pixels=image.toBitmap(),rows=[];let x0=width,y0=height,x1=0,y1=0;
 for(let y=0;y<height;y++){let first=width,last=-1;for(let x=0;x<width;x++)if(pixels[(y*width+x)*4+3]){first=Math.min(first,x);last=x;}if(last>=0){rows.push([y,first,last+1]);x0=Math.min(x0,first);x1=Math.max(x1,last+1);y0=Math.min(y0,y);y1=y+1;}}
 if(!rows.length)throw Error('图片没有非透明可见内容');return {width,height,box:[x0,y0,x1-x0,y1-y0],rows};
}
function orientedBounds(alpha,m){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const [y,l,r] of alpha.rows)for(const x of [l,r])for(const yy of [y,y+1]){const xx=m[0]*x+m[2]*yy,yv=m[1]*x+m[3]*yy;x0=Math.min(x0,xx);x1=Math.max(x1,xx);y0=Math.min(y0,yv);y1=Math.max(y1,yv);}return [x0,y0,x1-x0,y1-y0];
}
function fitVisible(alpha,oldXf,target){
 const [a,b,c,d]=oldXf,sx=Math.hypot(a,b),sy=Math.hypot(c,d);if(sx<1e-9||sy<1e-9||Math.abs(a*c+b*d)>sx*sy*1e-6)throw Error('替图暂不支持退化或斜切图片变换');
 const m=[a/sx,b/sx,c/sy,d/sy],bb=orientedBounds(alpha,m),scale=Math.min(target[2]/bb[2],target[3]/bb[3]);
 return [...m.map(v=>v*scale),target[0]+target[2]/2-(bb[0]+bb[2]/2)*scale,target[1]+target[3]/2-(bb[1]+bb[3]/2)*scale];
}
function deltaMatrix(from,to){const [a,b,c,d,e,f]=from,det=a*d-b*c;if(Math.abs(det)<1e-12)throw Error('图片变换不可逆');const inv=[d/det,-b/det,-c/det,a/det,(c*f-d*e)/det,(b*e-a*f)/det];return [to[0]*inv[0]+to[2]*inv[1],to[1]*inv[0]+to[3]*inv[1],to[0]*inv[2]+to[2]*inv[3],to[1]*inv[2]+to[3]*inv[3],to[0]*inv[4]+to[2]*inv[5]+to[4],to[1]*inv[4]+to[3]*inv[5]+to[5]];}
function nativeBox(n){const im=n.kind,m=im.xf;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const x of [0,im.width])for(const y of [0,im.height]){const xx=m[0]*x+m[2]*y+m[4],yy=m[1]*x+m[3]*y+m[5];x0=Math.min(x0,xx);x1=Math.max(x1,xx);y0=Math.min(y0,yy);y1=Math.max(y1,yy);}return [x0,y0,x1-x0,y1-y0];}
const warnings=r=>{if(r.warnings?.length)throw Error('VectorCraft图片处理存在格式差异：'+r.warnings.join('；'));return r;};
async function measure(doc,id,nativeImage,extent){
 // The native isolation export retains every enclosing clip; alpha is measured from
 // rendered pixels, never inferred from the image's transparent geometric canvas.
 const selected=await doc.session.execute('select.set',{ids:[id]});if(selected.ids?.length!==1||selected.ids[0]!==id)throw Error('图片对象不能独立选择');
 const geometry=warnings(await doc.session.execute('document.exportSelection',{format:'vectorcraft',pdfCompatible:false,preview:false,compress:false})),bounds=geometry.bounds;
 if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)throw Error('图片隔离范围无效');
 const area=Math.max(extent[2]*extent[3],bounds[2]*bounds[3]),scale=Math.min(4,Math.sqrt(16000000/area));if(!Number.isFinite(scale)||scale<.5)throw Error('图片可见框测量范围过大');
 const r=warnings(await doc.session.execute('document.exportSelection',{format:'png',scale,background:'transparent'}));
 if(!Array.isArray(r.bounds)||r.bounds[2]*r.bounds[3]*scale*scale>18000000)throw Error('图片隔离渲染超出测量范围');
 const alpha=alphaPixels(nativeImage.createFromBuffer(Buffer.from(r.dataBase64,'base64'))),sx=r.bounds[2]/alpha.width,sy=r.bounds[3]/alpha.height;
 return {visibleBox:[r.bounds[0]+alpha.box[0]*sx,r.bounds[1]+alpha.box[1]*sy,alpha.box[2]*sx,alpha.box[3]*sy],measurement:'isolated-alpha-render',tolerance:Math.max(sx,sy)*2};
}
async function embeddedHash(doc,id,key){
 await doc.session.execute('select.set',{ids:[id]});const file=path.join(doc.directory,'embedded-proof-'+id+'.vectorcraft');
 warnings(await doc.session.execute('document.exportSelection',{path:file,format:'vectorcraft',pdfCompatible:false,preview:false,compress:false}));
 const bytes=await fs.readFile(file),marker=Buffer.from('\n\0VCBLOBS\0'),at=bytes.indexOf(marker),header=JSON.parse((at<0?bytes:bytes.subarray(0,at)).toString('utf8')),entry=header.images?.[key];if(!entry||entry.proxy)throw Error('保存重开后缺少完整嵌入图片');
 let image;if(typeof entry.data==='string')image=Buffer.from(entry.data,'base64');else if(at>=0&&Array.isArray(entry.blob)&&entry.blob.length===2&&entry.blob.every(Number.isSafeInteger)&&entry.blob.every(v=>v>=0)){const [offset,size]=entry.blob,start=at+marker.length+offset;if(start+size>bytes.length)throw Error('嵌入图片资源范围损坏');image=bytes.subarray(start,start+size);}else throw Error('无法核验嵌入图片资源');
 return crypto.createHash('sha256').update(image).digest('hex');
}
function createVectorImageReplacementEngine({workflow}){
 const w=()=>typeof workflow==='function'?workflow():workflow;
 const check=doc=>{if(doc.warnings.length)throw Error('VectorCraft文档处理存在格式差异：'+doc.warnings.join('；'));};
 async function renderBoards(doc,metadata,folder,onProgress){
  await fs.mkdir(folder,{recursive:true});const outputs=[];
  for(let i=0;i<metadata.artboards.length;i++){
   onProgress({label:'核对完整画板像素 '+(i+1)+'/'+metadata.artboards.length,indeterminate:true});
   const output=path.join(folder,(i+1)+'.png'),timeout=doc.session.timeoutMs;doc.session.timeoutMs=Math.max(timeout,600000);
   try{warnings(await doc.session.execute('document.export',{path:output,format:'png',artboard:i,ppi:72,background:'white'}));}finally{doc.session.timeoutMs=timeout;}
   outputs.push({path:output});
  }return outputs;
 }
 async function open(source){if(!source?.path||!/\.ai$/i.test(source.path)||!/^[a-f0-9]{64}$/i.test(source.fingerprint||''))throw Error('替图需要带指纹的AI原稿');const doc=await w().document('vectorcraft',source.path);try{const metadata=vectorNativeMetadata(await doc.open(source.path));if(doc.sourceHash!==source.fingerprint)throw Error('替图原稿已变化');check(doc);return {doc,metadata};}catch(e){await doc.closeAndWait();throw e;}}
 async function catalogue(doc,m,source,onlyObjectId){
  if(!w().nativeImage)throw Error('替图需要原生图片解码器');const objects=[];
  async function walk(n,ancestors=[]){
   if(['image','placeddocument'].includes(n.kind.type)){
    if(onlyObjectId&&onlyObjectId!=='i:'+n.id)return;
    const issues=[],raster=n.kind.type==='image',chain=[...ancestors,n];if(!raster)issues.push('嵌入矢量文档暂不支持栅格替图');
    if(chain.some(v=>v.visible===false||v.hidden||v.locked||v.kind.template))issues.push('图片或祖先隐藏、锁定或为模板');
    if(chain.some(v=>v.effects?.length||v.mask||v.opacity_mask||v.opacityMask||v.appearance?.effects?.length||v.appearance?.items?.length||v.perspective||v.intertwine||v.trace))issues.push('图片带未验收的外观、效果或透明蒙版');
    if(n.kind.link)issues.push('链接图片须先独立嵌入并重新检查');
    if(n.kind.placement?.clip)issues.push('图片自动置入裁切尚未验收');
    const box=raster?nativeBox(n):null,boards=box?m.artboards.filter(b=>box[0]<b.box[0]+b.box[2]&&box[0]+box[2]>b.box[0]&&box[1]<b.box[1]+b.box[3]&&box[1]+box[3]>b.box[1]):[];
    if(boards.length!==1)issues.push('图片必须对应唯一画板');const board=boards[0];let measured={visibleBox:null};
    if(!issues.length){try{measured=await measure(doc,n.id,w().nativeImage,board.box);if(!contains(board.box,measured.visibleBox))issues.push('图片可见部分跨出画板');fitVisible({rows:[[0,0,1]],box:[0,0,1,1]},n.kind.xf,[0,0,1,1]);}catch(e){issues.push(e.message);}}
    const identity=digest({fingerprint:source.fingerprint,node:n,ancestors:ancestors.map(v=>{const {children,...kind}=v.kind;return {...v,kind};}),board});
    objects.push({objectId:'i:'+n.id,sourceIdentity:identity,name:n.name||'图片 '+n.id,...(board?boardFields(board):{}),box,...measured,kind:raster?'raster-image':'placed-document',pixelWidth:n.kind.width,pixelHeight:n.kind.height,supported:!issues.length,issues,...(issues.length?{reason:issues.join('；')}:{})});
   }
   for(const child of n.kind.children||[])await walk(child,[...ancestors,n]);
  }
  for(const root of m.nativeVectorRoots)await walk(root);await doc.verifySource();return {...m,imageObjects:objects};
 }
 async function prepare(source,plan){
  const opened=await open(source);try{const m=await catalogue(opened.doc,opened.metadata,source,plan?.imageReplacement?.objectId),p=plan?.imageReplacement;
   if(plan?.operation!=='image-replacement'||plan.outputFormat!=='AI'||!p||p.fit!=='visible-contain'||p.copy?.side!=='right'||plan.deleteBoardIds?.length||plan.productMapping||plan.productTemplate||plan.nativeTextScanId||plan.productCopyScanId||plan.boards?.some(b=>b.changes?.length))throw Error('图片替换计划合同无效或混入其他修改');
   const board=selectBoard(m.artboards,{boardId:p.sourceBoardId,boardKey:p.sourceBoardKey}),object=m.imageObjects.find(o=>o.objectId===p.objectId);
   if(!object||object.sourceIdentity!==p.sourceIdentity||!object.supported||object.boardId!==board.id)throw Error('替图对象身份、可见框或可编辑状态已变化');
   if(typeof p.copy.name!=='string'||!p.copy.name.trim()||/[\\/:*?"<>|\0]/.test(p.copy.name)||m.artboards.some(b=>b.name===p.copy.name)||!Number.isFinite(p.copy.gap)||p.copy.gap<0)throw Error('副本名称或间距无效');
   const copyBox=[Math.max(...m.artboards.map(b=>b.box[0]+b.box[2]))+p.copy.gap,board.box[1],board.box[2],board.box[3]],boards=[...m.artboards.map(b=>({name:b.name,templateId:b.id,mode:'preserve',box:[...b.box],changes:[]})),{name:p.copy.name,templateId:board.id,mode:'copy',box:copyBox,changes:[]}];
   if(JSON.stringify(plan.boards)!==JSON.stringify(boards))throw Error('批准的原画板保留计划或副本范围已变化');
   const asset=p.asset;if(!asset?.path||!path.isAbsolute(asset.path)||!/\.png$/i.test(asset.path)||!/^[a-f0-9]{64}$/i.test(asset.fingerprint||''))throw Error('替换素材需要带指纹的PNG');
   const stat=await fs.stat(asset.path);if(!stat.isFile()||await hashFile(asset.path)!==asset.fingerprint)throw Error('替换PNG已变化或不是文件');
   // Detect native AI fallbacks before spending time rendering/copying the art.
   // This is a real format compatibility probe, without a new file-size policy.
   warnings(await opened.doc.session.execute('document.export',{path:path.join(opened.doc.directory,'source-compatibility.ai'),format:'ai'}));
   const bytes=await fs.readFile(asset.path);if(bytes.length<24||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.toString('ascii',12,16)!=='IHDR'||!bytes.readUInt32BE(16)||!bytes.readUInt32BE(20))throw Error('替换PNG格式或尺寸无效');
   const alpha=alphaPixels(w().nativeImage.createFromBuffer(bytes));if(await hashFile(asset.path)!==asset.fingerprint)throw Error('读取替换素材期间文件已变化');
   return {...opened,metadata:m,board,object,asset,bytes,alpha,p,copyBox};
  }catch(e){await opened.doc.closeAndWait();throw e;}
 }
 return {
  async inspect({source}){const {doc,metadata}=await open(source);try{return await catalogue(doc,metadata,source);}finally{await doc.closeAndWait();}},
  async validate({source,plan}){const r=await prepare(source,plan);try{return {valid:true,imageObject:r.object};}finally{await r.doc.closeAndWait();}},
  async run({source,plan,directory,onProgress=()=>{}}){
   const {doc,metadata:before,board,object,asset,bytes,alpha,p,copyBox}=await prepare(source,plan);let probe,reopened;
   try{
    for(const l of before.layers.filter(l=>l.visible))for(const r of l.engineRuns)await doc.resolveFont(r.style.font_family+' · '+r.style.font_style);
    const originalPng=await renderBoards(doc,before,doc.directory+'/original-png',onProgress);
    const allBoxes=[];function collect(n){if(n.kind==='Layer'){(n.children||[]).forEach(collect);return;}if(n.bounds)allBoxes.push(Array.isArray(n.bounds)?n.bounds:[n.bounds.x,n.bounds.y,n.bounds.width,n.bounds.height]);}before.raw.layers.forEach(collect);
    const overlaps=b=>b[0]<copyBox[0]+copyBox[2]-.01&&b[0]+b[2]>copyBox[0]+.01&&b[1]<copyBox[1]+copyBox[3]-.01&&b[1]+b[3]>copyBox[1]+.01;
    if(allBoxes.some(overlaps))throw Error('批准的右侧副本位置与画板外原对象重叠，请增加副本间距');
    const dx=copyBox[0]-board.box[0],dy=copyBox[1]-board.box[1],index=board.id-1;
    onProgress({label:'在右侧画板副本中替换图片并核对可见大小',indeterminate:true});
    const copied=await doc.session.execute('artboard.move',{index,dx,dy,copy:true,moveArt:true,lockedAndHidden:true,patterns:true});
    const copyMetadata=await doc.inspect(),copyBoard=copyMetadata.artboards[copied.index],map=new Map();if(!copyBoard||copyMetadata.artboards.length!==before.artboards.length+1)throw Error('副本画板数量不符');
    probe=await w().document('vectorcraft',source.path);await probe.open(source.path);await probe.session.execute('artboard.setProps',{index,locked:false});
    const moved=await probe.session.execute('artboard.move',{index,dx,dy,moveArt:true,lockedAndHidden:true,patterns:true}),probeM=await probe.inspect(),expectedNodes=nativeNodes(probeM.nativeVectorRoots),copyNodes=nativeNodes(copyMetadata.nativeVectorRoots);
    if(moved.moved.length!==copied.moved.length)throw Error('画板副本缺少原生对象');
    function pair(a,b){if(!a||!b)throw Error('画板副本对象不完整');map.set(a.id,b.id);const ac=a.kind.children||[],bc=b.kind.children||[];if(ac.length!==bc.length)throw Error('画板副本子对象不完整');for(let i=0;i<ac.length;i++)pair(ac[i],bc[i]);}
    for(let i=0;i<moved.moved.length;i++){const a=expectedNodes.get(moved.moved[i]),b=copyNodes.get(copied.moved[i]);assertSnapshot(canonical(a),canonical(b),'完整画板复制');pair(a,b);}check(probe);await probe.verifySource();await probe.closeAndWait();probe=null;
    const id=map.get(Number(object.objectId.slice(2)));if(!id)throw Error('图片未包含在复制画板中');
    await doc.session.execute('artboard.setProps',{index:copied.index,name:p.copy.name});
    const assetPath=path.join(doc.directory,'replacement.png');await fs.writeFile(assetPath,bytes,{flag:'wx'});if(await hashFile(assetPath)!==asset.fingerprint)throw Error('暂存替图素材指纹不符');
    const target=[object.visibleBox[0]+dx,object.visibleBox[1],object.visibleBox[2],object.visibleBox[3]],old=copyNodes.get(id),desired=fitVisible(alpha,old.kind.xf,target);
    const relinked=await doc.session.execute('links.relink',{ids:[id],path:assetPath,scope:'selected',preserve:'transforms'});if(!relinked.relinked?.includes(id))throw Error('图片资源替换未成功');
    const embedded=await doc.session.execute('links.embed',{ids:[id]});if(!embedded.embedded?.includes(id))throw Error('替换图片未嵌入文档');
    const placed=await doc.session.execute('document.node',{id});await doc.session.execute('object.transform',{ids:[id],matrix:deltaMatrix(placed.kind.xf,desired),strokes:false,corners:false,patterns:false});
    let actualVisible=await measure(doc,id,w().nativeImage,copyBoard.box);
    const samplingTolerance=Math.max(object.tolerance,actualVisible.tolerance)*3,kernelTolerance=samplingTolerance+2*Math.max(Math.hypot(desired[0],desired[1]),Math.hypot(desired[2],desired[3]));
    const rawBox=orientedBounds(alpha,desired);rawBox[0]+=desired[4];rawBox[1]+=desired[5];
    if(rawBox.some((v,i)=>Math.abs(v-actualVisible.visibleBox[i])>kernelTolerance))throw Error('替换图片被原裁切或效果截断，实际alpha可见范围不符');
    // Resampling can extend alpha by a source pixel. Fit the measured native
    // result once, preserving its orientation and a single uniform scale.
    const measured=actualVisible.visibleBox,k=Math.min(target[2]/measured[2],target[3]/measured[3]),tx=target[0]+target[2]/2-k*(measured[0]+measured[2]/2),ty=target[1]+target[3]/2-k*(measured[1]+measured[3]/2);
    if(Math.abs(k-1)>1e-9||Math.abs(tx)>1e-9||Math.abs(ty)>1e-9){await doc.session.execute('object.transform',{ids:[id],matrix:[k,0,0,k,tx,ty],strokes:false,corners:false,patterns:false});for(let i=0;i<4;i++)desired[i]*=k;desired[4]=desired[4]*k+tx;desired[5]=desired[5]*k+ty;actualVisible=await measure(doc,id,w().nativeImage,copyBoard.box);}
    const visible=actualVisible.visibleBox,tolerance=Math.max(object.tolerance,actualVisible.tolerance)*3;
    if(visible[2]>target[2]+tolerance||visible[3]>target[3]+tolerance||Math.abs(visible[0]+visible[2]/2-target[0]-target[2]/2)>tolerance||Math.abs(visible[1]+visible[3]/2-target[1]-target[3]/2)>tolerance||Math.min(Math.abs(visible[2]-target[2]),Math.abs(visible[3]-target[3]))>tolerance)throw Error('替换图片实际可见内容未等比居中贴合原可见框');
    const expected=await doc.inspect();check(doc);const finalNodes=nativeNodes(expected.nativeVectorRoots),replacement=finalNodes.get(id);assertSnapshot(desired,replacement.kind.xf,'图片可见内容变换');
    const {kind:oldKind,...oldProps}=old,{kind:newKind,...newProps}=replacement;assertSnapshot(oldProps,newProps,'替图对象原生属性');
    // Compare every copied node against the proven complete clone, replacing just
    // this image's resource/size/transform. Original subtrees are filtered by id.
    for(const copiedId of copied.moved){const clone=structuredClone(copyNodes.get(copiedId));function replace(n){if(n.id===id)n.kind=structuredClone(replacement.kind);for(const c of n.kind.children||[])replace(c);}replace(clone);assertSnapshot(clone,finalNodes.get(copiedId),'副本其他对象及叠放保留');}
    const originalIds=new Set(nativeNodes(before.nativeVectorRoots).keys());function originalOnly(n){return {...n,...(n.kind.children?{kind:{...n.kind,children:n.kind.children.filter(c=>originalIds.has(c.id)).map(originalOnly)}}:{})};}
    assertSnapshot(before.nativeVectorRoots,expected.nativeVectorRoots.filter(n=>originalIds.has(n.id)).map(originalOnly),'全部原画板对象');assertSnapshot(before.artboards.map(({nativePath,...b})=>b),expected.artboards.slice(0,before.artboards.length),'全部原画板');
    // Render the approved copy once. Reopened PNGs are reused for JPG delivery,
    // avoiding a third complete native render and any preview downsampling.
    const staged=doc.directory+'/replaced.ai';await doc.save(staged);check(doc);await doc.verifySource();
    const expectedCopyPng=path.join(doc.directory,'approved-copy.png'),timeout=doc.session.timeoutMs;doc.session.timeoutMs=Math.max(timeout,600000);
    try{warnings(await doc.session.execute('document.export',{path:expectedCopyPng,format:'png',artboard:copied.index,ppi:72,background:'white'}));}finally{doc.session.timeoutMs=timeout;}
    reopened=await w().document('vectorcraft',staged);const after=await reopened.open(staged);check(reopened);assertSnapshot(snapshot(expected),snapshot(after),'替图保存重开');
    if(replacement.kind.width!==alpha.width||replacement.kind.height!==alpha.height||replacement.kind.link||await embeddedHash(reopened,id,replacement.kind.key)!==asset.fingerprint)throw Error('保存重开后替换图片字节、尺寸或嵌入状态不符');
    const afterPng=await renderBoards(reopened,after,reopened.directory+'/verified-png',onProgress);
    const pixels=async file=>w().nativeImage.createFromBuffer(await fs.readFile(file)).toBitmap();for(let i=0;i<before.artboards.length;i++)if(!(await pixels(originalPng[i].path)).equals(await pixels(afterPng[i].path)))throw Error('替图后原画板像素变化');
    if(!(await pixels(expectedCopyPng)).equals(await pixels(afterPng[copied.index].path)))throw Error('副本保存重开后像素变化');
    await fs.mkdir(directory,{recursive:true});const stem='ImageReplacement-VectorCraft-'+crypto.randomUUID(),selection=after.artboards.map((b,i)=>({name:b.name,...boardFields(b),crop:[...b.box],index:i}));
    const jpgDirectory=path.join(directory,stem+'-JPG');await fs.mkdir(jpgDirectory,{recursive:true});const named=require('../../board-export-files.cjs').boardFiles(selection),delivered=[];
    for(let i=0;i<selection.length;i++){const b=selection[i],image=w().nativeImage.createFromBuffer(await fs.readFile(afterPng[i].path)),size=image.getSize();if(image.isEmpty()||size.width!==Math.round(b.crop[2])||size.height!==Math.round(b.crop[3]))throw Error('JPG交付原始像素尺寸不符');const target=path.join(jpgDirectory,named[i].file);await fs.writeFile(target,image.toJPEG(95),{flag:'wx'});delivered.push({name:b.name,boardId:b.boardId,boardKey:b.boardKey,crop:[...b.crop],path:target,scale:1});}
    const output=path.join(directory,stem+'.ai');await fs.copyFile(staged,output,require('node:fs').constants.COPYFILE_EXCL);
    require('../../photoshop-delivery.cjs').validateBoards(delivered);
    for(let i=0;i<delivered.length;i++){const b=delivered[i],jpg=await fs.readFile(b.path),im=w().nativeImage.createFromBuffer(jpg),size=im.getSize();if(im.isEmpty()||size.width!==Math.round(b.crop[2])||size.height!==Math.round(b.crop[3]))throw Error('最终JPG原始尺寸核验失败');Object.assign(b,{width:size.width,height:size.height,hash:crypto.createHash('sha256').update(jpg).digest('hex')});}
    const delivery={reopened:true,verified:true,boards:delivered,rasterWarnings:[],nativeHash:await hashFile(output)};
    if(await hashFile(asset.path)!==asset.fingerprint)throw Error('交付前替图素材已变化');await doc.verifySource();await reopened.verifySource();
    const boards=delivery.boards.map(b=>({...b,image:b.path,box:[...b.crop]}));return {output,format:'AI',fingerprint:await hashFile(output),sourceFingerprint:source.fingerprint,metadata:after,boards,delivery,artifactFingerprints:await Promise.all(boards.map(async b=>({path:b.path,hash:await hashFile(b.path)}))),engine:'vectorcraft',reopened:true,imageReplacement:{objectId:object.objectId,copiedObjectId:id,sourceVisibleBox:object.visibleBox,visibleBox:actualVisible.visibleBox,assetFingerprint:asset.fingerprint,originalBoardsPixelIdentical:true},visualAcceptance:'pending'};
   }finally{await probe?.closeAndWait();await reopened?.closeAndWait();await doc.closeAndWait();}
  }
 };
}
module.exports={createVectorImageReplacementEngine,alphaPixels,fitVisible,deltaMatrix,orientedBounds};
