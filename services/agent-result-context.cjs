const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const bytes=v=>Buffer.byteLength(JSON.stringify(v)??'null');
const protectedKey=k=>/approval|approved|decision|error|issue|prompt|schema|instruction|analysisRequired|analysisCorrection|sharedInstructions|images|records|recordSources/i.test(k);
const populated=v=>v!==null&&v!==undefined&&v!==false&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!(v&&typeof v==='object')||Object.keys(v).length>0);
const escapePointer=k=>k.replace(/~/g,'~0').replace(/\//g,'~1');
// Content-addressed private storage. No caller-supplied filesystem path, no
// production tool invocation, and no authority acquired from stored content.
function createResultContext({directory,task,threshold=12000,legacyDirectories=[]}){
 const owner=task.executionScope||task.id;if(typeof owner!=='string'||!owner)throw Error('缺少原任务身份，未创建结果引用');const scope=hash(owner),root=path.join(directory,'result-context',scope);
 async function capture(value){const json=JSON.stringify(value)??'null',digest=hash(json);await fs.mkdir(root,{recursive:true});const file=path.join(root,digest+'.json');
  const verify=async()=>{const old=await fs.readFile(file,'utf8');if(hash(old)!==digest)throw Error('保存的工具结果校验失败，未替换完整资料');};
  try{await verify();}catch(e){if(e.code!=='ENOENT')throw e;const temp=file+'.'+crypto.randomUUID()+'.tmp';try{await fs.writeFile(temp,json,{flag:'wx',mode:0o600});try{await fs.link(temp,file);}catch(error){if(error.code!=='EEXIST')throw error;await verify();}}finally{await fs.rm(temp,{force:true});}}
  return {reference:scope+':'+digest,json};}
 function metric(tool,channel,field,raw,delivered){const p=task.performance||={},m=p.contextDelivery||={schema:1,unit:'utf8-bytes',rawBytes:0,deliveredBytes:0,byTool:{}};m.rawBytes+=raw;m.deliveredBytes+=delivered;const t=m.byTool[tool]||={rawBytes:0,deliveredBytes:0,fields:{}};t.rawBytes+=raw;t.deliveredBytes+=delivered;const f=t.fields[channel+':'+field]||={count:0,rawBytes:0,deliveredBytes:0};f.count++;f.rawBytes+=raw;f.deliveredBytes+=delivered;}
 async function project(value,{tool='context',channel='tool'}={}){
  const saved=await capture(value),fields=[];
  // A projection is immutable while it is built. Size each object once in
  // this call; keep no cross-call cache that could hide a later edit.
  const sizes=new WeakMap(),protectedNodes=new WeakMap();
  if(value&&typeof value==='object')sizes.set(value,Buffer.byteLength(saved.json));
  const size=v=>{if(!v||typeof v!=='object')return bytes(v);if(!sizes.has(v))sizes.set(v,bytes(v));return sizes.get(v);};
  const hasProtected=v=>{if(!v||typeof v!=='object')return false;if(!protectedNodes.has(v))protectedNodes.set(v,Object.entries(v).some(([k,x])=>protectedKey(k)&&populated(x)||hasProtected(x)));return protectedNodes.get(v);};
  function visit(v,pointer='',key=''){
   if(protectedKey(key))return v;
   if(pointer&& !['items','result','operationResult'].includes(key)&&size(v)>threshold&&!hasProtected(v)){
    const ref={resultReference:saved.reference,jsonPointer:pointer,type:Array.isArray(v)?'array':typeof v,rawBytes:size(v),...(Array.isArray(v)?{itemCount:v.length,...(v[0]&&typeof v[0]==='object'&&!Array.isArray(v[0])?{firstItemFields:Object.keys(v[0])}:{})}:{}),readWith:'read_result',notice:'完整原始值已保存；需要此字段时用read_result只读取所需路径或分页，不要重新执行制作'};
    fields.push([pointer,size(v),size(ref)]);return ref;
   }
   if(Array.isArray(v))return v.map((x,i)=>visit(x,pointer+'/'+i,String(i)));
   if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,visit(x,pointer+'/'+escapePointer(k),k)]));
   return v;
  }
  const result=visit(value);metric(tool,channel,'$',size(value),size(result));
  // Field counters are separate from total counters, so nesting is not added
  // twice to aggregate delivery totals.
  const entry=task.performance.contextDelivery.byTool[tool];const measured=new Map(fields.map(f=>[f[0],f]));if(value&&typeof value==='object'&&!Array.isArray(value))for(const [key,v]of Object.entries(value)){const field='/'+escapePointer(key);measured.set(field,[field,size(v),size(result[key])]);}for(const [field,rawBytes,deliveredBytes]of measured.values()){const k=channel+':'+field,f=entry.fields[k]||={count:0,rawBytes:0,deliveredBytes:0};f.count++;f.rawBytes+=rawBytes;f.deliveredBytes+=deliveredBytes;}
  return result;
 }
 async function read({reference,jsonPointer='',offset=0,limit=12000,start,count,fields,includeImages=false}={}){
  if(typeof reference!=='string'||!new RegExp('^'+scope+':[a-f0-9]{64}$').test(reference))throw Error('结果引用不属于当前任务，不能读取');
  if(typeof includeImages!=='boolean')throw Error('图像读取参数无效');
  if(typeof jsonPointer!=='string'||jsonPointer.length>4000||jsonPointer!==''&&!jsonPointer.startsWith('/')||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>12000)throw Error('结果读取路径或分页参数无效');
  const digest=reference.split(':')[1];let json;try{json=await fs.readFile(path.join(root,digest+'.json'),'utf8');}catch(e){if(e.code!=='ENOENT')throw e;for(const legacy of legacyDirectories){try{const prior=await fs.readFile(path.join(legacy,'result-context',scope,digest+'.json'),'utf8');if(hash(prior)!==digest)throw Error('旧任务完整结果摘要不符，未迁移');await capture(JSON.parse(prior));json=prior;break;}catch(error){if(error.code!=='ENOENT')throw error;}}if(json===undefined)throw Error('完整结果引用不存在；请恢复原任务资料，不要重跑制作');}
  if(hash(json)!==digest)throw Error('完整结果摘要不符，未交付被修改的资料');
  let v=JSON.parse(json);if(jsonPointer)for(const raw of jsonPointer.slice(1).split('/')){if(/~(?![01])/u.test(raw))throw Error('结果路径无效');const k=raw.replace(/~1/g,'/').replace(/~0/g,'~');if(!v||typeof v!=='object'||!Object.hasOwn(v,k))throw Error('结果路径不存在');v=v[k];}
  if(includeImages){if(!Array.isArray(v)||!v.length||v.some(x=>typeof x!=='string'||!/^data:image\/[a-zA-Z0-9.+-]+;base64,[a-zA-Z0-9+/=]+$/.test(x)))throw Error('所选结果路径不是完整图像列表');return {reference,jsonPointer,complete:true,images:v};}
  let arrayPage={};
  if(start!==undefined||count!==undefined){start??=0;count??=40;if(!Array.isArray(v)||!Number.isSafeInteger(start)||start<0||start>v.length||!Number.isSafeInteger(count)||count<1||count>200)throw Error('结果条目分页无效');const totalItems=v.length;v=v.slice(start,start+count);arrayPage={arrayOffset:start,totalItems,nextArrayOffset:start+v.length<totalItems?start+v.length:null};}
  if(fields!==undefined){if(!Array.isArray(fields)||!fields.length||fields.length>40||fields.some(k=>typeof k!=='string'||!k||k.length>200)||new Set(fields).size!==fields.length)throw Error('结果字段选择无效');const select=row=>{if(!row||typeof row!=='object'||Array.isArray(row))throw Error('字段选择仅用于对象或对象列表');return Object.fromEntries(fields.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));};v=Array.isArray(v)?v.map(select):select(v);}
  const text=JSON.stringify(v);if(offset>text.length||offset>0&&/[\uDC00-\uDFFF]/.test(text[offset]||'')&&/[\uD800-\uDBFF]/.test(text[offset-1]))throw Error('分页起点无效');
  let end=Math.min(text.length,offset+limit);if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]||'')&&/[\uDC00-\uDFFF]/.test(text[end]))end++;const page={reference,jsonPointer,...arrayPage,...(fields?{fields}:{}),encoding:'json-text/utf16-offset',offset,nextOffset:end<text.length?end:null,totalCharacters:text.length,complete:end===text.length,text:text.slice(offset,end),valueSha256:hash(text)};
  metric('read_result','page','$',Buffer.byteLength(page.text),bytes(page));return page;
 }
 async function taskData(data){return {...data,history:await Promise.all(data.history.map(async h=>h.type==='tool_result'&&h.result?{...h,result:await project(h.result,{tool:h.tool,channel:'history'})}:h))};}
 return {capture,project,read,taskData};
}
function createNativeResultContext({directory,task}){const parent=path.dirname(directory),ids=[task.executionScope||task.id,task.continuedFrom].filter(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]+$/.test(id));return createResultContext({directory:parent,task,legacyDirectories:[directory,...ids.map(id=>path.join(parent,id))]});}
module.exports={createResultContext,createNativeResultContext};
