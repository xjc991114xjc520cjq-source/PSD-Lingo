// A final image is content, not the UUID directory or the enclosing document hash.
// This projection is only a cache key; the complete request still reaches review.
async function finalAuditKey({request,cacheIdentity,sourcePath='',digest}){
 if(!cacheIdentity)return null; // Never share an unscoped final verdict.
 const visuals=request.visuals||[];
 const projected=[];
 for(const v of visuals){
  const match=/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(v.dataURL||'');
  if(!match)return undefined; // Unsupported evidence keeps the strict legacy key.
  const binary=atob(match[1]),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const {dataURL,provenance,deliveryEvidence,...visual}=v;
  if(deliveryEvidence?.jpegHash&&deliveryEvidence.jpegHash!==hash)throw Error('最终JPG实际字节与审验收据不一致，不能复用审验');
  const {jpegPath,imagePath,nativePath,nativeHash,output,...evidence}=deliveryEvidence||{};
  const {backgroundKey,renderRevision,...stableProvenance}=provenance||{};
  projected.push({...visual,...(Object.keys(stableProvenance).length?{provenance:stableProvenance}:{}),deliveryEvidence:evidence,jpegContentHash:hash});
 }
 if(!projected.length)return null;
 const {jpegPath,jpegHash,...delivery}=request.finalDelivery;
 return digest(JSON.stringify(['final-board-content-v1',cacheIdentity,sourcePath,{...request,finalDelivery:delivery,visuals:projected}]));
}
module.exports={finalAuditKey};
