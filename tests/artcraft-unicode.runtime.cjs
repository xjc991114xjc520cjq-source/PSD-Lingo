const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
for(const kind of ['photocraft','vectorcraft'])test(kind+': 多行、中文、emoji 和扩长混合价格的真实保存重开',async()=>{
 const root=path.resolve('work/evidence/unicode');await fs.mkdir(root,{recursive:true});const directory=await fs.mkdtemp(path.join(root,kind+'-'));
 const wf=new ArtcraftWorkflow({directory:path.join(directory,'sessions')}),source=path.join(directory,kind==='photocraft'?'unicode.psd':'unicode.ai');
 const original='中😀A\n€12.34',target='中😀B\n€999.34',from=original.indexOf('12'),to=original.indexOf('.');
 const seed=await wf.document(kind,source);
 try{
  await seed.session.execute('file.new',{width:600,height:320});
  const r=await seed.session.execute(kind==='photocraft'?'type.create':'text.create',{x:40,y:80,text:original,font:'Arial',size:26});const id=r.layer??r.id;
  await seed.session.execute(kind==='photocraft'?'type.setStyle':'text.setStyle',kind==='photocraft'?{layer:id,range:[[...original.slice(0,from)].length,[...original.slice(0,to)].length],size:42}:{id,start:Buffer.byteLength(original.slice(0,from)),end:Buffer.byteLength(original.slice(0,to)),size:42});
  const staged=path.join(seed.directory,path.basename(source));await seed.save(staged);await fs.copyFile(staged,source);
 }finally{seed.close();}
 const doc=await wf.document(kind,source);let expected,output;
 try{
  const before=await doc.open(source),layer=before.layers[0];assert.equal(layer.original,original);
  await doc.replace(layer.id,{original,target,spans:[{text:'中😀B\n€',sourceStart:0},{text:'999',sourceStart:from},{text:'.34',sourceStart:to}]});
  expected=require('../services/artcraft/snapshot.cjs').snapshot(await doc.inspect());output=path.join(doc.directory,path.basename(source));await doc.save(output);await doc.verifySource();
 }finally{doc.close();}
 const reopened=await wf.document(kind,output);
 try{
  const after=await reopened.open(output);require('../services/artcraft/snapshot.cjs').assertSnapshot(expected,require('../services/artcraft/snapshot.cjs').snapshot(after));assert.equal(after.layers[0].original,target);
  const jpg=path.join(reopened.directory,'unicode.jpg');await reopened.exportImage(jpg);
  await fs.copyFile(jpg,path.join(directory,'unicode.jpg'));await fs.writeFile(path.join(directory,'after.json'),JSON.stringify(after,null,2));
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({kind,source,output,unicodeTextAndStyles:'passed',visualAcceptance:'pending',adobeReopen:'not-run'},null,2));console.log('Evidence:',directory);
 }finally{reopened.close();}
});
