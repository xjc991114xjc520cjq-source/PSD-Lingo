'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
module.exports=async({source,output,workflow,kind,scan,editedKey,out})=>{
 const a=await workflow.document(kind,source),b=await workflow.document(kind,output);
 try{const before=await a.open(source),after=await b.open(output),edited=scan.items.find(l=>l.key===editedKey),boards=before.artboards.filter(b=>b.id!==edited.board.id);assert.equal(boards.length,1);const images=await a.exportBoards(a.directory+'/baseline',{format:'png'}),actual=await b.exportBoards(b.directory+'/after',{format:'png'});for(const board of boards){const i=before.artboards.indexOf(board),j=after.artboards.findIndex(b=>b.name===board.name&&JSON.stringify(b.box)===JSON.stringify(board.box));assert(j>=0);assert(workflow.nativeImage.createFromPath(images[i].path).toBitmap().equals(workflow.nativeImage.createFromPath(actual[j].path).toBitmap()));}await fs.writeFile(out+'/unchanged-board-verified.json',JSON.stringify({passed:true,otherSameNameBoardPixelIdentical:true,partialOutput:output},null,2));
 }finally{a.close();b.close();}
};
