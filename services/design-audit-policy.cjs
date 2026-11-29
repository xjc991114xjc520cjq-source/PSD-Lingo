// Transport windows bound unique live images, not files or audit coverage.
const MAX_PAGES=6;
function windows(items){
 const out=[];let batch=[],bytes=0,seen=new Set();
 for(const item of items){const r=item.request||item,refs=[...(r.visuals||[]),...(r.giftVisualReferences||[])],candidates=new Map();
  for(const v of refs){const key=typeof v.dataURL==='string'?'image:'+v.dataURL:Symbol('unknown-image');candidates.set(key,typeof v.dataURL==='string'?v.dataURL.length:0);}
  for(const id of r.assistantReferenceIds||[])candidates.set('reference:'+id,0);
  const metadata={...r,...(r.visuals?{visuals:r.visuals.map(({dataURL,...v})=>v)}:{}),...(r.giftVisualReferences?{giftVisualReferences:r.giftVisualReferences.map(({dataURL,...v})=>v)}:{})};
  const base=JSON.stringify(metadata).length,added=()=>[...candidates].filter(([key])=>!seen.has(key)),weight=()=>base+added().reduce((n,[,size])=>n+size,0);
  if(batch.length&&(batch.length>=MAX_PAGES||seen.size+added().length>16||bytes+weight()>8*1024*1024)){out.push(batch);batch=[];bytes=0;seen=new Set();}
  bytes+=weight();for(const key of candidates.keys())seen.add(key);batch.push(item);
 }if(batch.length)out.push(batch);return out;
}
module.exports={MAX_PAGES,windows};
