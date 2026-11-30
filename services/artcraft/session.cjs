'use strict';
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const readCommands=new Set(['layer.list','type.info','shape.info','text.getRange','document.node','text.thread.info']);
function readOnly(method,params){return ['doc.inspect','system.memory','doc.memoryEstimate'].includes(method)||method==='engine.execute'&&readCommands.has(params.command)||method==='tools/call'&&(params.name==='doc_inspect'||params.name==='command_run'&&readCommands.has(params.arguments?.id));}

class EngineSession {
 constructor({kind,executable,readRoots=[],writeRoot,timeoutMs=120000,spawnProcess=spawn,memoryLaunch}){
  if(!['photocraft','vectorcraft'].includes(kind))throw Error('未知 ArtCraft 引擎');
  if(!writeRoot)throw Error('必须指定独立引擎工作目录');
  this.kind=kind;this.timeoutMs=timeoutMs;this.pending=new Map();this.nextId=0;this.stderr='';this.closed=false;this.revision=0;
  const args=kind==='photocraft'?['serve','--no-gpu']:['--safe-mode','mcp','--headless'];
  this.memoryLaunch=memoryLaunch;
  if(kind==='photocraft'&&memoryLaunch?.enabled){
   if(memoryLaunch.capability?.version!==1||memoryLaunch.capability?.losslessTileScratch!==true||!require('node:path').isAbsolute(memoryLaunch.directory))throw Error('PhotoCraft 暂存启动合同无效');
   args.push('--scratch-dir',memoryLaunch.directory);
  }
  for(const root of readRoots)args.push('--automation-read-root',root);
  args.push('--automation-write-root',writeRoot);
  const env={...process.env,VECTORCRAFT_NO_PREFS:'1'};
  // A GUI control port inherited from the caller must not replace JSONL stdio.
  delete env.PHOTOCRAFT_CONTROL_PORT;delete env.VECTORCRAFT_CONTROL_PORT;
  this.child=spawnProcess(executable,args,{windowsHide:true,cwd:writeRoot,stdio:['pipe','pipe','pipe'],env});
  this.exited=new Promise(resolve=>this.child.once('close',async()=>{try{await memoryLaunch?.cleanup?.();}catch(e){this.scratchCleanupError=e.message;}resolve();}));
  const lines=readline.createInterface({input:this.child.stdout});
  lines.on('line',line=>{
   let message;try{message=JSON.parse(line);}catch{this.fail(Error('引擎返回无效 JSON'));this.child.kill();return;}
   const p=this.pending.get(message.id);if(!p)return;
   this.pending.delete(message.id);clearTimeout(p.timer);
   if(message.error||message.ok===false)p.reject(require('./memory-error.cjs').memoryError(Object.assign(Error(message.error?.message||String(message.error||'引擎执行失败')),{engine:kind,details:message}),{kind,method:p.method}));
   else p.resolve(message.result);
  });
  this.child.stderr.on('data',b=>{this.stderr=(this.stderr+b.toString()).slice(-16384);});
  this.child.stdin.on('error',e=>this.fail(e));
  this.child.on('error',e=>this.fail(e));
  this.child.on('close',(code,signal)=>this.fail(Object.assign(Error(`${kind} 会话结束 (${code??signal})`),{engine:kind,stderr:this.stderr})));
  this.ready=kind==='vectorcraft'?this.request('initialize',{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'sparkit',version:'1'}}).then(()=>this.notify('notifications/initialized')):Promise.resolve();
  this.ready.catch(()=>{});
 }
 request(method,params={}){
  if(this.closed)return Promise.reject(Error('引擎会话已关闭'));
  // Every unknown or mutating request invalidates private-document metadata,
  // including failed writes. Only these exact observational commands are reused.
  if(!readOnly(method,params))this.revision++;
  // The user permits native high-memory imports. This removes the automatic soft
  // admission prompt only; PhotoCraft still measures and enforces its hard budget.
  // Apply at the session boundary so native children and saved-copy reopens agree.
  if(this.kind==='photocraft'&&method==='doc.open')params={...params,approveHighMemory:true};
  const id=++this.nextId;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.fail(Object.assign(Error(`引擎请求超时：${method}`),{code:'ARTCRAFT_TIMEOUT'}));this.child.kill();},this.timeoutMs);
   this.pending.set(id,{resolve,reject,timer,method});
   this.child.stdin.write(JSON.stringify({...(this.kind==='vectorcraft'?{jsonrpc:'2.0'}:{}),id,method,params})+'\n',e=>{if(e)this.fail(e);});
  });
 }
 notify(method,params={}){this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params})+'\n');}
 async tool(name,args={}){
  await this.ready;
  const result=await this.request('tools/call',{name,arguments:args});
  if(result?.isError)throw Object.assign(Error(result.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n')||'引擎工具失败'),{engine:this.kind,details:result});
  if(result?.structuredContent)return result.structuredContent;
  const text=result?.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n');
  if(text){try{return JSON.parse(text);}catch{return {text};}}
  return result;
 }
 async execute(command,params={}){await this.ready;return this.kind==='photocraft'?this.request('engine.execute',{command,params}):this.tool('command_run',{id:command,params});}
 async inspect(){await this.ready;return this.kind==='photocraft'?this.request('doc.inspect'):this.tool('doc_inspect');}
 fail(error){this.closed=true;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error);}this.pending.clear();}
 close(){if(this.closeRequested)return;this.closeRequested=true;this.fail(Error('引擎会话已关闭'));this.child.stdin.end();this.child.kill();}
 async closeAndWait(){
  this.close();let timer;
  try{await Promise.race([this.exited,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('原引擎进程尚未退出，未同时打开另一份大文档')),5000);})]);}
  finally{clearTimeout(timer);}
 }
}
module.exports={EngineSession};
