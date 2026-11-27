'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
const {snapshot,assertSnapshot}=require('../services/artcraft/snapshot.cjs');
for(const kind of ['photocraft','vectorcraft'])test(kind+': 新增可编辑文字，精确字体/居中/右对齐/批准范围及原生保存重开',async()=>{
 const root=path.resolve('work/evidence/creation');await fs.mkdir(root,{recursive:true});const directory=await fs.mkdtemp(path.join(root,kind+'-'));
 const workflow=new ArtcraftWorkflow({directory:path.join(directory,'sessions')}),source=path.join(directory,'source.'+(kind==='photocraft'?'psd':'ai'));
 const seed=await workflow.document(kind,source);
 try{await seed.session.execute('file.new',{width:640,height:480,...(kind==='photocraft'?{resolution:144}:{})});
  if(kind==='vectorcraft'){await seed.session.execute('artboard.setProps',{index:0,name:'Same'});await seed.session.execute('artboard.new',{x:700,y:30,width:640,height:480,name:'Same'});}
  const staged=path.join(seed.directory,path.basename(source));await seed.save(staged);await fs.copyFile(staged,source);}finally{seed.close();}
 const doc=await workflow.document(kind,source);let reopened;
 try{
  const before=await doc.open(source),catalog=await workflow.fonts(kind),face=catalog.find(f=>f.family==='Arial'&&f.style==='Bold');assert.ok(face);
  const makeJob=(id,alignment,y,board=before.artboards[0])=>({layerId:id,original:'',name:'Added '+alignment,alignment,box:[board.box[0]+40,board.box[1]+y,500,80],nativeCreation:{color:'#112233',...require('../board-identity.cjs').boardFields(board),boardBox:board.box,boardName:board.name},previewLayout:{text:'Added '+alignment,font:face.name,size:28,leading:36,tracking:10,weight:'original',stretchX:100,stretchY:100,box:[board.box[0]+40,board.box[1]+y,500,80]}});
  const invalid=makeJob(-1,'center',40);invalid.previewLayout.font='missing font xyz';await assert.rejects(doc.createText(invalid),/不存在|不唯一/);assert.equal((await doc.inspect()).layers.length,0);
  const outside=makeJob(-1,'center',450);await assert.rejects(doc.createText(outside),/超出|越界/);assert.equal((await doc.inspect()).layers.length,0);
  const wrong=makeJob(-1,'center',40);wrong.nativeCreation.boardId=999;await assert.rejects(doc.createText(wrong),/未找到/);assert.equal((await doc.inspect()).layers.length,0);
  const mapping=[];for(const [index,alignment] of ['center','right'].entries())mapping.push(await doc.createText(makeJob(-index-1,alignment,40+index*110,before.artboards[index]||before.artboards[0])));
  assert.notEqual(mapping[0].layerId,mapping[1].layerId);
  const after=await doc.inspect(),expected=snapshot(after),output=path.join(doc.directory,'created'+path.extname(source));await doc.save(output);
  reopened=await workflow.document(kind,output);const saved=await reopened.open(output),actual=snapshot(saved);
  await fs.writeFile(path.join(directory,'roundtrip.json'),JSON.stringify({mapping,expected,actual,warnings:[...doc.warnings,...reopened.warnings]},null,2));
  assertSnapshot(expected,actual);assert.deepEqual(doc.warnings,[]);assert.deepEqual(reopened.warnings,[]);
  for(const item of mapping)assert.ok(saved.layers.some(l=>l.id===item.layerId&&l.original.startsWith('Added ')));
  const images=await reopened.exportBoards(path.join(reopened.directory,'created'),{format:'jpg'});assert.equal(images.length,before.artboards.length);
  require('../services/artcraft/raster-warnings.cjs').assertRasterWarnings(reopened.exportWarnings,'jpg');await doc.verifySource();
  await fs.writeFile(path.join(directory,'verified.json'),JSON.stringify({kind,mapping,nativeRoundtrip:'passed',sourceUnchanged:true,workflowIntegration:'covered-separately-in-electron-tests',visualAcceptance:'pending'},null,2));console.log('Evidence:',directory);
 }catch(error){await fs.writeFile(path.join(directory,'failure.json'),JSON.stringify({kind,error:error.message,nativeRoundtrip:'not-passed'},null,2));console.log('Failure evidence:',directory);throw error;}finally{reopened?.close();doc.close();}
});
