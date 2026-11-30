// Read-only incident probe. No thread/start, inference, engine launch or retry.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {createReadStream}=require('node:fs');
const {CodexSettings}=require('../services/codex-settings.cjs');
const {CodexAppSession}=require('../services/codex-app-session.cjs');
const {discoverCodex}=require('../services/codex-discovery.cjs');
const {scrub}=require('../services/diagnostic-schema.cjs');
const sha=file=>new Promise((resolve,reject)=>{const hash=crypto.createHash('sha256'),stream=createReadStream(file);stream.on('data',b=>hash.update(b));stream.on('error',reject);stream.on('end',()=>resolve(hash.digest('hex')));});
async function collect(packageRoot,output){
 const root=path.resolve(packageRoot),profile=path.join(root,'portable-data');
 const result={schema:1,at:new Date().toISOString(),inferenceTurns:0,softwareOperations:0,files:[],tasks:[],skipped:[]};
 for(const file of ['app/resources/app/main.cjs','app/resources/app/renderer/bundle.js','engines/photocraft/photocraft-cli.exe','engines/vectorcraft/vectorcraft-cli.exe']){
  try{const absolute=path.join(root,file),stat=await fs.stat(absolute);result.files.push({file,bytes:stat.size,sha256:await sha(absolute)});}catch(e){result.files.push({file,error:e.code});}
 }
 const taskDir=path.join(profile,'agent-tasks');
 const files=await fs.readdir(taskDir).catch(()=>[]),recent=[];
 for(const file of files.filter(f=>f.endsWith('.json'))){const stat=await fs.stat(path.join(taskDir,file));recent.push({file,bytes:stat.size,at:stat.mtimeMs});}
 for(const file of recent.sort((a,b)=>b.at-a.at).slice(0,12)){
  if(file.bytes>64*1024*1024){result.skipped.push({taskFile:file.file,reason:'over-64MiB',bytes:file.bytes});continue;}
  try{const t=JSON.parse(await fs.readFile(path.join(taskDir,file.file),'utf8'));
   result.tasks.push({id:t.id,status:t.status,step:t.step,updatedAt:t.updatedAt,error:scrub(t.error,2000),model:t.model,
    steps:(t.history||[]).filter(h=>h.tool||/native_session|native_connection/.test(h.type)).slice(-12).map(h=>({type:h.type,tool:h.tool,at:h.at,...(/native_session|native_connection/.test(h.type)?{message:scrub(h.message,1000)}:{})})),
    usage:Object.fromEntries(['nativeTurns','nativeToolCalls','inputTokens','cachedInputTokens','outputTokens'].map(k=>[k,t.performance?.[k]]))});
  }catch(e){result.skipped.push({taskFile:file.file,reason:e.code||'invalid-json'});}
 }
 let settings;try{settings=await new CodexSettings({dataDir:profile,helperPath:path.join(root,'app/resources/psd-lingo-service.exe')}).get();}catch(e){result.settingsError=scrub(e.message);}
 const candidates=await discoverCodex().catch(e=>({error:scrub(e.message),candidates:[]}));
 result.discovered=candidates.candidates?.map(file=>({name:path.basename(file),location:scrub(file),savedMatch:file.toLowerCase()===settings?.executable?.toLowerCase()}));
 const executable=settings?.executable||candidates.path;result.connection={savedPathConfigured:!!settings?.executable,model:settings?.localModel||'',fallbackUsed:false};
 if(executable){
  try{result.connection.cliHash=await sha(executable);}catch(e){result.connection.fileError=e.code;}
  // Match the portable launcher's cwd and engine environment. Do not launch engines.
  const env={...process.env,SPARKIT_PHOTOCRAFT_EXE:path.join(root,'engines/photocraft/photocraft-cli.exe'),SPARKIT_VECTORCRAFT_EXE:path.join(root,'engines/vectorcraft/vectorcraft-cli.exe')};delete env.ELECTRON_RUN_AS_NODE;
  process.chdir(path.join(root,'app'));let app;
  try{app=new CodexAppSession({executable,env});await app.initialize();result.connection.initializePassed=true;const config=await app.request('config/read',{includeLayers:false});result.connection.configReadPassed=!!config.config;}
  catch(e){result.connection.error=scrub(e.message,2000);result.connection.code=e.code;result.connection.exitCode=e.exitCode;result.connection.signal=e.signal;}
  finally{app?.close();}
 }else result.connection.error='No CLI found';
 await fs.writeFile(output,JSON.stringify(result,null,2));return result;
}
if(require.main===module)collect(process.argv[2],process.argv[3]).catch(async e=>{await fs.writeFile(process.argv[3],JSON.stringify({probeFailed:true,error:scrub(e.message)}));process.exitCode=1;});
module.exports={collect};
