// Footer hiding needs a real owned content rectangle, never an adjustment influence envelope.
const adjustment=/^(?:LayerKind\.)?(?:ADJUSTMENT|BLACKANDWHITE|BRIGHTNESSCONTRAST|CHANNELMIXER|COLORBALANCE|COLORLOOKUP|CURVES|EXPOSURE|GRADIENTMAP|HUESATURATION|INVERSION|LEVELS|PHOTOFILTER|POSTERIZE|SELECTIVECOLOR|THRESHOLD|VIBRANCE)$/i;
const hasExactGeometry=o=>!!o&&['group','smart','pixel','text'].includes(o.kind)&&!adjustment.test(String(o.nativeKind||''))&&o.boundsExact!==false&&o.layoutEligible!==false&&o.supported!==false;
const rect=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>0&&r[3]>0;
function validateUserEvidence(entries,task){
 if(entries===undefined)return;
 const messages=require('./request-text-replacements.cjs').userMessages(task);
 if(!Array.isArray(entries)||entries.some(e=>typeof e?.evidence!=='string'||!e.evidence.trim()||!messages.some(t=>t.includes(e.evidence))))throw Error('跳过画板底部清理必须引用本次用户需求或补充原句，不能来自助手或附件');
}
function compileCleanup(scan,mapping,entries){
 if(entries===undefined)return [];
 if(!Array.isArray(entries)||new Set(entries.map(e=>e?.boardId)).size!==entries.length)throw Error('跳过画板清理列表无效或重复');
 return entries.map(e=>{
  if(!e||Object.keys(e).some(k=>!['boardId','oldObjectIds','replaceRegion','reason','evidence','confirmed'].includes(k))||e.confirmed!==true||typeof e.reason!=='string'||!e.reason.trim()||typeof e.evidence!=='string'||!e.evidence.trim())throw Error('跳过画板清理需要明确批准、依据与用户原句');
  const approval=mapping.approved.boards.find(b=>b.boardId===e.boardId),board=scan.sourceBoards.find(b=>b.id===e.boardId);
  if(approval?.action!=='skip'||!board||board.nativePath?.length!==1)throw Error('旧底部清理仅适用于当前批准的skip画板');
  const r=e.replaceRegion;if(!rect(r)||r[0]<0||r[1]<0||r[0]+r[2]>1||r[1]+r[3]>1||Math.abs(r[1]+r[3]-1)>.000001||r[1]<=0)throw Error('清理范围必须是明确的画板底部区域，不能覆盖整板');
  const region=[board.box[0]+r[0]*board.box[2],board.box[1]+r[1]*board.box[3],r[2]*board.box[2],r[3]*board.box[3]];
  if(!Array.isArray(e.oldObjectIds)||!e.oldObjectIds.length||new Set(e.oldObjectIds).size!==e.oldObjectIds.length)throw Error('请明确指定旧底部对象，不允许按区域自动全删');
  // AI artboards are geometric regions, not parents in the native object tree.
  // The format comes from the validated scan, never from tool cleanup arguments.
  const geometricBoard=scan.sourceInventory.format==='AI';
  const oldObjects=e.oldObjectIds.map(id=>{
   const o=scan.sourceInventory.objects.find(o=>o.id===id);
   if(!o||!hasExactGeometry(o)||o.artboard||o.document||o.boardId!==e.boardId||o.steps?.length!==1||!Array.isArray(o.nativePath)||!o.nativePath.length||o.nativePath.some(v=>!Number.isInteger(v)||v<0)||!geometricBoard&&(o.nativePath.length<=board.nativePath.length||!board.nativePath.every((v,i)=>v===o.nativePath[i]))||!rect(o.box))throw Error('旧底部对象来源失效、非精确或不属于此画板');
   const visible=[Math.max(o.box[0],board.box[0]),Math.max(o.box[1],board.box[1]),Math.min(o.box[0]+o.box[2],board.box[0]+board.box[2]),Math.min(o.box[1]+o.box[3],board.box[1]+board.box[3])];
   if(visible[2]<=visible[0]||visible[3]<=visible[1]||visible[0]<region[0]-.5||visible[1]<region[1]-.5||visible[2]>region[0]+region[2]+.5||visible[3]>region[1]+region[3]+.5)throw Error('旧底部对象必须完整位于批准范围，不得影响主图');
   return structuredClone(o);
  });
  if(oldObjects.some((o,i)=>oldObjects.some((p,j)=>i!==j&&p.nativePath.length<=o.nativePath.length&&p.nativePath.every((v,k)=>v===o.nativePath[k]))))throw Error('清理对象不能重复选择父子层');
  return {boardId:board.id,boardKey:'id:'+board.id,name:board.name,box:board.box.slice(),nativePath:board.nativePath.slice(),mode:'hide',region,oldObjects,reason:e.reason,evidence:e.evidence,confirmed:true};
 });
}
module.exports={compileCleanup,validateUserEvidence};
