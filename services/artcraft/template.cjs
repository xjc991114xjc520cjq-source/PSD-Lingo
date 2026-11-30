'use strict';
const fs=require('node:fs/promises'),crypto=require('node:crypto');
const {createProductTemplateEngine,templateReport}=require('../sku-product-template-engine.cjs');
function createTemplateEngine({workflow,directory,readMapping}){
 const w=()=>typeof workflow==='function'?workflow():workflow;
 const engine=createProductTemplateEngine({directory,readMapping,inventoryBackend:'photocraft-adjustments-v2',readInventory:require('./template-inventory.cjs').createInventoryReader({workflow}),compose:require('./template-compose.cjs').createTemplateComposer({workflow})});
 async function metadata({source,mapping}){
  if(!/\.(psd|psb)$/i.test(source?.path||''))throw Error('PhotoCraft 产品模板需要PSD/PSB原稿');
  const doc=await w().document('photocraft',source.path);
  try{
   const value=await doc.open(source.path);if(doc.sourceHash!==source.fingerprint)throw Error('模板原稿已变化');if(doc.warnings.length)throw Error('模板原稿存在格式差异：'+doc.warnings.join('；'));
   const pairs=mapping.source.boards.map(b=>require('./product-board-preview.cjs').boardIdentity(value,mapping.source.boards,b.id));
   const artboards=pairs.map(p=>{const index=value.raw.layers.findIndex(n=>n.id===p.native.id&&n.artboard);if(index<0)throw Error('产品模板需要真实顶层画板');return {...p.source,boardKey:'id:'+p.source.id,nativePath:[index]};});
   await doc.verifySource();return {...value,artboards};
  }finally{doc.close();}
 }
 return {metadata,validate:args=>engine.validate(args),run:args=>engine.run(args),
  async inspect(args){return engine.inspect({...args,metadata:await metadata(args)});},
  async configure(args){return engine.configure({...args,metadata:await metadata(args)});},
  async report(scan,args){const result=templateReport(scan,args);if((args?.offset||0)===0){const image=await fs.readFile(scan.templateImage);if(crypto.createHash('sha256').update(image).digest('hex')!==scan.templateImageHash)throw Error('模板参考图已变化，请重新检查');result.images=['data:image/jpeg;base64,'+image.toString('base64')];result.imageContext='外部模板原始参考图，仅用于确认新文案块和视觉关系，不是原稿或修改后成果';}return result;}
 };
}
module.exports={createTemplateEngine};
