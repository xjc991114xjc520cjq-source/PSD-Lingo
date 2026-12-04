const crypto=require('node:crypto');
const names={import_product_mapping:'导入已确认的产品对应',inspect_product_template:'检查模板',configure_product_template:'配置模板制作',inspect_product_copy:'检查产品文案',configure_product_copy:'配置原位改字',preview:'生成当前预览',export_files:'保存并检查成品'};
function startRendererRpc({pending,latePending=new Map(),task,tool,args,send,onLate=()=>{},now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,inactivityMs=30*60*1000}){
 return new Promise((resolve,reject)=>{
  const id=crypto.randomUUID(),startedAt=now(),entry={resolve,reject,taskId:task.id,tool,startedAt,lastActivityAt:startedAt,onLate};
  const expire=()=>{
   if(pending.get(id)!==entry)return;
   const remaining=inactivityMs-(now()-entry.lastActivityAt);if(remaining>0){entry.timeout=setTimer(expire,remaining);return;}
   pending.delete(id);
   entry.expired=true;entry.timeout=null;latePending.set(id,entry);
   const progress=entry.lastProgress||(task.currentTool===tool?task.progress:null),stage=typeof progress?.label==='string'?progress.label:'尚未收到执行阶段回报';
   reject(Object.assign(Error(`${names[tool]||'软件操作'}长时间未返回，执行结果尚不确定。最后阶段：${stage}；已等待 ${Math.max(0,Math.round((now()-startedAt)/1000))} 秒。请核对当前制作引擎及已有输出，不要重复执行。操作编号：${id}`),{uncertain:true}));
  };
  // Only real stage/progress/protocol changes renew inactivity. A repeating
  // timer/identical heartbeat cannot hide a stalled operation indefinitely.
  entry.touch=value=>{if(pending.get(id)!==entry)return false;const signature=JSON.stringify(value);if(signature===entry.progressSignature)return false;entry.progressSignature=signature;entry.lastProgress=value;entry.lastActivityAt=now();clearTimer(entry.timeout);entry.timeout=setTimer(expire,inactivityMs);return true;};
  entry.timeout=setTimer(expire,inactivityMs);
  pending.set(id,entry);
  try{send({id,taskId:task.id,tool,args:tool==='export_files'?{...args,reviewProfile:task.reviewProfile||'delivery'}:args,model:task.model});}
  catch(error){clearTimer(entry.timeout);pending.delete(id);reject(error);}
 });
}
function settleRendererRpc({pending,latePending,id,result,currentTaskId,clearTimer=clearTimeout}){
 const p=pending.get(id)||latePending?.get(id);if(!p)return false;
 clearTimer(p.timeout);pending.delete(id);latePending?.delete(id);
 if(p.expired||p.taskId!==currentTaskId){if(!p.expired)p.reject(Object.assign(Error('原操作返回时任务已切换；回包已保留，未应用到新任务'),{uncertain:true}));p.onLate({...result,id,taskId:p.taskId,tool:p.tool,late:true});return false;}
 result.ok?p.resolve(result.value):p.reject(require('./operation-error.cjs').restoreError(result));return true;
}
module.exports={startRendererRpc,settleRendererRpc};
