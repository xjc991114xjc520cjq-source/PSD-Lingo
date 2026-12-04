const fs=require('node:fs/promises'),path=require('node:path');
const {createNativeResultContext}=require('./agent-result-context.cjs');
const {writeVerifiedFile}=require('./durable-file.cjs');
function createLateResults({directory,saveTask=async()=>{}}){
 const writes=new Set();
 async function save(task,result,recordId){
  if(!/^[a-f0-9-]{36}$/i.test(result.id)||result.taskId!==task.id)throw Error('迟到结果原任务身份无效');
  const context=createNativeResultContext({directory:path.join(directory,'agent-context',task.id),task}),stored=await context.capture(result);
  const receipt={id:result.id,taskId:task.id,executionScope:task.executionScope||task.id,tool:result.tool,reference:stored.reference,late:true};
  const folder=path.join(directory,'agent-rpc-results');await fs.mkdir(folder,{recursive:true});const target=path.join(folder,result.id+'.json'),temporary=target+'.'+require('node:crypto').randomUUID()+'.tmp';
  try{await writeVerifiedFile(temporary,JSON.stringify(receipt));await fs.rename(temporary,target);}finally{await fs.rm(temporary,{force:true});}
  if(!task.history.some(h=>h.type==='native_result_saved'&&h.reference===receipt.reference))task.history.push({type:'native_result_saved',at:new Date().toISOString(),...receipt,message:'原操作迟到回包已完整保存，仅供只读核对；没有重跑或自动更改任务结论'});
  if(recordId)await saveTask(recordId,task);return receipt;
 }
 return {save(task,result,recordId){const job=save(task,result,recordId);writes.add(job);job.then(()=>writes.delete(job),()=>writes.delete(job));return job;},async load(task){
  const root=path.join(directory,'agent-rpc-results');let names;try{names=await fs.readdir(root);}catch(e){if(e.code==='ENOENT')return;throw e;}
  for(const name of names){if(!/^[a-f0-9-]{36}\.json$/i.test(name))continue;const r=JSON.parse(await fs.readFile(path.join(root,name),'utf8'));if(r.executionScope!==(task.executionScope||task.id)||typeof r.reference!=='string'||task.history.some(h=>h.reference===r.reference))continue;
   const context=createNativeResultContext({directory:path.join(directory,'agent-context',task.id),task});
   for(const key of ['id','taskId','tool']){const page=await context.read({reference:r.reference,jsonPointer:'/'+key});if(!page.complete||JSON.parse(page.text)!==r[key])throw Error('迟到结果回执身份与原始结果不一致，未恢复');}
   if(name!==r.id+'.json'||r.late!==true)throw Error('迟到结果回执无效，未恢复');
   task.history.push({type:'native_result_saved',...r,message:'原任务迟到回包已恢复，可只读核对；没有重新制作或采用完成结论'});}
 },async flush(){await Promise.all([...writes]);}};
}
module.exports={createLateResults};
