const crypto=require('node:crypto');
const names={import_product_mapping:'导入已确认的产品对应',inspect_product_template:'检查模板',configure_product_template:'配置模板制作',inspect_product_copy:'检查产品文案',configure_product_copy:'配置原位改字',preview:'生成当前预览',export_files:'保存并检查成品'};
function startRendererRpc({pending,task,tool,args,send,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
 return new Promise((resolve,reject)=>{
  const id=crypto.randomUUID(),startedAt=now(),entry={resolve,reject,taskId:task.id,tool,startedAt};
  entry.timeout=setTimer(()=>{
   if(pending.get(id)!==entry)return;
   pending.delete(id);
   const progress=entry.lastProgress||(task.currentTool===tool?task.progress:null),stage=typeof progress?.label==='string'?progress.label:'尚未收到执行阶段回报';
   reject(Object.assign(Error(`${names[tool]||'软件操作'}长时间未返回，执行结果尚不确定。最后阶段：${stage}；已等待 ${Math.max(0,Math.round((now()-startedAt)/1000))} 秒。请核对当前制作引擎及已有输出，不要重复执行。操作编号：${id}`),{uncertain:true}));
  },30*60*1000);
  pending.set(id,entry);
  try{send({id,taskId:task.id,tool,args:tool==='export_files'?{...args,reviewProfile:task.reviewProfile||'delivery'}:args,model:task.model});}
  catch(error){clearTimer(entry.timeout);pending.delete(id);reject(error);}
 });
}
module.exports={startRendererRpc};
