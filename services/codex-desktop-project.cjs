const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {setTimeout:delay}=require('node:timers/promises');
const samePath=(a,b)=>typeof a==='string'&&typeof b==='string'&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
// Observation only. All desktop mutations go through Codex's registered URL
// handler, so its own project manager owns cache, backend mapping and events.
async function readRegistration(home,directory,preferredId,{session,signal}={}){
 if(session){
  const matches=[],seen=new Set();let cursor=null;
  do{
   signal?.throwIfAborted();let page;
   try{page=await session.request('project/list',{cursor});}catch(e){if(/method not found|unknown (?:method|variant).*project\/list|unrecognized.*project\/list/i.test(e.message))break;throw Error('无法读取 Codex 项目目录：'+e.message);}
   if(!Array.isArray(page?.data)||page.nextCursor!==null&&page.nextCursor!==undefined&&typeof page.nextCursor!=='string')throw Error('Codex 项目目录返回格式无效');
   for(const project of page.data)if(typeof project?.id==='string'&&project.id&&Array.isArray(project.roots)&&project.roots.some(root=>samePath(root?.path,directory)))matches.push(project.id);
   cursor=page.nextCursor||null;if(cursor){if(seen.has(cursor))throw Error('Codex 项目目录分页重复');seen.add(cursor);}
   if(!cursor){const id=matches.find(id=>id===preferredId)||matches[0];return id?{projectId:id}:null;}
  }while(cursor);
 }

 let state;try{state=JSON.parse(await fs.readFile(path.join(home,'.codex-global-state.json'),'utf8'));}
 catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return null;throw Error('无法确认 Codex 桌面项目注册状态：'+e.message);}
 const projects=state['local-projects'];if(!projects||typeof projects!=='object')return null;
 const host=Object.entries(state['app-server-project-id-by-legacy-project-id-by-host']||{}).find(([key])=>key.startsWith('local:')&&samePath(key.slice(6),home));
 if(!host)return null;const mapping=host[1];
 const ids=[...(Array.isArray(state['project-order'])?state['project-order']:[]),...Object.keys(projects)];
 const matches=[...new Set(ids)].filter(id=>projects[id]?.rootPaths?.some(root=>samePath(root,directory))&&typeof mapping[id]==='string'&&mapping[id]);
 const id=matches.find(id=>mapping[id]===preferredId)||matches[0];
 return id?{projectId:mapping[id],desktopProjectId:id}:null;
}
class CodexDesktopProject{
 constructor({read=readRegistration,open=uri=>require('electron').shell.openExternal(uri),wait=delay,timeoutMs=90000,pollMs=300,now=Date.now}={}){Object.assign(this,{read,open,wait,timeoutMs,pollMs,now});}
 async openThread(threadId){
  if(typeof threadId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(threadId))throw Error('Codex 对话编号无效，未打开桌面链接');
  // Separate app-server processes do not notify the desktop catalog. Opening
  // the now-persisted thread makes the desktop read and index this exact chat.
  await this.open('codex://threads/'+threadId);
 }
 async ensure({directory,projectId,session,env=process.env,signal,onStatus=()=>{}}){
  signal?.throwIfAborted();const home=path.resolve(env.CODEX_HOME||path.join(os.homedir(),'.codex'));
  let registered=await this.read(home,directory,projectId,{session,signal});signal?.throwIfAborted();if(registered)return registered;
  onStatus('首次设置：正在将任务目录注册到 Codex 桌面项目；如出现文件夹授权，请在 Codex 中确认');
  const url=new URL('codex://threads/new');url.searchParams.set('path',directory);
  // No prompt and no submission: this opens only the desktop setup/composer.
  try{await this.open(url.href);}catch(e){throw Error('无法打开本机 Codex 完成项目注册，请安装桌面版并启用 codex:// 链接：'+e.message);}
  const deadline=this.now()+this.timeoutMs;
  while(this.now()<deadline){signal?.throwIfAborted();registered=await this.read(home,directory,projectId,{session,signal});if(registered){signal?.throwIfAborted();return registered;}await this.wait(Math.min(this.pollMs,Math.max(1,deadline-this.now())),undefined,{signal});}
  throw Error('Codex 桌面尚未确认项目注册，未创建对话或启动模型。请在 Codex 中完成目录授权；若已关闭提示，可重新开始任务');
 }
}
module.exports={CodexDesktopProject,readRegistration,samePath};
