'use strict';
const fs=require('node:fs/promises'),crypto=require('node:crypto');
function createVectorProductProvider({workflow}){
 const read=require('./vector-template-inventory.cjs').createVectorInventoryReader({workflow});
 return {id:'artcraft-vectorcraft-products-v1',format:'AI',backend:'artcraft',engine:'vectorcraft',readBoardIndex:require('./vector-board-index.cjs').createVectorBoardIndex({workflow}),inspectInventory:({path,...options})=>read(path,options),compose:require('./vector-template-compose.cjs').createVectorTemplateComposer({workflow})};
}
function createVectorTemplateEngine({workflow,directory,readMapping,nativeProvider=createVectorProductProvider({workflow})}){
 const engine=require('../sku-product-template-engine.cjs').createProductTemplateEngine({directory,readMapping,nativeProvider}),w=()=>typeof workflow==='function'?workflow():workflow;
 async function metadata({source,mapping}){const doc=await w().document('vectorcraft',source.path);try{const m=require('./vector-artboards.cjs').vectorNativeMetadata(await doc.open(source.path));if(doc.sourceHash!==source.fingerprint||JSON.stringify(mapping.source.boards.map(b=>({id:b.id,name:b.name,box:b.box})))!==JSON.stringify(m.artboards.map(b=>({id:b.id,name:b.name,box:b.box}))))throw Error('Vector产品批准与完整原生画板身份不一致');if(doc.warnings.length)throw Error('Vector模板原稿存在格式差异');await doc.verifySource();return m;}finally{doc.close();}}
 return {nativeProvider,metadata,validate:args=>engine.validate(args),run:args=>engine.run(args),inspect:async args=>engine.inspect({...args,metadata:await metadata(args)}),configure:async args=>engine.configure({...args,metadata:await metadata(args)}),async report(scan,args){const result=require('../sku-product-template-engine.cjs').templateReport(scan,args);if((args?.offset||0)===0){const image=await fs.readFile(scan.templateImage);if(crypto.createHash('sha256').update(image).digest('hex')!==scan.templateImageHash)throw Error('Vector模板参考图已变化');result.images=['data:image/jpeg;base64,'+image.toString('base64')];}return result;}};
}
module.exports={createVectorProductProvider,createVectorTemplateEngine};
