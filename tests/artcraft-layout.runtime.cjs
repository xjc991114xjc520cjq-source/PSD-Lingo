'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {EngineSession}=require('../services/artcraft/session.cjs'),{ArtcraftDocument}=require('../services/artcraft/document.cjs');
const {snapshot,assertSnapshot}=require('../services/artcraft/snapshot.cjs');
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.05,`${actual} != ${expected}`);
for(const kind of ['photocraft','vectorcraft'])test(kind+': 居中彩色及非等比缩放文字，实际像素字号/行距和排版位置保存重开',async()=>{
 const root=path.resolve('work/evidence/layout');await fs.mkdir(root,{recursive:true});const directory=await fs.mkdtemp(path.join(root,kind+'-'));
 const executable=`D:/ArtCraft/${kind==='photocraft'?'PhotoCraft':'VectorCraft'}/${kind}-cli.exe`,source=path.join(directory,'source.'+(kind==='photocraft'?'psd':'ai'));
 const s=new EngineSession({kind,executable,readRoots:[directory],writeRoot:directory});
 try{
  await s.execute('file.new',{width:640,height:480,...(kind==='photocraft'?{resolution:144}:{})});
  const r=await s.execute(kind==='photocraft'?'type.create':'text.create',{text:'Center\nLabel',x:160,y:95,font:'Arial',size:20,...(kind==='photocraft'?{color:'#bf2040',align:'center',horizontalScale:150,verticalScale:125,leading:32}:{color:'#bf2040',justify:'center'})});const id=r.layer??r.id;
  if(kind==='vectorcraft')await s.execute('text.setStyle',{id,leading:32});
  if(kind==='vectorcraft')await s.execute('object.transform',{ids:[id],matrix:[1.5,0,0,2,0,0]});
  if(kind==='photocraft')await s.request('doc.save',{path:source});else await s.execute('document.save',{path:source});
 }finally{s.close();}
 const doc=new ArtcraftDocument({kind,directory,executable});
 try{
  const before=await doc.open(source),layer=before.layers[0];
  await fs.writeFile(path.join(directory,'before.json'),JSON.stringify(before,null,2));
  assert.equal(layer.alignment,'center');assert.equal(layer.color,'rgb(191,32,64)');assert.deepEqual(layer.previewIssues,[]);
  near(layer.size,kind==='photocraft'?50:40);near(layer.leading,64);near(layer.aspectScale,kind==='photocraft'?1.2:.75);
  const unchanged=path.join(directory,'before.png');await doc.exportImage(unchanged);
  await doc.replace(layer.id,{original:layer.original,target:'Updated\nLabel'});
  await doc.applyPreview(layer.id,{text:'Updated\nLabel',font:layer.font,size:36,leading:50,tracking:10,weight:'original',stretchX:100,stretchY:100,box:[60,55,250,110]});
  const after=await doc.inspect(),changed=after.layers[0];near(changed.size,36);near(changed.leading,50);near(changed.box[0],60);near(changed.box[1],55);assert.equal(changed.color,layer.color);assert.equal(changed.alignment,'center');near(changed.aspectScale,layer.aspectScale);
  const output=path.join(directory,'edited'+path.extname(source));await doc.save(output);
  const reopened=new ArtcraftDocument({kind,directory,executable});
  try{const saved=await reopened.open(output);assertSnapshot(snapshot(after),snapshot(saved));await reopened.exportImage(path.join(directory,'reopened.png'));await fs.writeFile(path.join(directory,'after.json'),JSON.stringify(saved,null,2));}finally{reopened.close();}
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({kind,structuralLayout:'passed',sourceUnchanged:await doc.verifySource(),visualAcceptance:'pending'},null,2));console.log('Evidence:',directory);
 }catch(error){await fs.writeFile(path.join(directory,'failure.json'),JSON.stringify({kind,error:error.message},null,2));throw error;}finally{doc.close();}
});
