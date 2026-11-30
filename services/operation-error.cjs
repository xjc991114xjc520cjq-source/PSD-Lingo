const codes=new Set(['TASK_INTERRUPTED','NATIVE_PLAN_WORKFLOW','TASK_RUN_LIMIT','adobe_preflight_timeout','adobe_preflight_failed','TOOL_ARGUMENTS','GEOMETRY_BOUNDS','CODEX_INITIALIZE_FAILED','CODEX_PROCESS_EXIT','CODEX_CONNECT_FAILED','ARTCRAFT_MEMORY_BUDGET','ATTACHMENT_REFERENCE_INVALID']);
// Only this data contract crosses IPC/model boundaries; never serialize an Error wholesale.
const box=v=>Array.isArray(v)&&v.length===4&&v.every(Number.isFinite)?[...v]:undefined;
function geometry(v){
 if(!v||typeof v!=='object'||Array.isArray(v))return undefined;
 const out={};
 for(const k of ['kind','role','objectId','layerId','boardKey','boardId','giftId','slotId','coordinateSpace','message','path'])if(typeof v[k]==='string'||typeof v[k]==='number'&&Number.isFinite(v[k]))out[k]=v[k];
 for(const k of ['actualBox','approvedBox','glyphBox','imageBox','cell','frame','box'])if(box(v[k]))out[k]=box(v[k]);
 for(const k of ['fileIndex','giftIndex','slotIndex'])if(Number.isInteger(v[k]))out[k]=v[k];
 if(Array.isArray(v.steps)&&v.steps.every(x=>Number.isInteger(x)))out.steps=[...v.steps];
 return Object.keys(out).length?out:undefined;
}
function structuredDetails(error){
 const out={};
 if(error?.resourceMemory&&typeof error.resourceMemory==='object'){
  const m=error.resourceMemory,r={};
  for(const k of ['estimatedBytes','budgetBytes','availablePhysicalBytes','commitHeadroomBytes','measuredFreeBytes','scratchAvailableBytes'])if(Number.isSafeInteger(m[k])&&m[k]>=0)r[k]=m[k];
  if(m.measurement==='engine-admission')r.measurement=m.measurement;
  if(['commit','physical','combined','unknown'].includes(m.limitingResource))r.limitingResource=m.limitingResource;
  if(Object.keys(r).length)out.resourceMemory=r;
 }
 for(const key of ['geometryIssues'])if(Array.isArray(error?.[key]))out[key]=error[key].map(geometry).filter(Boolean);
 if(error?.details&&typeof error.details==='object'){const g=geometry(error.details)||{};if(Array.isArray(error.details.geometryIssues))g.geometryIssues=error.details.geometryIssues.map(geometry).filter(Boolean);if(Object.keys(g).length)out.details=g;}
 if(error?.recovery&&typeof error.recovery==='object'){const r=geometry(error.recovery)||{};if(['adjust-layout','inspect-geometry','choose-file','check-resources','choose-attachment'].includes(error.recovery.kind))r.kind=error.recovery.kind;else delete r.kind;if(['workspace','preview','configure_product_template','typography_fonts','attachments'].includes(error.recovery.tool))r.tool=error.recovery.tool;if(typeof error.recovery.retryable==='boolean')r.retryable=error.recovery.retryable;if(Object.keys(r).length)out.recovery=r;}
 if(Number.isInteger(error?.totalAttachments)&&error.totalAttachments>=0)out.totalAttachments=error.totalAttachments;
 if(Array.isArray(error?.availableAttachments))out.availableAttachments=error.availableAttachments.slice(0,40).filter(v=>typeof v?.fileId==='string'&&v.fileId.length<=160&&typeof v.name==='string'&&['file','folder'].includes(v.type)).map(v=>({fileId:v.fileId,name:v.name.slice(0,500),type:v.type,...(/^att:[a-f0-9]{12}$/.test(v.attachmentRef||'')?{attachmentRef:v.attachmentRef}:{})}));
 if(Array.isArray(error?.contractIssues))out.contractIssues=error.contractIssues.map(v=>typeof v==='string'?v:v&&typeof v.path==='string'&&typeof v.rule==='string'?{path:v.path,rule:v.rule,...(v.expected!==undefined?{expected:JSON.parse(JSON.stringify(v.expected))}:{})}:geometry(v)).filter(Boolean);
 if(Array.isArray(error?.missingFields)&&error.missingFields.every(v=>typeof v==='string'))out.missingFields=[...error.missingFields];
 if(Number.isInteger(error?.totalFiles)&&error.totalFiles>=0)out.totalFiles=error.totalFiles;
 if(Array.isArray(error?.availableFiles))out.availableFiles=error.availableFiles.filter(v=>Number.isInteger(v?.fileIndex)&&typeof v.name==='string').map(v=>({fileIndex:v.fileIndex,name:v.name,...(typeof v.format==='string'?{format:v.format}:{})}));
 return out;
}
function errorDetails(error){return {...structuredDetails(error),...(/^[a-f0-9-]{36}$/.test(error?.reportId||'')?{reportId:error.reportId}:{}),...(error?.uncertain===true?{uncertain:true}:{}),...(codes.has(error?.code)?{errorCode:error.code}:{}),...(['preflight','connection','script','initialize','config-read','project-prepare','thread-prepare','audit-initialize','audit-config-read','audit-project-prepare','audit-thread-start','audit-audit-turn','audit-audit-validation'].includes(error?.nativePhase)?{nativePhase:error.nativePhase}:{}),...(Number.isInteger(error?.fileIndex)?{fileIndex:error.fileIndex}:{})};}
function restoreError(value){const error=Error(String(value?.error||'软件操作失败'));return Object.assign(error,errorDetails({...value,code:value?.errorCode}),codes.has(value?.errorCode)?{code:value.errorCode}:{});}
function interrupted(message='任务已暂停、终止或收到新说明，未应用过期结果'){return Object.assign(Error(message),{code:'TASK_INTERRUPTED'});}
module.exports={errorDetails,restoreError,interrupted};
