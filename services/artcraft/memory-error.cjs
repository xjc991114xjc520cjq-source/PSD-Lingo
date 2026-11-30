'use strict';
// Older native CLIs report admission budgets as text. Interpret only this exact
// contract: a present-day OS reading cannot establish the failed open's snapshot.
function memoryError(error,{kind,method}={}){
 if(kind!=='photocraft'||method!=='doc.open')return error;
 const match=/^PSD import needs an estimated (\d+) bytes of pixel memory; limit is (\d+) bytes\./.exec(error.message);
 if(!match)return error;
 const estimatedBytes=Number(match[1]),budgetBytes=Number(match[2]);
 if(!Number.isSafeInteger(estimatedBytes)||!Number.isSafeInteger(budgetBytes)||estimatedBytes<=0||budgetBytes<=0)return error;
 const resourceMemory={estimatedBytes,budgetBytes,measurement:'engine-admission',limitingResource:'unknown'};
 const native=error.details?.resourceMemory;
 if(native?.measurement==='engine-admission'&&native.estimatedBytes===estimatedBytes&&native.budgetBytes===budgetBytes){
  for(const key of ['availablePhysicalBytes','commitHeadroomBytes','measuredFreeBytes','scratchAvailableBytes'])if(Number.isSafeInteger(native[key])&&native[key]>=0)resourceMemory[key]=native[key];
  if(['commit','physical','combined','unknown'].includes(native.limitingResource))resourceMemory.limitingResource=native.limitingResource;
 }
 const gib=n=>(n/2**30).toFixed(1)+' GiB';
 const measured=['availablePhysicalBytes','commitHeadroomBytes'].every(k=>Object.hasOwn(resourceMemory,k))?`引擎预检时剩余物理内存 ${gib(resourceMemory.availablePhysicalBytes)}、提交额度 ${gib(resourceMemory.commitHeadroomBytes)}。`:'引擎未返回两项独立读数，尚不能确定哪项不足。';
 return Object.assign(error,{
  code:'ARTCRAFT_MEMORY_BUDGET',
  resourceMemory,
  message:`PhotoCraft 暂未导入原稿：预计像素处理需要 ${gib(estimatedBytes)}，当时系统资源允许的安全预算为 ${gib(budgetBytes)}。此预算同时受剩余物理内存和系统提交额度（内存与分页文件的分配额度）约束，不是文件大小上限，也不能据此认为物理内存仅剩这些。${measured}原稿未因本次导入被修改；请先检查系统资源，再手动重试导入。不要反复自动重试、擅自关闭其他程序或要求拆稿。`,
  recovery:{kind:'check-resources',retryable:true}
 });
}
module.exports={memoryError};
