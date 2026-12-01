const codes=new Set(['AUTHORIZATION_NETWORK_UNAVAILABLE','AUTHORIZATION_REQUIRED','TASK_INTERRUPTED','NATIVE_PLAN_WORKFLOW','TASK_RUN_LIMIT','adobe_preflight_timeout','adobe_preflight_failed','ARTCRAFT_MEMORY_BUDGET','ATTACHMENT_REFERENCE_INVALID']);
// Port only 734cee5's bounded memory contract; retain this Mac baseline's errors.
function memoryDetails(error){
 const out={};
 if(error?.resourceMemory&&typeof error.resourceMemory==='object'){
  const m=error.resourceMemory,r={};
  for(const k of ['estimatedBytes','budgetBytes','availablePhysicalBytes','commitHeadroomBytes','measuredFreeBytes','scratchAvailableBytes'])if(Number.isSafeInteger(m[k])&&m[k]>=0)r[k]=m[k];
  if(m.measurement==='engine-admission')r.measurement=m.measurement;
  if(['commit','physical','combined','unknown'].includes(m.limitingResource))r.limitingResource=m.limitingResource;
  if(Object.keys(r).length)out.resourceMemory=r;
 }
 if(error?.recovery?.kind==='check-resources')out.recovery={kind:'check-resources',...(typeof error.recovery.retryable==='boolean'?{retryable:error.recovery.retryable}:{})};
 if(error?.recovery?.kind==='choose-attachment')out.recovery={kind:'choose-attachment',...(error.recovery.tool==='attachments'?{tool:'attachments'}:{}),...(typeof error.recovery.retryable==='boolean'?{retryable:error.recovery.retryable}:{})};
 if(Number.isInteger(error?.totalAttachments)&&error.totalAttachments>=0)out.totalAttachments=error.totalAttachments;
 if(Array.isArray(error?.availableAttachments))out.availableAttachments=error.availableAttachments.slice(0,40).filter(v=>typeof v?.fileId==='string'&&v.fileId.length<=160&&typeof v.name==='string'&&['file','folder'].includes(v.type)).map(v=>({fileId:v.fileId,name:v.name.slice(0,500),type:v.type,...(/^att:[a-f0-9]{12}$/.test(v.attachmentRef||'')?{attachmentRef:v.attachmentRef}:{})}));
 return out;
}
function errorDetails(error){return {...(/^(?:ERR_[A-Z_]{1,64}|TIMEOUT|NETWORK_ERROR)$/.test(error?.networkCode||'')?{networkCode:error.networkCode}:{}),...(/^[a-f0-9-]{36}$/.test(error?.reportId||'')?{reportId:error.reportId}:{}),...(error?.uncertain===true?{uncertain:true}:{}),...(codes.has(error?.code)?{errorCode:error.code}:{}),...(['authorization','preflight','connection','script'].includes(error?.nativePhase)?{nativePhase:error.nativePhase}:{}),...(Number.isInteger(error?.fileIndex)?{fileIndex:error.fileIndex}:{}),...memoryDetails(error)};}
function restoreError(value){const error=Error(String(value?.error||'软件操作失败'));return Object.assign(error,errorDetails({...value,code:value?.errorCode}),codes.has(value?.errorCode)?{code:value.errorCode}:{});}
function interrupted(message='任务已暂停、终止或收到新说明，未应用过期结果'){return Object.assign(Error(message),{code:'TASK_INTERRUPTED'});}
module.exports={errorDetails,restoreError,interrupted};
