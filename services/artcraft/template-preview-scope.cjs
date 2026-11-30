'use strict';
const policy=require('../template-board-work.cjs');
function previewScope(plan,ids){
 if(ids===undefined)return {partial:false,boards:plan.boards,requests:plan.productTemplate.requests,cleanupRequests:plan.productTemplate.cleanupRequests};
 if(!policy.canSample(plan)||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!plan.boards.some(b=>b.templateId===id)))throw Error('代表画板预览需要完整计划中的唯一源画板身份');
 const selected=new Set(ids),boards=plan.boards.filter(b=>selected.has(b.templateId));
 return {partial:boards.length<plan.boards.length,boards,requests:plan.productTemplate.requests.filter(r=>selected.has(r.boardId)),cleanupRequests:plan.productTemplate.cleanupRequests?.filter(r=>selected.has(r.boardId))};
}
function receipt(source,plan,scope,output,fingerprint){
 return {partial:scope.partial,executedSourceBoardIds:scope.requests.map(r=>r.boardId),boardReuse:scope.boards.map(b=>({boardId:b.templateId,key:policy.boardWorkKey(source,plan,b),output,fingerprint,partial:scope.partial,nativeRecord:{templateCheck:scope.requests.some(r=>r.boardId===b.templateId),cleanupCheck:scope.cleanupRequests?.some(r=>r.boardId===b.templateId)||false}}))};
}
module.exports={previewScope,receipt};
