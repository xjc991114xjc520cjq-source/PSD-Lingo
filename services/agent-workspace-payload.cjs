// Model delivery only. The authoritative records and production plans stay in
// the workspace; no native reads, mutations or approval changes happen here.
function pageOptions(args={}){
 const integer=(v,fallback)=>Number.isFinite(Number(v))?Math.floor(Number(v)):fallback;
 return {offset:Math.max(0,integer(args.offset,0)),limit:Math.min(200,Math.max(1,integer(args.limit,40)))};
}
function recordPage(records,args={}){
 const {offset,limit}=pageOptions(args);
 return {records:args.includeRecords===false?[]:records.slice(offset,offset+limit),totalRecords:records.length,offset,limit,nextRecordOffset:args.includeRecords===false?null:offset+limit<records.length?offset+limit:null,recordsOmitted:args.includeRecords===false,
  recordRead:{tool:'workspace',arguments:{section:'records',offset:args.includeRecords===false?0:offset+limit,limit},note:'完整文案、recordId和单元格来源保存在软件中；仅在需要其余记录时分页读取，不要重新导入。'}};
}
function planSummary(plan){
 if(!plan)return null;
 return {summaryOnly:true,operation:plan.operation,outputFormat:plan.outputFormat,documentName:plan.documentName,nativeTextScanId:plan.nativeTextScanId,productCopyScanId:plan.productCopyScanId,
  ...(plan.imageReplacement?{imageReplacement:{sourceBoardId:plan.imageReplacement.sourceBoardId,objectId:plan.imageReplacement.objectId,copy:plan.imageReplacement.copy,fit:plan.imageReplacement.fit}}:{}),boardCount:plan.boards?.length||0,changeCount:(plan.boards||[]).reduce((n,b)=>n+(b.changes?.length||0),0),
  ...(plan.productTemplate?{productTemplate:{scanId:plan.productTemplate.scanId,templateCount:plan.productTemplate.templates?.length||1,requestCount:plan.productTemplate.requests?.length||0,skippedCleanupCount:plan.productTemplate.cleanupRequests?.length||0}}:{}),
  note:'制作使用软件中完整计划；此摘要不能作为新计划提交。需要检查具体计划时用workspace的fileIndex及includePlan:true，只读取回，不重做制作。'};
}
function fileIndices(files,args={}){
 if(args.fileIndex!==undefined){if(!Number.isInteger(args.fileIndex)||!files[args.fileIndex])throw Error('fileIndex 不存在，请先查看 workspace');return [args.fileIndex];}
 const {offset,limit}=pageOptions({offset:args.fileOffset,limit:args.fileLimit??10});
 return files.slice(offset,offset+limit).map((_,i)=>offset+i);
}
function layerForAgent(layer){
 // mixedStyleRuns retains the exact style ranges, including their style
 // signatures. Engine serialization trees and duplicate text/run copies are
 // not model planning fields; native production continues using the originals.
 const {engineNode,engineText,engineRuns,enginePath,nativeFrames,localToRoot,route,...result}=layer;
 return result;
}
function nativeMetadataForAgent(meta){
 const {raw,nativePhotoShapes,nativeVectorRoots,nativeVectorThreads,layers,...result}=meta;
 return {...result,layers:(layers||[]).map(layerForAgent),nativeInternalsOmitted:true};
}
module.exports={pageOptions,recordPage,planSummary,fileIndices,layerForAgent,nativeMetadataForAgent};
