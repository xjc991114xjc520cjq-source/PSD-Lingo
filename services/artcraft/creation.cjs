'use strict';
const {selectBoard,sameBox,contains}=require('../../board-identity.cjs');
function creationBoard(job,metadata){
 const c=job.nativeCreation,p=job.previewLayout;
 if(!c||!Number.isInteger(job.layerId)||job.layerId>=0||job.original!==''||!p||typeof p.text!=='string'||!p.text.trim()||!/^#[\da-f]{6}$/i.test(c.color)||!['left','center','right'].includes(job.alignment))throw Error('Craft 新增文字身份、文案、颜色或对齐无效');
 const board=selectBoard(metadata.artboards,{boardKey:c.boardKey,boardId:c.boardId,boardName:c.boardName,crop:c.boardBox});
 if(!sameBox(board.box,c.boardBox)||!contains(board.box,job.box)||!contains(board.box,p.box))throw Error('Craft 新增文字超出指定画板或画板边界已变化');
 if(p.weight!=='original'||p.stretchX!==100||p.stretchY!==100||![p.size,p.leading,p.tracking].every(Number.isFinite)||p.size<=0||p.leading<=0)throw Error('Craft 新增文字排版尚不支持此参数');
 return board;
}
module.exports={creationBoard};
