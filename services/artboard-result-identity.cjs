const {sameBox}=require('../board-identity.cjs');
function plannedBoardForResult(boards,result){
 const matches=b=>b&&b.templateId===result.sourceBoardId&&b.name===result.name&&sameBox(b.box,result.box);
 if(Number.isInteger(result.planIndex)){
  const b=boards[result.planIndex];if(!matches(b))throw Error('输出画板与批准计划身份不符');return b;
 }
 const candidates=boards.filter(matches);
 if(candidates.length!==1)throw Error('输出画板缺少唯一的批准计划身份');return candidates[0];
}
module.exports={plannedBoardForResult};
