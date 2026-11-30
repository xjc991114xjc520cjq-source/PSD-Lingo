const codes=new Set(['TASK_INTERRUPTED','NATIVE_PLAN_WORKFLOW','TASK_RUN_LIMIT','adobe_preflight_timeout','adobe_preflight_failed','ARTCRAFT_MEMORY_BUDGET']);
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
 return out;
}
function errorDetails(error){return {...(/^[a-f0-9-]{36}$/.test(error?.reportId||'')?{reportId:error.reportId}:{}),...(error?.uncertain===true?{uncertain:true}:{}),...(codes.has(error?.code)?{errorCode:error.code}:{}),...(['preflight','connection','script'].includes(error?.nativePhase)?{nativePhase:error.nativePhase}:{}),...(Number.isInteger(error?.fileIndex)?{fileIndex:error.fileIndex}:{}),...memoryDetails(error)};}
function restoreError(value){const error=Error(String(value?.error||'软件操作失败'));return Object.assign(error,errorDetails({...value,code:value?.errorCode}),codes.has(value?.errorCode)?{code:value.errorCode}:{});}
function interrupted(message='任务已暂停、终止或收到新说明，未应用过期结果'){return Object.assign(Error(message),{code:'TASK_INTERRUPTED'});}
module.exports={errorDetails,restoreError,interrupted};
