const {CodexAppSession}=require('./codex-app-session.cjs');
const {validateLocalExecutable,safeLocalReason}=require('./ai-match.cjs');
const {discoverCodex}=require('./codex-discovery.cjs');
const recoverable=e=>['ENOENT','EACCES','EPERM','EPIPE','ECONNRESET','CODEX_PROCESS_EXIT',-32601].includes(e?.code)||/程序已不存在|无法访问 Codex 程序/.test(e?.message||'');
// Retry only the initialize handshake. No thread, inference or software write
// has been submitted here; failures after this boundary belong to the caller.
async function startCodexSession(options,{createSession=o=>new CodexAppSession(o),validate=validateLocalExecutable,discover=discoverCodex,signal}={}){
 const env=options.env||process.env,seen=new Set(),failures=[];let candidates=[options.executable],scanned=false;
 while(candidates.length){
  signal?.throwIfAborted();const executable=candidates.shift(),id=process.platform==='win32'?executable?.toLowerCase():executable;
  if(seen.has(id))continue;seen.add(id);let app;
  try{
   await validate(executable);signal?.throwIfAborted();app=createSession({...options,executable,env});
   const abort=()=>app.close(signal.reason||Error('Codex连接初始化已取消'));
   signal?.addEventListener('abort',abort,{once:true});
   try{signal?.throwIfAborted();await app.initialize();signal?.throwIfAborted();if(app.closed)throw app.closeError||Object.assign(Error('Codex初始化后进程已退出'),{code:'CODEX_PROCESS_EXIT'});}
   finally{signal?.removeEventListener('abort',abort);}
   return {app,executable,recovered:failures.length>0};
  }catch(error){
   app?.close();signal?.throwIfAborted();
   failures.push(safeLocalReason(error,{},env));
   if(!recoverable(error)||seen.size>=3)break;
   if(!scanned){scanned=true;try{const found=await discover({env});candidates=[...new Set([found.path,...(found.candidates||[])])].filter(Boolean);}catch{break;}}
  }
 }
 throw Object.assign(Error('本机 Codex 连接初始化失败；'+failures.join('；备用CLI：')+'。请检查所选 codex.exe、CLI 配置或点击自动查找；已有任务结果保留。'),{code:'CODEX_INITIALIZE_FAILED'});
}
module.exports={startCodexSession};
