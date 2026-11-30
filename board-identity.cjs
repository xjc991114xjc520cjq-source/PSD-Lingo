// Names are labels, not identities. Keep source names intact, including duplicates.
const validBox=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0;
const sameBox=(a,b)=>validBox(a)&&validBox(b)&&a.every((n,i)=>Math.abs(n-b[i])<=.01);
const boxOf=b=>b?.boardBox||b?.crop||b?.box;
const nameOf=b=>b?.boardNames?.[0]??b?.name;
const idOf=b=>b?.boardId??(!b?.boardNames?b?.id:undefined);
function boardKey(b){return b?.boardKey||(idOf(b)!=null?'id:'+String(idOf(b)):validBox(boxOf(b))?'box:'+JSON.stringify([nameOf(b),boxOf(b)]):'name:'+String(nameOf(b)));}
function boardFields(b){return {boardKey:boardKey(b),...(idOf(b)!=null?{boardId:idOf(b)}:{})};}
function belongsToBoard(item,board,catalog=[]){
 if(item.boardKey)return item.boardKey===boardKey(board);
 if(item.boardId!=null&&board.boardId!=null)return String(item.boardId)===String(board.boardId);
 const box=item.boardBox||item.crop;
 if(validBox(box))return sameBox(box,boxOf(board));
 const names=item.boardNames||[item.name];
 return names.length===1&&names[0]===nameOf(board)&&catalog.filter(b=>nameOf(b)===names[0]).length<=1;
}
function contains(outer,inner){return validBox(outer)&&validBox(inner)&&inner[0]>=outer[0]-.01&&inner[1]>=outer[1]-.01&&inner[0]+inner[2]<=outer[0]+outer[2]+.01&&inner[1]+inner[3]<=outer[1]+outer[3]+.01;}
function selectBoard(boards,{boardKey:key,boardId,boardName,name,crop}={}){
 let candidates=boards;
 if(key)candidates=candidates.filter(b=>boardKey(b)===key);
 if(boardId!=null)candidates=candidates.filter(b=>String(idOf(b))===String(boardId));
 if(boardName||name)candidates=candidates.filter(b=>nameOf(b)===(boardName||name));
 if(crop)candidates=candidates.filter(b=>contains(boxOf(b),crop));
 if(candidates.length!==1)throw Error(candidates.length?'画板名称或范围不唯一，请指定 boardKey 或 boardId':'未找到对应画板或审验范围越界');
 return candidates[0];
}
function validateBoardIdentities(boards){
 if(!Array.isArray(boards)||!boards.length)throw Error('缺少明确的最终交付画板');
 const keys=new Set();for(const b of boards){const key=boardKey(b);if(typeof b.name!=='string'||!b.name||!validBox(b.crop)||keys.has(key))throw Error('最终交付画板身份或范围无效');keys.add(key);}
}
function expandBoardTargetIds(file,requested){
 const {boardGroups}=require('./design-layout-planner.cjs'),groups=boardGroups(file,requested);
 return file.layers.filter(l=>requested.includes(l)||groups.some(g=>belongsToBoard(l,g,groups))).map(l=>l.id);
}
module.exports={expandBoardTargetIds,validBox,sameBox,boxOf,boardKey,boardFields,belongsToBoard,contains,selectBoard,validateBoardIdentities};
