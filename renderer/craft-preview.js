// Native creation proposals never mutate workspace layers or approved copy.
export function createCraftPreviews({state,call}){
 const cache=new Map(),pending=new Map();let tail=Promise.resolve();
 const signature=f=>JSON.stringify([f.path,f.fingerprint,f.width,f.height,f.layers,f.artboards,f.mixedTextEdits,f.artworkHides,f.containerEdits,f.extractedContainers,state.records],(key,value)=>key==='transformSelected'?undefined:value);
 function needs(f){return f?.backend==='artcraft'&&f.layers.some(l=>l.nativeCreation&&l.recordId&&!l.skipExport&&!l.issues?.length&&(f.engine==='photocraft'||f.engine==='vectorcraft'&&f.containerEdits?.some(e=>e.textLayerId===l.id)));}
 function get(f){return needs(f)?cache.get(signature(f)):undefined;}
 async function prepare(plan,{files=state.files}={}){
  const proposal=structuredClone(plan);
  for(let i=0;i<proposal.files.length;i++){
   const input=proposal.files[i],f=files.find(f=>f.path===input.path&&f.fingerprint===input.fingerprint),owner=state.files.find(f=>f.path===input.path&&f.fingerprint===input.fingerprint);
   if(!needs(f))continue;
   if(!owner)throw Error('原稿已移出工作区');
   const key=signature(f),ownerKey=signature(owner),isCurrent=()=>state.files.includes(owner)&&signature(owner)===ownerKey&&signature(f)===key;
   const requestKey=JSON.stringify([key,ownerKey,input,plan.records]);let result=cache.get(key);
   if(result?.requestKey!==requestKey)result=undefined;
   if(!result){
    if(pending.get(requestKey)?.owner!==owner){
     const entry={owner};
     const task=tail.then(async()=>{
      if(!isCurrent())throw Error('项目已变化，未开始原生文字预览');
      const result=await call('craftCreationPreview',{...plan,files:[input]});
      if(!isCurrent())throw Error('项目在原生文字预览期间已变化，请重新预览');
      const native=result?.plan?.files?.[0],preview=result?.previews?.[0];
      if(result?.plan?.files?.length!==1||!native||!preview?.image||preview.path!==input.path||preview.fingerprint!==input.fingerprint||native.jobs?.length!==input.jobs.length)throw Error('原生文字预览回包不完整');
      // Only the glyph boxes may differ from the browser estimate.
      const expected=structuredClone(input);expected.jobs.forEach((j,n)=>{j.previewLayout.box=native.jobs[n]?.previewLayout?.box;});
      if(JSON.stringify(expected)!==JSON.stringify(native))throw Error('原生文字预览改变了批准文案、字号或制作参数');
      const entry={file:native,image:preview.image,requestKey};cache.set(key,entry);if(cache.size>8)cache.delete(cache.keys().next().value);return entry;
     }).finally(()=>{if(pending.get(requestKey)===entry)pending.delete(requestKey);});entry.task=task;pending.set(requestKey,entry);tail=task.catch(()=>{});
    }
    result=await pending.get(requestKey).task;
   }
   if(!isCurrent())throw Error('项目已变化，原生文字预览已失效');
   proposal.files[i]=structuredClone(result.file);
  }
  return proposal;
 }
 return {needs,get,prepare};
}
