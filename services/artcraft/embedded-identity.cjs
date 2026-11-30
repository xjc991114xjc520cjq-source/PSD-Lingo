'use strict';
async function capture(doc,metadata,{requireAll=false}={}){
 for(const n of require('./document.cjs').flatten(metadata.raw.layers).filter(n=>n.smartContents)){
  const proof=await doc.session.execute('layer.smartObjects.sourceIdentity',{layer:n.id});
  if(proof.layer!==n.id||proof.kind!=='embedded'||proof.fileName!==n.smartSource?.fileName||!Number.isSafeInteger(proof.bytes)||proof.bytes<=0||!/^[a-f0-9]{64}$/.test(proof.blake3))throw Error('智能对象嵌入内容证明无效');
  const original=find(metadata.raw.layers,n.id);original.embeddedIdentity={kind:proof.kind,fileName:proof.fileName,bytes:proof.bytes,blake3:proof.blake3};
 }
 if(requireAll){
  const nodes=require('./document.cjs').flatten(metadata.raw.layers),proved=new Set();
  for(const n of nodes.filter(n=>/smart/i.test(n.kind)||n.smartContents)){
   if(!n.embeddedIdentity||!n.smartContents||n.smartSource?.kind!=='embedded')throw Error('模板智能对象缺少文档内嵌入内容证明，不读取外部链接：'+n.name);
   proved.add(n.id);
  }
  if((metadata.engineUnsupported||[]).some(n=>!proved.has(n.id)))throw Error('模板存在未证明可保留的原生对象');
  canonicalTree(metadata.raw.layers);
 }
 return metadata;
}
function find(nodes,id){for(const n of nodes){if(n.id===id)return n;const child=find(n.children||[],id);if(child)return child;}}
function canonicalTree(nodes){
 const aliases=new Map();function visit(list){return list.map(n=>{let value={...n};if(n.embeddedIdentity){const p=n.embeddedIdentity;if(p.kind!=='embedded'||p.fileName!==n.smartSource?.fileName||n.smartSource?.kind!=='embedded'||!Number.isSafeInteger(p.bytes)||p.bytes<=0||!/^[a-f0-9]{64}$/.test(p.blake3)||!Number.isSafeInteger(n.smartContents?.id)||n.smartContents.id<0)throw Error('智能对象嵌入内容或共享身份无效');if(!aliases.has(n.smartContents.id))aliases.set(n.smartContents.id,aliases.size);const {uuid,...source}=n.smartSource;value={...value,smartSource:source,smartContents:{...n.smartContents,id:'embedded:'+aliases.get(n.smartContents.id)}};}return {...value,...(n.children?{children:visit(n.children)}:{})};});}
 return visit(nodes);
}
module.exports={capture,canonicalTree};
