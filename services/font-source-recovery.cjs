const {hash}=require('../core.cjs');

// Only the historical generated font-source records may defer verification until
// the immutable source has been fingerprint-checked and natively rescanned.
function pendingFontSources(data){
 const pending=[];
 for(const r of data.records){
  if(typeof r.target==='string'&&hash(r.target)===r.digest)continue;
  if(typeof r.target!=='string'||typeof r.id!=='string'||!r.id.startsWith('font:')||typeof r.digest!=='string'||!r.digest.startsWith('font-source:'))throw Error('项目文案校验失败。');
  const refs=[];
  for(let i=0;i<data.files.length;i++){
   const f=data.files[i],p=f.artboardPlan;
   if(f.layers?.some(l=>l.recordId===r.id)||p?.productSourceRecords?.some(x=>x.id===r.id))throw Error('旧版字体记录存在非字体引用，无法安全恢复。');
   for(const b of p?.boards||[])for(const c of b.changes||[]){
    if(!c.recordIds?.includes(r.id)&&!c.sourceRecords?.some(x=>x.id===r.id))continue;
    const expected='font:'+(f.nativeTextScanId||p.nativeTextScanId)+':'+c.layerId;
    if(!p.nativeTextScanId||r.id!==expected||r.digest!=='font-source:'+f.fingerprint||c.original!==r.target||c.target!==r.target||c.recordIds?.length!==1||c.recordIds[0]!==r.id||c.sourceRecords?.length!==1||c.sourceRecords[0].id!==r.id||c.sourceRecords[0].target!==r.target||c.sourceRecords[0].digest!==r.digest||!c.layout?.typography||c.spans?.map(s=>s.text).join('')!==r.target)throw Error('旧版字体记录与原文保留计划不一致，无法安全恢复。');
    refs.push({fileIndex:i,boardId:b.templateId,layerId:c.layerId});
   }
  }
  if(refs.length!==1)throw Error('旧版字体记录缺少唯一原生来源，无法安全恢复。');
  pending.push({record:r,...refs[0]});
 }
 return pending;
}

function recoverFontSources(data,pending){
 if(!pending.length)return data;
 // No mutation until every historical record has been checked against fresh text.
 for(const p of pending){
  const f=data.files[p.fileIndex],layers=f?.metadata?.layers||[],matches=layers.filter(l=>l.id===p.layerId);
  if(f?.demo||!f?.metadata?.nativeTextScanId||matches.length!==1||matches[0].original!==p.record.target||matches[0].boardId!==p.boardId)throw Error('旧版字体记录与重新读取的原稿不一致，无法安全恢复。');
 }
 const digests=new Map(pending.map(p=>[p.record.id,hash(p.record.target)]));
 return {...data,records:data.records.map(r=>digests.has(r.id)?{...r,digest:digests.get(r.id)}:r),files:data.files.map(f=>!f.artboardPlan?f:{...f,artboardPlan:{...f.artboardPlan,boards:f.artboardPlan.boards.map(b=>({...b,changes:b.changes.map(c=>({...c,sourceRecords:c.sourceRecords?.map(r=>digests.has(r.id)?{...r,digest:digests.get(r.id)}:r)}))}))}})};
}
module.exports={pendingFontSources,recoverFontSources};
