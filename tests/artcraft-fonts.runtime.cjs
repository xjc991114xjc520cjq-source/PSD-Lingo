'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs'),{vectorRuns}=require('../services/artcraft/text-runs.cjs');
for(const kind of ['photocraft','vectorcraft'])test(kind+': 真实目录选Bold，混合字号按比例修改且保留颜色/换行；仅验证内存修改',async()=>{
 const root=path.resolve('work/evidence/fonts-runtime');await fs.mkdir(root,{recursive:true});const directory=await fs.mkdtemp(path.join(root,kind+'-'));
 const workflow=new ArtcraftWorkflow({directory:path.join(directory,'sessions')}),source=path.join(directory,'source.'+(kind==='photocraft'?'psd':'ai'));
 const seed=await workflow.document(kind,source);
 try{
  await seed.session.execute('file.new',{width:480,height:320});
  const r=await seed.session.execute(kind==='photocraft'?'type.create':'text.create',{x:25,y:70,text:'A12\nB',font:'Arial',size:20,color:'#bf2040'}),id=r.layer??r.id;
  await seed.session.execute(kind==='photocraft'?'type.setStyle':'text.setStyle',kind==='photocraft'?{layer:id,range:[1,3],size:32}:{id,start:1,end:3,size:32});
  const staged=path.join(seed.directory,path.basename(source));await seed.save(staged);await fs.copyFile(staged,source);
 }finally{seed.close();}
 const doc=await workflow.document(kind,source);
 try{
  const before=await doc.open(source),layer=before.layers[0],catalog=await workflow.fonts(kind),face=catalog.find(f=>f.family==='Arial'&&f.style==='Bold');assert.ok(face);
  await doc.applyTypography(layer.id,{font:face.name,sizeScale:1.25,tracking:15});const after=await doc.inspect(),changed=after.layers[0];
  assert.equal(changed.original,layer.original);assert.equal(changed.color,layer.color);assert.equal(changed.alignment,layer.alignment);
  const actual=kind==='photocraft'?(await doc.text(layer.id)).runs:vectorRuns((await doc.text(layer.id)).runs);
  for(let index=0;index<[...layer.original].length;index++){
   const old=layer.engineRuns.find(r=>r.start<=index&&r.end>index).style,next=actual.find(r=>r.start<=index&&r.end>index).style;
   assert.ok(Math.abs((next.size_pt??next.size)-(old.size_pt??old.size)*1.25)<.01);assert.equal(next.tracking,15);
   if(kind==='photocraft')assert.equal(next.postscript_name,'Arial-BoldMT');else assert.equal(next.font_style,'Bold');
  }
  await assert.rejects(doc.resolveFont('nonexistent font xyz'),/不存在|不唯一/);
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({kind,catalogCount:catalog.length,excludedAmbiguous:catalog.excluded,selected:face,memoryMutation:'passed',nativeRoundtrip:'not-run-in-this-test',sourceUnchanged:await doc.verifySource(),visualAcceptance:'pending'},null,2));console.log('Evidence:',directory);
 }finally{doc.close();}
});
