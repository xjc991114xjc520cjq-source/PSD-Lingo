// Share one owning Codex exchange across a small set of complete page reviews.
// Individual suggestLayout parsers still validate every page and every skill.
async function auditBatch(pages,credentials,deps,{suggestLayout}){
 if(!Array.isArray(pages)||!pages.length||pages.length>require('./design-audit-policy.cjs').MAX_PAGES||pages.some(p=>p?.phase!=='audit'))throw Error('整页合并审验需要1至6个完整画板请求');
 if(!deps.localAnalysis){const results=[];for(const p of pages)results.push(await suggestLayout(p,credentials,deps));return {pages:results};}
 const held=[],ready=[];let prepareError,cancelled;
 const work=pages.map((page,index)=>{
  let prepared;ready.push(new Promise(r=>prepared=r));
  return Promise.resolve().then(()=>suggestLayout(page,credentials,{...deps,assistantReferences:deps.assistantReferencesByPage?.[index]||deps.assistantReferences,localAnalysis:request=>new Promise((resolve,reject)=>{if(cancelled)return reject(cancelled);held[index]={request,resolve,reject};prepared();})})).catch(error=>{prepareError||=error;throw error;}).finally(prepared);
 });
 // Attach rejection handlers immediately while the other pages prepare images.
 const settled=Promise.allSettled(work);
 await Promise.all(ready);
 try{
  if(prepareError)throw prepareError;
  deps.signal?.throwIfAborted();
  const pending=held.map((h,index)=>h&&({...h,index})).filter(Boolean);
  if(!pending.length){const results=await settled;const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;return {pages:results.map(r=>r.value)};}
  const properties={},images=[],imageIndices=new Map(),pageData=[],instructions=[...new Set(pending.map(h=>h.request.sharedInstructions).filter(Boolean))];
  const sections=pending.map(({request,index})=>{
   const key='page'+index,indices=request.images.map(image=>{if(!imageIndices.has(image)){imageIndices.set(image,images.length);images.push(image);}return imageIndices.get(image);});properties[key]=request.outputSchema;
   const split=request.prompt.lastIndexOf('\n数据：');let prompt=request.prompt;
   if(split>=0){const common=prompt.slice(0,split);if(!instructions.includes(common))instructions.push(common);prompt=prompt.slice(split);try{const data=JSON.parse(prompt.slice('\n数据：'.length));if(data&&typeof data==='object'&&!Array.isArray(data))pageData.push({key,name:pages[index].activeBoard?.name||index,imageIndices:indices,data});}catch{}} 
   return `${key} / ${pages[index].activeBoard?.name||index} / 图像索引 ${JSON.stringify(indices)}（按本页顺序，允许同一参考图复用）\n${prompt}`;
  });
  const dataPayload=pageData.length===pending.length?'共享页数据采用精确继承：每页完整数据={...sharedPageData,...pages[页键].data}；仅本批完全相同的字段共享一次，页键/批准文案/检查范围不混用。每页imageIndices按本页visualEvidence、人工参考、giftVisualEvidence顺序指向本次附件0起始索引；同图共用索引不代表同页通过。\n'+JSON.stringify(require('./design-audit-batch-context.cjs').packPageData(pageData)):sections.join('\n\n');
  const outputSchema={type:'object',additionalProperties:false,properties,required:Object.keys(properties)};
  const parse=answer=>{const result=JSON.parse(answer);require('./analysis-contract.cjs').validateAnswer(answer,outputSchema);pending.forEach(({request,index})=>request.validateAnswer?.(JSON.stringify(result['page'+index])));return result;};
  const answer=await deps.localAnalysis({taskName:'design_page_audit_batch',outputSchema,images,sharedInstructions:instructions.join('\n'),prompt:'以下是独立画板的完整导出图。遵循每页reviewProfile：delivery只纠错与明显视觉问题，advanced主动提出设计提升。一次检查所有页面；每页分别执行全部适用设计技能及文案检查，返回page0等对应结果。不得以代表页通过替代其他页审验，不跨页混用文案、图像或layerKey。一次列全有依据的问题和联合修改指导。若本次只是原位改日期或替换文字且原生保存重开已核对样式与位置，按实际改动核对文案、同组行数、字形与留白，并从整页图确认其他区域未受影响；不为未变化区域反复展开排版推导，不重做用户没要求的设计。所有文案和设计检查仍逐页保留。通过页仅summary用一句简短具体证据，状态映射保留覆盖，不逐项复述；不复述规则、完整文案或多页相同说明；仅问题项展开结构根因及联合修正。\n'+dataPayload,validateAnswer:parse});
  deps.signal?.throwIfAborted();const result=parse(answer);
  pending.forEach(h=>h.resolve(JSON.stringify(result['page'+h.index])));
 }catch(error){cancelled=error;held.forEach(h=>h.reject(error));await settled;throw error;}
 const results=await settled;const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;
 return {pages:results.map(r=>r.value)};
}
module.exports={auditBatch};
