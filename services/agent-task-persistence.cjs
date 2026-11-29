const fs=require('node:fs/promises'),path=require('node:path');
// Coalesce only live progress checkpoints. Every substantive event and every
// terminal state requests an immediate flush; the pending promise includes a
// scheduled checkpoint so callers can await the complete final record.
function createTaskPersistence({directory,interval=1000,now=Date.now,writeFile=fs.writeFile,rename=fs.rename}={}){
 const snapshots=new Map();let running=false,timer,lastWrite=-Infinity,urgent=false,resolvePending,pending=Promise.resolve();
 async function flush(){
  if(running)return;
  if(!snapshots.size){resolvePending?.();resolvePending=null;return;}
  const delay=interval-(now()-lastWrite);
  if(!urgent&&delay>0){timer||=setTimeout(()=>{timer=null;void flush();},delay);return;}
  if(timer){clearTimeout(timer);timer=null;}running=true;urgent=false;
  const batch=[...snapshots];snapshots.clear();
  try{
   await fs.mkdir(directory,{recursive:true});
   for(const [file,{task,value}]of batch)try{await writeFile(file+'.tmp',JSON.stringify(value),{mode:0o600});await rename(file+'.tmp',file);}catch(e){task.persistenceError=e.message;}
  }catch(e){for(const [,{task}]of batch)task.persistenceError=e.message;}
  finally{lastWrite=now();running=false;void flush();}
 }
 return {enqueue(task,value,{immediate=false}={}){
  snapshots.set(path.join(directory,task.id+'.json'),{task,value});urgent||=immediate;
  if(!resolvePending)pending=new Promise(resolve=>resolvePending=resolve);
  void flush();return pending;
 }};
}
module.exports={createTaskPersistence};
