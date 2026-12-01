const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const execDefault=require('node:util').promisify(require('node:child_process').execFile);
const ids={photoshop:'com.adobe.Photoshop',illustrator:'com.adobe.illustrator'};
const label=host=>host==='photoshop'?'Adobe Photoshop':'Adobe Illustrator';
const isHost=(id,host)=>typeof id==='string'&&id.toLowerCase()===ids[host]?.toLowerCase();
async function bounded(promise,ms){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('应用查找超时'),{code:'ETIMEDOUT'})),Math.max(1,ms));})]);}finally{clearTimeout(timer);}}
let directory='',saveTail=Promise.resolve();
function configureMacAdobe(value){directory=value||'';}
async function preferences(io=fs,dataDirectory=directory){if(!dataDirectory)return {};try{const v=JSON.parse(await io.readFile(path.join(dataDirectory,'adobe-engines.json'),'utf8'));return v&&typeof v==='object'?v:{};}catch{return {};}}
async function inspectMacAdobe(application,host,{io=fs,exec=execDefault,timeoutMs=3000}={}){
 if(!ids[host])throw Error('不支持的 Adobe 程序');
 if(typeof application!=='string'||!path.posix.isAbsolute(application)||/[\0\r\n]/.test(application)||!application.replace(/\/+$/,'').endsWith('.app'))throw Error('请选择 '+label(host)+' 的 .app 应用');
 const deadline=Date.now()+timeoutMs,remaining=()=>Math.max(1,deadline-Date.now());
 const app=await bounded(io.realpath(application),remaining()),info=path.posix.join(app,'Contents/Info.plist');
 const {stdout}=await exec('/usr/bin/plutil',['-convert','json','-o','-',info],{encoding:'utf8',timeout:remaining(),maxBuffer:1024*1024});
 const v=JSON.parse(stdout),executable=v.CFBundleExecutable;
 if(!isHost(v.CFBundleIdentifier,host)||typeof executable!=='string'||!executable||/[\\/\0\r\n]/.test(executable)||executable==='..')throw Error('所选应用不是 '+label(host)+'，请重新选择');
 const binary=path.posix.join(app,'Contents/MacOS',executable);if(!(await bounded(io.stat(binary),remaining())).isFile())throw Error('应用缺少可执行文件，请重新安装 '+label(host));await bounded(io.access(binary,1),remaining());
 return {host,id:v.CFBundleIdentifier,path:app,name:String(v.CFBundleDisplayName||v.CFBundleName||label(host)).slice(0,160),version:String(v.CFBundleShortVersionString||v.CFBundleVersion||'未知').slice(0,60)};
}
function inventoryScript(){return `ObjC.import('AppKit');const w=$.NSWorkspace.sharedWorkspace,a=w.runningApplications,running=[],registered=[];for(let i=0;i<a.count;i++){const v=a.objectAtIndex(i),id=ObjC.unwrap(v.bundleIdentifier);if(id&&/^com\\.adobe\\.(photoshop|illustrator)$/i.test(id)&&v.bundleURL)running.push({id,path:ObjC.unwrap(v.bundleURL.path)});}for(const id of ${JSON.stringify(Object.values(ids))}){const u=w.URLForApplicationWithBundleIdentifier(id);if(u)registered.push({id,path:ObjC.unwrap(u.path)});}JSON.stringify({running,registered});`;}
async function discoverMacAdobe({io=fs,exec=execDefault,home=os.homedir(),dataDirectory=directory,timeoutMs=12000,now=Date.now,roots,inventory}={}){
 const deadline=now()+timeoutMs,remaining=()=>Math.max(1,deadline-now()),saved=await bounded(preferences(io,dataDirectory),remaining()).catch(()=>({})),candidates=new Map(),issues=[];
 const add=(p,source,host)=>{if(typeof p!=='string'||!path.posix.isAbsolute(p)||/[\0\r\n]/.test(p))return;const old=candidates.get(p);if(!old)candidates.set(p,{path:p,source,host});else{if(source==='running')old.source=source;if(old.host!==host)old.host=undefined;}};
 for(const host of Object.keys(ids))add(saved[host],'saved',host);
 let inv=inventory;
 if(!inv&&now()<deadline)try{const r=await exec('/usr/bin/osascript',['-l','JavaScript','-e',inventoryScript()],{encoding:'utf8',timeout:Math.min(4000,remaining()),maxBuffer:1024*1024});inv=JSON.parse(r.stdout);}catch{issues.push('系统应用清单暂不可用，已继续检查安装目录');}
 for(const source of ['running','registered'])for(const row of inv?.[source]||[])add(row.path,source,Object.keys(ids).find(host=>isHost(row.id,host)));
 if(now()<deadline)try{const r=await exec('/usr/bin/mdfind',['-0',"kMDItemCFBundleIdentifier == 'com.adobe.Photoshop'cd || kMDItemCFBundleIdentifier == 'com.adobe.illustrator'cd"],{encoding:'utf8',timeout:Math.min(3000,remaining()),maxBuffer:1024*1024});for(const p of r.stdout.split('\0'))add(p,'spotlight');}catch{}
 let folders=roots||['/Applications',path.posix.join(home,'Applications')];
 if(!roots)try{for(const volume of (await bounded(io.readdir('/Volumes',{withFileTypes:true}),remaining())).slice(0,40))if(volume.isDirectory())folders.push(path.posix.join('/Volumes',volume.name,'Applications'));}catch{}
 const queue=folders.map(p=>[p,0]);let entries=0;
 while(queue.length&&now()<deadline&&entries<1600){const [folder,depth]=queue.shift();let rows;try{rows=await bounded(io.readdir(folder,{withFileTypes:true}),remaining());}catch{continue;}
  for(const row of rows){if(++entries>1600)break;if(!row.isDirectory()||row.name.startsWith('.'))continue;const p=path.posix.join(folder,row.name);if(/\.app$/i.test(row.name)){if(/photoshop|illustrator/i.test(row.name))add(p,'applications');}else if(depth<3)queue.push([p,depth+1]);}
 }
 const found=[],seen=new Set();for(const candidate of [...candidates.values()].slice(0,80)){
  if(now()>=deadline)break;
  for(const host of candidate.host?[candidate.host]:Object.keys(ids))try{const app=await inspectMacAdobe(candidate.path,host,{io,exec,timeoutMs:Math.min(2000,remaining())});if(!seen.has(app.path)){seen.add(app.path);found.push({...app,running:(inv?.running||[]).some(r=>r.path===candidate.path||r.path===app.path),preferred:saved[host]===candidate.path||saved[host]===app.path,source:candidate.source});}break;}catch{}
 }
 const numeric=v=>String(v).split(/[^0-9]+/).slice(0,4).map(n=>Number(n)||0);
 found.sort((a,b)=>Number(b.running)-Number(a.running)||Number(b.preferred)-Number(a.preferred)||(/beta/i.test(a.name+a.path)?1:0)-(/beta/i.test(b.name+b.path)?1:0)||numeric(b.version).reduce((d,n,i)=>d||n-(numeric(a.version)[i]||0),0)||a.path.localeCompare(b.path));
 return {platform:'darwin',scannedAt:new Date().toISOString(),partial:now()>=deadline||entries>=1600||candidates.size>80,issues,engines:Object.keys(ids).map(host=>({host,label:label(host),selected:found.find(v=>v.host===host)||null,candidates:found.filter(v=>v.host===host)}))};
}
async function chooseMacAdobe(host,application,options={}){const app=await inspectMacAdobe(application,host,options),dataDirectory=options.dataDirectory||directory;if(!dataDirectory)throw Error('引擎设置尚未就绪');const io=options.io||fs;
 const save=saveTail.then(async()=>{const saved=await preferences(io,dataDirectory);await io.mkdir(dataDirectory,{recursive:true});const file=path.join(dataDirectory,'adobe-engines.json'),temporary=file+'.'+require('node:crypto').randomUUID()+'.tmp';try{await require('./durable-file.cjs').writeVerifiedFile(temporary,JSON.stringify({...saved,[host]:app.path}),io);await io.rename(temporary,file);}finally{await io.unlink(temporary).catch(()=>{});}});saveTail=save.catch(()=>{});await save;return app;}
module.exports={configureMacAdobe,discoverMacAdobe,inspectMacAdobe,chooseMacAdobe,inventoryScript,ids};
