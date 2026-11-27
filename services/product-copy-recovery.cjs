// Rebuild product object identity from a currently validated mapping, never saved metadata.
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {productCopyPlan,mappingRecords}=require('../sku-product-copy.cjs');
async function recoverProductCopy({file,loaded,records,mappings,engine}){
 const saved=file.artboardPlan;
 if(!saved?.productCopyScanId&&!file.productCopyScanId)return null;
 if(!saved?.productCopyScanId||!saved.productMapping?.id||!Array.isArray(saved.productFieldDecisions))throw Error('产品改字项目缺少批准记录或字段决策，请重新确认产品对应');
 if(file.productCopyScanId&&file.productCopyScanId!==saved.productCopyScanId)throw Error('产品扫描与制作计划不一致，请重新确认');
 if(loaded.fingerprint!==file.fingerprint)throw Error('原稿已改变，不能恢复产品改字计划');
 // read() rehashes XLSX, checks source structure and reconstructs the approval digest.
 const mapping=await mappings.read(saved.productMapping.id);
 if(!mapping.approved||mapping.id!==saved.productMapping.id||mapping.approved.approvalDigest!==saved.productMapping.approvalDigest||path.resolve(mapping.source.path).toLowerCase()!==path.resolve(file.path).toLowerCase())throw Error('产品对应批准或原稿已变化，请重新确认');
 const sourceRecords=mappingRecords(mapping).map(({id,target,digest})=>({id,target,digest}));
 if(!isDeepStrictEqual(sourceRecords,saved.productSourceRecords))throw Error('产品批准字段或文案摘要已变化，请重新确认');
 const metadata=await engine.inspect({source:{path:file.path,fingerprint:file.fingerprint},mapping,metadata:loaded.metadata,regions:saved.productCopyRegions});
 if(!metadata?.productCopyScanId||!Array.isArray(metadata.layers)||!Array.isArray(metadata.artboards))throw Error('产品扫描恢复未返回有效目录');
 const plan=productCopyPlan({...file,...metadata},mapping,{boards:saved.productFieldDecisions,outputFormat:saved.outputFormat,documentName:saved.documentName,regions:saved.productCopyRegions},records);
 // A new scan ID is expected; all approved operations and document settings must agree.
 const withoutScan=p=>{const c=JSON.parse(JSON.stringify(p));delete c.productCopyScanId;return c;};
 if(!isDeepStrictEqual(withoutScan(plan),withoutScan(saved)))throw Error('产品定位或批准修改已变化，不能恢复旧计划，请重新确认');
 return {metadata,plan};
}
module.exports={recoverProductCopy};
