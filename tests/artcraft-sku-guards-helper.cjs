'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
module.exports=async({source,dir,workflow})=>{
 const {CraftSkuWorkflow}=require('../services/artcraft/sku.cjs'),ext=require('node:path').extname(source),doc=await workflow.document('photocraft',source);
 let hidden,locked;
 try{await doc.open(source);const layer=(await doc.inspect()).layers.find(l=>l.original==='Sale 11.11 / 11.11');assert(layer);await doc.session.execute('layer.setProps',{layer:layer.id,visible:false});hidden=dir+'/hidden'+ext;await doc.save(doc.directory+'/hidden'+ext);await fs.copyFile(doc.directory+'/hidden'+ext,hidden);await doc.session.execute('layer.setProps',{layer:layer.id,visible:true,locked:true});locked=dir+'/locked'+ext;await doc.save(doc.directory+'/locked'+ext);await fs.copyFile(doc.directory+'/locked'+ext,locked);}finally{doc.close();}
 const engine=new CraftSkuWorkflow(dir+'/guards',{workflow});const excluded=await engine.analyze(hidden,{needle:'11.11',target:'11.20',includeHidden:false}),included=await engine.analyze(hidden,{needle:'11.11',target:'11.20',includeHidden:true});assert.equal(excluded.matches.length,1);assert.equal(included.matches.length,2);assert.equal(included.blockers.length,0);const delivered=await engine.run(included.id,dir);assert.equal(delivered.result.audit.length,2);
 const blocked=await engine.analyze(locked,{needle:'11.11',target:'11.20'});assert(blocked.blockers.some(b=>b.includes('锁定')));await assert.rejects(engine.run(blocked.id,dir),/阻止|阻断|锁定/);
 return {hiddenExclude:true,hiddenIncludeNativeSaveReopen:true,lockedRejected:true};
};
