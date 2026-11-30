'use strict';
const {mixedIssue,validateMixedEdits}=require('../../mixed-text.cjs');
const {hash}=require('../../core.cjs');
function describe(runs){
 if(new Set(runs.map(r=>JSON.stringify(r.style))).size<2)return {};
 let at=0;const mixedStyleRuns=runs.map(r=>{const from=at;at+=r.text.length;return {from,to:at,text:r.text,font:r.style.font_family,family:r.style.font_family,size:r.style.size,tracking:r.style.tracking||0,signature:hash(JSON.stringify(r.style))};});
 return {mixedStyleRuns,issues:[mixedIssue]};
}
function validate(edits,metadata,{jobs=[],textActions=[]}={}){
 validateMixedEdits(edits,{format:metadata.format,layers:metadata.layers});
 for(const e of edits||[]){
  const l=metadata.layers.find(l=>l.id===e.layerId),node=l.engineNode?.kind,xf=node?.xf;
  if(metadata.engine!=='vectorcraft'||!node||!['point','area'].includes(node.kind?.kind)||node.vertical||node.dynamicText||node.wrap?.length||node.ruby?.length||l.previewIssues?.length||!xf||[1,0,0,1].some((v,i)=>Math.abs(xf[i]-v)>1e-7)||(metadata.nativeVectorThreads||[]).some(t=>t.includes(l.id))||l.engineRuns.some(r=>r.style.small_caps!=null))throw Error('混合文字存在变换、路径、线程或其他原生编辑限制');
  if(jobs.some(j=>j.layerId===e.layerId)||textActions.some(a=>a.layerId===e.layerId))throw Error('同一混合文字不能同时普通改字、隐藏或清除');
 }
 return edits||[];
}
async function preflight(doc,edits,metadata,options){
 validate(edits,metadata,options);
 const names=new Set();for(const e of edits||[])for(const r of metadata.layers.find(l=>l.id===e.layerId).engineRuns)names.add(r.style.font_family+' · '+r.style.font_style);
 for(const name of names)await doc.resolveFont(name);
}
function scaledStyle(style,scale){
 if(!Number.isFinite(scale)||scale<.1||scale>10)throw Error('混合文字缩放比例无效');
 const result=structuredClone(style);for(const key of ['size','leading','baseline_shift'])if(result[key]!=null)result[key]*=scale;return result;
}
module.exports={describe,validate,preflight,scaledStyle};
