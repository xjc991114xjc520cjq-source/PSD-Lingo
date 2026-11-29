'use strict';
const fs=require('node:fs/promises'),assert=require('node:assert/strict');
const {hashFile}=require('../../photoshop-file-io.cjs');
function createMultiScenario(mode){
 if(!['roots','files'].includes(mode))throw Error('Unknown multi-template UI scenario');
 let alternate,fingerprints;
 return {
  mode,
  async prepare({workflow,template}){
   alternate=template.replace(/template\.ai$/,'alternate.ai');assert.notEqual(alternate,template);
   const doc=await workflow.document('vectorcraft',template);try{
    const metadata=await doc.open(template);let root=metadata.raw.layers.flatMap(n=>n.children||[]).find(n=>n.name==='Footer');assert(root);
    if(mode==='roots'){const r=await doc.session.execute('layer.duplicate',{ids:[root.id]});assert.equal(r.ids.length,1);root={id:r.ids[0]};await doc.session.execute('layer.setProps',{id:root.id,name:'Alternate Footer'});}
    const n=await doc.session.execute('shape.rectangle',{x:270,y:10,width:15,height:15});await doc.session.execute('paint.setFill',{color:'#00ffff'});await doc.session.execute('paint.setStroke',{none:true});await doc.session.execute('layer.setProps',{id:n.id,name:'Alternate overlay'});await doc.session.execute('layer.move',{ids:[n.id],target:root.id,place:'inside'});
    const output=doc.directory+'/multi-fixture.ai';await doc.save(output);await fs.copyFile(output,mode==='roots'?template:alternate);
   }finally{doc.close();}
   fingerprints=await Promise.all([template,...(mode==='files'?[alternate]:[])].map(async file=>({file,hash:await hashFile(file)})));
  },
  attachments(){return mode==='files'?{alternate:{path:alternate}}:{};},
  async configure({command,args,scan}){
   const second=mode==='files'?await command('inspect_product_template',{fileIndex:0,mapping:args.mapping,templateFileId:'alternate'}):scan,root=scan.templateObjects.find(o=>o.id===args.templateRootId),secondRoot=second.templateObjects.find(o=>o.name===(mode==='roots'?'Alternate Footer':'Footer'));assert(root&&secondRoot);
   const members=scan.templateObjects.filter(o=>o.id===root.id||o.id.startsWith(root.id+'.')),others=second.templateObjects.filter(o=>o.id===secondRoot.id||o.id.startsWith(secondRoot.id+'.')),ids=new Set(members.map(o=>o.id)),mapped=new Map([[root.id,secondRoot.id]]),parent=id=>id.slice(0,id.lastIndexOf('.'));
   for(const o of members.filter(o=>o.id!==root.id)){const matches=others.filter(p=>parent(p.id)===mapped.get(parent(o.id))&&p.name===o.name&&p.kind===o.kind&&p.original===o.original&&JSON.stringify(p.localBox)===JSON.stringify(o.localBox));assert.equal(matches.length,1,'unique alternate counterpart '+o.name);mapped.set(o.id,matches[0].id);}
   const rewrite=v=>typeof v==='string'&&ids.has(v)?mapped.get(v):Array.isArray(v)?v.map(rewrite):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,rewrite(x)])):v;
   const other={...rewrite({...args,boards:undefined,mapping:undefined}),boards:args.boards.map(b=>({...b,changes:rewrite(b.changes)})),templateRootId:secondRoot.id,scanId:second.scanId,templateFileId:mode==='files'?'alternate':'template'};
   const config=(a,templateKey)=>{const {fileIndex,mapping,boards,outputFormat,...c}=a;return {...c,templateKey};},first=config(args,'first'),secondConfig=config(other,'second');
   return {fileIndex:0,mapping:args.mapping,outputFormat:args.outputFormat,templates:[first,secondConfig],boards:[{...args.boards[0],templateKey:'first',templateFileId:first.templateFileId,scanId:first.scanId},{...other.boards[1],templateKey:'second',templateFileId:secondConfig.templateFileId,scanId:secondConfig.scanId}]};
  },
  async verify({command,plan}){
   for(const {file,hash}of fingerprints)assert.equal(await hashFile(file),hash,'template source unchanged');
   const file=fingerprints.at(-1).file,bytes=await fs.readFile(file);try{await fs.appendFile(file,'changed');await assert.rejects(command('preview',{fileIndex:0}),/模板.*变化|原稿.*变化/);assert.deepEqual((await command('workspace',{includePlan:true})).files[0].artboardPlan,plan);}finally{await fs.writeFile(file,bytes);}
  }
 };
}
module.exports={createMultiScenario};
