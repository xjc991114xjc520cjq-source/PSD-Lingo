const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {reportingPolicy}=require('./diagnostic-policy.cjs');
const {diagnostic,scrub}=require('./diagnostic-schema.cjs');
function createDiagnosticCloud({directory,version,enabled=true,ready=()=>false,upload,clock=Date.now,environment=()=>({}),onChange=()=>{},io=fs}={}){
 const file=path.join(directory,'reports.json');let state,tail=Promise.resolve(),timer,soon,closed=false,lastError='';
 const serial=fn=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;};
 async function load(){if(state)return;try{state=JSON.parse(await io.readFile(file,'utf8'));if(state.version!==1||!Array.isArray(state.reports))throw Error('诊断队列格式无效');}catch(e){if(e.code!=='ENOENT')throw e;state={version:1,autoReport:true,reports:[],nextAttempt:0,failures:0,day:'',requests:0};}}
 async function save(){await io.mkdir(directory,{recursive:true});await io.writeFile(file+'.tmp',JSON.stringify(state),{mode:0o600});await io.rename(file+'.tmp',file);}
 function view(){const reports=state?.reports||[],last=reports.at(-1);return {enabled:enabled&&state?.autoReport!==false,tasks:[...new Set(reports.map(r=>r.value.taskId).filter(Boolean))].slice(-50).map(taskId=>{const rows=reports.filter(r=>r.value.taskId===taskId);return {taskId,latestAt:Math.max(...rows.map(r=>r.lastAt)),pending:rows.filter(r=>!r.synced).length,synced:rows.filter(r=>r.synced).length,lastId:rows.at(-1).value.id};}),pending:reports.filter(r=>!r.synced).length,lastId:last?.value.id||'',lastStatus:last?(last.synced?'已上传':'待上传'):'暂无错误记录',message:lastError||(!enabled||state?.autoReport===false?'自动上报已关闭':!ready()?'等待联网和有效授权':'错误摘要自动上传，原稿及提示词保留本机'),recent:reports.slice(-10).reverse().map(r=>({id:r.value.id,at:r.value.at,operation:r.value.operation,code:r.value.code,count:r.value.count,synced:r.synced}))};}
 function changed(){try{onChange(view());}catch{}}
 async function record(input){await load();if(!enabled||state.autoReport===false||!reportingPolicy(input).report)return '';const now=clock(),value=diagnostic({...input,id:crypto.randomUUID(),at:now,version,environment:{...environment(),...input.environment}}),key=crypto.createHash('sha256').update(JSON.stringify([value.version,value.kind,value.operation,value.message,value.code,value.taskId,value.source])).digest('hex');
  state.reports=state.reports.filter(r=>r.value.at>now-30*86400000);const prior=state.reports.findLast(r=>r.key===key&&now-r.lastAt<600000);let id;
  if(prior){prior.value.count++;prior.lastAt=now;prior.synced=false;id=prior.value.id;}else{state.reports.push({value,key,lastAt:now,synced:false});id=value.id;}
  if(state.reports.length>500)state.reports.splice(0,state.reports.length-500);await save();changed();scheduleSoon();return id;
 }
 function scheduleSoon(){if(!closed&&enabled&&!soon){soon=setTimeout(()=>{soon=null;void serial(flush).catch(()=>{});},10000);soon.unref?.();}}
 async function flush(){await load();if(!enabled||state.autoReport===false||closed||!ready())return view();const now=clock(),day=new Date(now).toISOString().slice(0,10);if(state.day!==day){state.day=day;state.requests=0;}const batch=state.reports.filter(r=>!r.synced).slice(0,8);if(!batch.length||state.nextAttempt>now)return view();if(state.requests>=100){state.nextAttempt=Date.parse(day)+86400000;await save();return view();}
  state.requests++;state.nextAttempt=now+60000;await save();try{const response=await upload(batch.map(r=>r.value));if(!Array.isArray(response.accepted)||batch.some(r=>!response.accepted.includes(r.value.id)))throw Error('云端未完整确认，已保留待传记录');for(const row of batch)row.synced=true;state.failures=0;lastError='';state.nextAttempt=clock()+60000;}catch(e){state.failures++;lastError='暂未上传：'+scrub(e.message,160);const reset=Date.parse(e.resetAtUtc);state.nextAttempt=Number.isFinite(reset)&&reset>now?reset:clock()+Math.min(3600000,60000*2**Math.min(state.failures,6));}await save();changed();return view();
 }
 return {setEnabled:value=>serial(async()=>{await load();if(typeof value!=='boolean')throw Error('自动上报设置无效');state.autoReport=value;await save();changed();if(value)scheduleSoon();return view();}),record:input=>serial(()=>record(input)),view,status:()=>serial(async()=>{await load();return view();}),flush:()=>serial(flush),start(){if(timer||!enabled)return;timer=setInterval(()=>void serial(flush).catch(()=>{}),60000);timer.unref?.();scheduleSoon();},close(){closed=true;clearInterval(timer);clearTimeout(soon);return tail;}};
}
function resultError(result){if(!result||typeof result!=='object'||result.selectionRequired||result.question||result.cancelled||result.interrupted)return '';if(result.error||result.ok===false||Number(result.failed)>0||result.qualityPassed===false)return String(result.error||result.message||'软件操作返回失败');if(result.operationResult)return resultError(result.operationResult);return '';}
function createAgentDiagnostics(record){
 const scopes=new Map();return state=>{
  if(!state?.id)return;const history=state.history||[],scope=state.executionScope||state.continuedFrom||state.id;
  let seen=scopes.get(scope);if(!seen){seen=new Set();scopes.set(scope,seen);if(state.continuedFrom){const restored=history.findLastIndex(h=>h.type==='continuation_restored');for(let i=0;i<=restored;i++){const e=history[i];const error=e.type==='tool_result'?resultError(e.result):e.error;seen.add(JSON.stringify([i,e.at,e.type==='tool_result'&&error?'tool_error':e.type,e.tool,error]));}}}if(scopes.size>64)scopes.delete(scopes.keys().next().value);
  const failures=history.map((event,index)=>({event,index})).filter(({event})=>['tool_error','assistant_error'].includes(event.type)||event.type==='tool_result'&&resultError(event.result)).map(({event,index})=>({event:event.type==='tool_result'?{...event,type:'tool_error',error:resultError(event.result)}:event,index}));
  // An explicit blocked terminal without an error event is still a real failure.
  // Question/wait states and user stop are deliberately not failures.
  const boundary=history.findLastIndex(h=>['user_followup','continuation_restored'].includes(h.type));if(state.status==='failed'&&state.error&&!state.question&&history.at(-1)?.type!=='continuation_restored'&&!failures.some(f=>f.index>boundary))failures.push({event:{type:'assistant_error',error:state.error},index:'terminal:'+state.history?.length});
  for(const {event,index}of failures){const key=JSON.stringify([index,event.at,event.type,event.tool,event.error]);if(seen.has(key))continue;seen.add(key);
   const input={kind:event.type==='assistant_error'?'assistant-runtime':'assistant-tool',operation:event.tool||'assistant',error:Error(String(event.error||'软件操作失败')),code:event.code,nativePhase:event.nativePhase,uncertain:event.uncertain===true,taskId:state.id,phase:event.phase||state.phase,steps:history.filter(h=>h.tool).slice(-8).map(h=>({tool:h.tool,status:h.type}))};
   if(reportingPolicy(input).report)void Promise.resolve().then(()=>record(input)).catch(()=>{});
  }
 };
}
module.exports={createDiagnosticCloud,createAgentDiagnostics};
