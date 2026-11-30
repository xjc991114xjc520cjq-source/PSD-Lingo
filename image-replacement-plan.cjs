const {selectBoard,boardFields,contains,validateBoardIdentities}=require('./board-identity.cjs');
const valid=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0;
function visibleFit(target,assetSize,alpha){
 if(!valid(target)||!valid(alpha)||!Array.isArray(assetSize)||assetSize.length!==2||!assetSize.every(v=>Number.isInteger(v)&&v>0)||alpha[0]<0||alpha[1]<0||alpha[0]+alpha[2]>assetSize[0]||alpha[1]+alpha[3]>assetSize[1])throw Error('图片可见范围无效');
 const scale=Math.min(target[2]/alpha[2],target[3]/alpha[3]),visible=[target[0]+(target[2]-alpha[2]*scale)/2,target[1]+(target[3]-alpha[3]*scale)/2,alpha[2]*scale,alpha[3]*scale];
 return {scale,visibleBox:visible,box:[visible[0]-alpha[0]*scale,visible[1]-alpha[1]*scale,assetSize[0]*scale,assetSize[1]*scale]};
}
function buildImageReplacementPlan(file,args,metadata){
 if(file.format!=='AI')throw Error('当前图片副本替换支持AI画板，其他格式尚未接通此入口');
 validateBoardIdentities((metadata.artboards||[]).map(b=>({...b,crop:b.box})));
 const board=selectBoard(metadata.artboards,args),object=metadata.imageObjects?.find(o=>o.objectId===args.objectId);
 if(!object||object.boardId!==board.id||!object.sourceIdentity||!valid(object.visibleBox)||!contains(board.box,object.visibleBox))throw Error('请从inspect_images返回的当前画板图片目录选择明确objectId');
 if(object.supported===false)throw Error(object.reason||'目标图片当前不支持安全替换');
 const gap=args.gap??50;if(!Number.isFinite(gap)||gap<0)throw Error('副本间距须为非负像素');
 const name=args.copyName||board.name+'-替图';if(typeof name!=='string'||!name.trim()||/[\\/:*?"<>|\0]/.test(name)||metadata.artboards.some(b=>b.name===name))throw Error('副本画板名称无效或已存在');
 const asset=args.replacementAsset;if(!asset||typeof asset.fileId!=='string'||!asset.fileId||typeof asset.path!=='string'||!(/\.png$/i).test(asset.path)||!/^([a-f0-9]{64})$/i.test(asset.fingerprint||''))throw Error('替换图片必须来自本任务已验证的PNG附件');
 const right=Math.max(...metadata.artboards.map(b=>b.box[0]+b.box[2])),copyBox=[right+gap,board.box[1],board.box[2],board.box[3]];
 return {operation:'image-replacement',outputFormat:'AI',documentName:(file.name||'design').replace(/\.ai$/i,'')+'-替图',imageReplacement:{sourceBoardId:board.id,sourceBoardKey:boardFields(board).boardKey,objectId:object.objectId,sourceIdentity:object.sourceIdentity,asset:{...asset},fit:'visible-contain',copy:{name,side:'right',gap}},boards:[...metadata.artboards.map(b=>({name:b.name,templateId:b.id,mode:'preserve',box:[...b.box],changes:[]})),{name,templateId:board.id,mode:'copy',box:copyBox,changes:[]}]};
}
function validateImageReplacementPlan(plan,metadata){
 if(typeof plan?.documentName!=='string'||!plan.documentName.trim()||/[\\/:*?"<>|\x00-\x1f]/.test(plan.documentName)||/[. ]$/.test(plan.documentName))throw Error('图片替换输出文档名称无效');
 const p=plan?.imageReplacement;if(plan?.operation!=='image-replacement'||plan.outputFormat!=='AI'||!p||p.fit!=='visible-contain'||p.copy?.side!=='right'||plan.productTemplate||plan.productMapping||plan.nativeTextScanId||plan.productCopyScanId)throw Error('图片替换计划无效或混用其他制作计划');
 const rebuilt=buildImageReplacementPlan({format:'AI',name:plan.documentName+'.ai'},{boardId:p.sourceBoardId,boardKey:p.sourceBoardKey,objectId:p.objectId,replacementAsset:p.asset,copyName:p.copy.name,gap:p.copy.gap},metadata);
 if(p.sourceIdentity!==rebuilt.imageReplacement.sourceIdentity||JSON.stringify(plan.boards)!==JSON.stringify(rebuilt.boards))throw Error('图片替换来源、保留画板或副本范围已变化');return p;
}
module.exports={visibleFit,buildImageReplacementPlan,validateImageReplacementPlan};
