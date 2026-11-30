const test=require('node:test'),assert=require('node:assert/strict');
const {memoryError}=require('../services/artcraft/memory-error.cjs');
const {errorDetails,restoreError}=require('../services/operation-error.cjs');
const raw='PSD import needs an estimated 12880127008 bytes of pixel memory; limit is 2935910400 bytes. About 3.2 GiB of memory is free. Close other apps and try again';
const scope={kind:'photocraft',method:'doc.open'};
test('legacy admission refusal does not mislabel the RAM/commit minimum as physical RAM or a file limit',()=>{
 const e=memoryError(Object.assign(Error(raw),{details:{available:3*2**30,availableRam:3*2**30}}),scope);
 assert.equal(e.code,'ARTCRAFT_MEMORY_BUDGET');assert.equal(e.resourceMemory.estimatedBytes,12880127008);
 assert.equal(e.resourceMemory.budgetBytes,2935910400);assert.equal(e.resourceMemory.availablePhysicalBytes,undefined);
 assert.equal(e.resourceMemory.limitingResource,'unknown');assert.match(e.message,/不是文件大小上限/);
 assert.match(e.message,/未返回两项独立读数/);assert.doesNotMatch(e.message,/物理内存 3.2/);
});
test('native admission-time metrics survive three safe IPC roundtrips; unrelated/raw engine data does not',()=>{
 const resourceMemory={estimatedBytes:12880127008,budgetBytes:2935910400,availablePhysicalBytes:34*2**30,commitHeadroomBytes:3*2**30,measurement:'engine-admission',limitingResource:'commit',secret:'private'};
 let e=memoryError(Object.assign(Error(raw),{details:{resourceMemory,rawTree:'do not send'}}),scope);
 for(let i=0;i<3;i++)e=restoreError(JSON.parse(JSON.stringify({error:e.message,...errorDetails(e)})));
 assert.equal(e.code,'ARTCRAFT_MEMORY_BUDGET');assert.equal(e.resourceMemory.availablePhysicalBytes,34*2**30);assert.equal(e.resourceMemory.commitHeadroomBytes,3*2**30);
 assert.match(e.message,/物理内存 34.0 GiB、提交额度 3.0 GiB/);assert.equal(e.resourceMemory.secret,undefined);assert.equal(e.details,undefined);assert.equal(e.recovery.kind,'check-resources');
});
test('invalid, stale, post-failure and unrelated metrics never become the import snapshot',()=>{
 for(const native of [{measurement:'probe-now',estimatedBytes:12880127008,budgetBytes:2935910400,availablePhysicalBytes:99},{measurement:'engine-admission',estimatedBytes:1,budgetBytes:2,availablePhysicalBytes:99}]){
  const e=memoryError(Object.assign(Error(raw),{details:{resourceMemory:native}}),scope);assert.equal(e.resourceMemory.availablePhysicalBytes,undefined);
 }
 const wire=errorDetails({resourceMemory:{estimatedBytes:NaN,budgetBytes:-1,availablePhysicalBytes:Infinity,commitHeadroomBytes:'10',measurement:'now',limitingResource:'guess',secret:'bad'}});
 assert.equal(wire.resourceMemory,undefined);
 for(const s of [{kind:'vectorcraft',method:'doc.open'},{kind:'photocraft',method:'engine.execute'}]){const e=Error(raw);assert.equal(memoryError(e,s),e);assert.equal(e.code,undefined);}
 for(const m of ['out of memory','PSD import needs an estimated 9999999999999999999 bytes of pixel memory; limit is 10 bytes.','PSD import needs an estimated 0 bytes of pixel memory; limit is 0 bytes.','PSD import needs an estimated 1024 bytes of pixel memory; limit is -1 bytes.']){const e=Error(m);assert.equal(memoryError(e,scope).message,m);}
});
test('zero hard budget and measured minimum survive the bounded IPC contract exactly',()=>{
 let e=memoryError(Object.assign(Error('PSD import needs an estimated 1024 bytes of pixel memory; limit is 0 bytes.'),{details:{resourceMemory:{estimatedBytes:1024,budgetBytes:0,measurement:'engine-admission',limitingResource:'unknown',measuredFreeBytes:0}}}),scope);
 for(let i=0;i<3;i++)e=restoreError(JSON.parse(JSON.stringify({error:e.message,...errorDetails(e)})));
 assert.equal(e.code,'ARTCRAFT_MEMORY_BUDGET');assert.equal(e.resourceMemory.budgetBytes,0);assert.equal(e.resourceMemory.measuredFreeBytes,0);assert.equal(e.resourceMemory.estimatedBytes,1024);
});
