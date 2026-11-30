'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {EngineSession}=require('../services/artcraft/session.cjs');
const {ArtcraftDocument}=require('../services/artcraft/document.cjs');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
for(const kind of ['photocraft','vectorcraft'])test(kind+': 重名异尺寸画板逐张导出，完整流程在预览验收前拒绝多画板',async()=>{
 const root=path.resolve('work/evidence/boards');await fs.mkdir(root,{recursive:true});
 const directory=await fs.mkdtemp(path.join(root,kind+'-')),executable=`D:/ArtCraft/${kind==='photocraft'?'PhotoCraft':'VectorCraft'}/${kind}-cli.exe`;
 const source=path.join(directory,kind==='photocraft'?'source.psd':'source.ai');
 const s=new EngineSession({kind,executable,readRoots:[directory],writeRoot:directory});
 try{
  await s.execute('file.new',{width:160,height:100,name:'Board test'});
  if(kind==='photocraft'){
   await s.execute('layer.new.artboard',{name:'Same',rect:[0,0,160,100],background:'custom',color:[1,0,0,1]});
   await s.execute('layer.new.artboard',{name:'Same',rect:[200,0,120,80],background:'custom',color:[0,0,1,1]});
   await s.request('doc.save',{path:source});
  }else{
   await s.execute('artboard.setProps',{index:0,name:'Same'});
   await s.execute('artboard.new',{x:200,y:0,width:120,height:80,name:'Same'});
   for(const [x,text]of [[15,'FIRST'],[215,'SECOND']])await s.execute('text.create',{text,x,y:45,font:'Arial',size:18});
   await s.execute('document.save',{path:source});
  }
 }finally{s.close();}
 const doc=new ArtcraftDocument({kind,directory,executable});
 try{
  const metadata=await doc.open(source);assert.equal(metadata.artboards.length,2);
  const outputs=await doc.exportBoards(path.join(directory,'png'),{format:'png'});assert.equal(outputs.length,2);assert.equal(new Set(outputs.map(o=>o.path.toLowerCase())).size,2);
  for(const output of outputs){const bytes=await fs.readFile(output.path);assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.equal(bytes.readUInt32BE(16),output.box[2]);assert.equal(bytes.readUInt32BE(20),output.box[3]);}
  const workflow=new ArtcraftWorkflow({directory:path.join(directory,'workflow')});
  await assert.rejects(workflow.read(source),/多画板/);
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({kind,outputs,sourceUnchanged:await doc.verifySource(),structuralExport:'passed',visualAcceptance:'pending',fullWorkflow:'blocked-pending-overview'},null,2));
  console.log('Evidence:',directory);
 }catch(error){await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({kind,status:'failed',error:error.message,visualAcceptance:'not-run',fullWorkflow:'blocked'},null,2));throw error;}finally{doc.close();}
});
