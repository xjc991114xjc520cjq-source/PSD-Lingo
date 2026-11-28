'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
module.exports=async({source,output,workflow,kind,scan,edits,out})=>{
 const before=await workflow.read(source),doc=await workflow.document(kind,output),{assertSnapshot}=require('../../services/artcraft/snapshot.cjs'),{mapRuns}=require('../../services/artcraft/text-runs.cjs'),{spansFor}=require('../../services/artcraft/source-spans.cjs');
 try{const after=await doc.open(output);for(const e of edits){const row=scan.items.find(l=>l.key===e.key),original=before.metadata.layers.find(l=>l.id===row.layerId),actual=after.layers.find(l=>l.name===row.name&&l.original===e.target&&l.boardId===original.boardId)||after.layers.find(l=>l.id===row.layerId);assert.equal(actual.original,e.target);assertSnapshot(original.transform,actual.transform,'bulk mixed original transform');const sourceRuns=kind==='photocraft'?original.engineRuns:original.engineRuns.map(r=>({text:[...original.original].slice(r.start,r.end).join(''),style:r.style}));const expected=mapRuns(kind,e.original,e.target,sourceRuns,spansFor(e.original,e.target));assert(new Set(expected.map(r=>JSON.stringify(r.style))).size>1);for(let i=0;i<[...e.target].length;i++)assertSnapshot(expected.find(r=>i>=r.start&&i<r.end).style,actual.engineRuns.find(r=>i>=r.start&&i<r.end).style,'bulk mixed character '+i);}
 await fs.writeFile(out+'/mixed-styles-verified.json',JSON.stringify({passed:true,allTargetCharacterStyles:true,originalTransform:true,nativeReopen:true,engine:kind},null,2));
 }finally{doc.close();}
};
