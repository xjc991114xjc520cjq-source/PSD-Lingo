const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {finalAuditKey}=require('../services/final-audit-cache.cjs');
const digest=async x=>crypto.createHash('sha256').update(x).digest('hex');
const bytes=Buffer.from([255,216,0,1,2,3,255,217]),hash=crypto.createHash('sha256').update(bytes).digest('hex');
function request(){return {phase:'audit',activeBoard:{boardKey:'id:2',name:'Same',box:[0,0,100,100]},copyReferences:[{id:'price',target:'159'}],designReviewSources:[{id:'design-critique',hash:'skills1'}],reviewProfile:'delivery',finalDelivery:{jpegPath:'uuid1/board.jpg',jpegHash:hash,reopened:true,boardKey:'id:2'},visuals:[{stage:'current',crop:[0,0,100,100],origin:'exported-jpeg',dataURL:'data:image/jpeg;base64,'+bytes.toString('base64'),provenance:{backgroundKey:'doc1',renderRevision:'doc1'},deliveryEvidence:{reopened:true,jpegHash:hash,jpegPath:'uuid1/board.jpg',nativePath:'uuid1/output.psb',nativeHash:'doc1',boardKey:'id:2'}}]};}
const key=(r,scope='task/model/rules/request')=>finalAuditKey({request:r,cacheIdentity:scope,sourcePath:'source.psb',digest});
test('re-export UUID paths and entire native file hash do not invalidate identical final image and approval',async()=>{
 const a=request(),before=structuredClone(a),b=request();b.finalDelivery.jpegPath='uuid2/board.jpg';Object.assign(b.visuals[0].deliveryEvidence,{jpegPath:'uuid2/board.jpg',nativePath:'uuid2/output.psb',nativeHash:'doc2'});b.visuals[0].provenance={backgroundKey:'doc2',renderRevision:'doc2'};
 assert.equal(await key(a),await key(b));assert.deepEqual(a,before);
});
test('byte, board, approval, skill, rule, request, model and task changes cannot reuse old final verdicts',async()=>{
 const base=await key(request());
 for(const mutate of [r=>{r.copyReferences[0].target='259';},r=>{r.activeBoard.boardKey='id:3';},r=>{r.designReviewSources[0].hash='skills2';},r=>{r.reviewProfile='advanced';},r=>{r.visuals[0].dataURL='data:image/jpeg;base64,'+Buffer.from('different bytes').toString('base64');delete r.visuals[0].deliveryEvidence.jpegHash;}]){const r=request();mutate(r);assert.notEqual(await key(r),base);}
 for(const scope of ['other task','other model','other rules','new user requirement'])assert.notEqual(await key(request(),scope),base);
 assert.equal(await key(request(),''),null);
 const mismatch=request();mismatch.visuals[0].deliveryEvidence.jpegHash='wrong';await assert.rejects(key(mismatch),/字节/);
 const unsupported=request();unsupported.visuals[0].dataURL='not a data image';assert.equal(await key(unsupported),undefined);
});
