const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {smartFit,manualStyleFor}=require('../layout.cjs');
const {hash,validatePlan,jsxForPlan}=require('../core.cjs');
const {planAiFile}=require('../design-layout-planner.cjs');
const {validateDesignOutput,schema}=require('../services/ai-layout.cjs');
const {activeContainerEdits}=require('../container-fit.cjs');
const app=fs.readFileSync(path.join(__dirname,'../renderer/app.js'),'utf8');
function fixture(){
 const text='Approved Spanish copy',records=[{id:'r',target:text,digest:hash(text)}];
 const file={path:'D:/fixture.psd',name:'fixture.psd',fingerprint:'a'.repeat(64),width:1000,height:1000,layers:[{id:1,recordId:'r',name:'Title',original:'原稿',font:'ArialMT',size:30,minSize:20,tracking:0,leading:36,alignment:'left',box:[20,20,400,80],issues:[]}]};
 const fitText=(l,r)=>{const m=l.manual?manualStyleFor(l):{};return smartFit({text:r.target,size:m.size??l.size,minSize:m.size??l.minSize,width:l.box[2],height:l.box[3],tracking:m.tracking??0,leading:m.leading??36,allowWrap:true},(t,s)=>({width:t.length*s*.45,height:s,ascent:s*.8}));};
 return {records,file,fitText};
}
function workspace(f,learning={}){
 const state={files:[f.file],records:f.records,fileIndex:0,layerIndex:0};let renders=0;
 const context={typographyEditsFor:require('../services/typography.cjs').typographyEditsFor,textActionsFor:require('../native-text-objects.cjs').textActionsFor,structuredClone,state,manualStyleFor,activeContainerEdits,layoutLearning:learning,startLearningTask:action=>Promise.resolve().then(action).catch(()=>{}),fitText:f.fitText,record:id=>f.records.find(r=>r.id===id),policyFor:()=>({allowWrap:true,allowLeading:false,trackingLimit:0}),file:()=>state.files[state.fileIndex],layer:()=>state.files[state.fileIndex].layers[state.layerIndex],contextProperties:null,containerEditor:null,layoutEditor:null,render:()=>renders++,focusBoundLayer(){}};
 const select=app.slice(app.indexOf('function selectedLayer('),app.indexOf('\nfunction selectFile('));
 const plans=app.slice(app.indexOf('function previewLayoutFor('),app.indexOf('\nfunction task('));
 const nativePreview=fs.readFileSync(path.join(__dirname,'../renderer/craft-preview.js'),'utf8').replace('export function','function');
 vm.runInNewContext(nativePreview+'\nconst craftPreviews=createCraftPreviews({state,call:()=>{throw Error("Adobe plan must not call Craft preview");}});\n'+select+'\n'+plans+'\nglobalThis.api={makePlan,selectedLayer};',context);return {...context.api,state,renders:()=>renders};
}
test('AI contract carries all Photoshop typography through preview and actual PSD script validation',async()=>{
 const f=fixture();let request;
 const result=await planAiFile({...f,scope:'current',layerId:1,call:async(_method,r)=>{request=r;const l=r.layers[0];return {proposals:validateDesignOutput({proposals:[{layerKey:l.layerKey,box:[20,20,400,80],font:l.font,weight:l.weight,stretchX:l.stretchX,stretchY:l.stretchY,size:28,tracking:0,leading:34,alignment:'left',reason:'Keep source hierarchy',containerEdit:null}]},r)};}});
 assert.equal(result.accepted.length,1);f.file=result.working;
 for(const key of ['font','weight','stretchX','stretchY','size','tracking','leading']){assert.ok(schema.properties.proposals.items.required.includes(key));assert.ok(Object.hasOwn(request.layers[0],key));}
 const w=workspace(f),before=JSON.stringify(f.file.layers);w.selectedLayer(0);w.selectedLayer(0);assert.equal(JSON.stringify(f.file.layers),before);
 const plan=await w.makePlan();validatePlan(plan);const jsx=jsxForPlan(plan);assert.ok(jsx.includes('ArialMT'));assert.ok(jsx.includes('Approved Spanish copy'));assert.equal(plan.files[0].jobs[0].manual.enabled,true);assert.equal(plan.files[0].jobs[0].manual.weight,'original');assert.equal(plan.files[0].jobs[0].manual.size,28);
});
test('legacy AI fields are completed from existing source without changing the project',async()=>{
 const f=fixture();f.file.layers[0].manual={size:28,tracking:4,leading:34};const before=JSON.stringify(f.file),w=workspace(f);const plan=await w.makePlan();validatePlan(plan);assert.equal(JSON.stringify(f.file),before);const m=plan.files[0].jobs[0].manual;assert.equal(m.font,'ArialMT');assert.equal(m.size,28);assert.equal(m.tracking,4);assert.equal(m.leading,34);assert.equal(m.stretchX,100);
});
test('learning throws, rejects or never resolves without preventing export plan creation',async()=>{
 for(const prepareExport of [()=>{throw Error('snapshot failed');},async()=>{throw Error('disk failed');},()=>new Promise(()=>{})]){const f=fixture(),w=workspace(f,{prepareExport});let resolved=false;const plan=await w.makePlan().then(p=>{resolved=true;return p;});assert.equal(resolved,true);validatePlan(plan);}
});
test('AI missing or changed font, weight or stretch never reaches preview',()=>{
 const {buildDesignLayoutRequest}=require('../design-layout-context.cjs'),f=fixture(),r=buildDesignLayoutRequest({file:f.file,layer:f.file.layers[0],records:f.records,fitText:f.fitText});
 const valid={layerKey:'1',box:[20,20,400,80],font:'ArialMT',weight:'original',stretchX:100,stretchY:100,size:28,tracking:0,leading:34,alignment:'left',reason:'Preserve source',containerEdit:null};
 for(const key of ['font','weight','stretchX','stretchY']){const missing={...valid};delete missing[key];assert.throws(()=>validateDesignOutput({proposals:[missing]},r));}
 for(const patch of [{font:'OtherFont'},{weight:'bold'},{stretchX:90},{stretchY:90}])assert.throws(()=>validateDesignOutput({proposals:[{...valid,...patch}]},r));
});

test('whole-document font edits produce real export plans without a copy document and compose after approved copy edits',async()=>{
 const f=fixture();f.file.layers[0].typography={font:'Arial-BoldMT',tracking:12,sizeScale:.9};delete f.file.layers[0].recordId;f.records=[];
 const plan=await workspace(f).makePlan();validatePlan(plan);assert.equal(plan.files[0].jobs.length,0);assert.equal(plan.files[0].typographyEdits[0].original,'原稿');assert.equal(plan.files[0].typographyEdits[0].typography.sizeScale,.9);assert.ok(jsxForPlan(plan).includes('nativeTypographyEdits'));
 const bound=fixture();bound.file.layers[0].typography={font:'Arial-BoldMT'};const combined=await workspace(bound).makePlan();validatePlan(combined);assert.equal(combined.files[0].typographyEdits[0].target,combined.files[0].jobs[0].previewLayout.text);
});

test('new text design changes use the current approved region through plan and restore for PSD PSB AI',async()=>{
 const {createTextLayer,validateCreation}=require('../native-text-objects.cjs');
 for(const format of ['PSD','PSB','AI'])for(const region of [[45,220,510,80],[10,180,580,140]]){
  const f=fixture();Object.assign(f.file,{format,width:600,height:400,artboards:[{id:3,name:'Page',box:[0,0,600,400]}]});f.file.layers=[createTextLayer(f.file,{boardId:3,recordIds:['r'],box:[25,160,550,100],style:{font:'ArialMT',size:30,color:'#112233',alignment:'right'},reason:'Approved new caption'},f.records)];
  const result=await planAiFile({...f,targetIds:[-1],getVisual:async()=>[{stage:'current',dataURL:'synthetic-image'}],call:async(_n,r)=>r.phase==='review'?{review:{groups:[{id:'caption',verdict:'accept',designChecks:require('../services/design-composition.cjs').dimensions.map(id=>({id,verdict:'accept',evidence:'Synthetic candidate inspected'})),reason:'Caption fits approved region'}]}}:{proposals:[{layerKey:'-1',box:region,font:'ArialMT',weight:'original',stretchX:100,stretchY:100,size:30,tracking:0,leading:36,alignment:'right',reason:'Approved region',containerEdit:null,relationGroup:'caption',paragraphs:null}]}});
  assert.equal(result.accepted.length,1);f.file=result.working;const l=f.file.layers[0];assert.deepEqual(l.box,region);assert.deepEqual(l.sourceBox,[25,160,550,100]);assert.equal(l.font,'ArialMT');assert.equal(l.size,30);assert.equal(l.customText,f.records[0].target);
  // Exercise the real makePlan slice both before and after serialized restoration.
  for(const restored of [false,true]){const current=restored?{...f,file:JSON.parse(JSON.stringify(f.file))}:f,before=JSON.stringify(current.file),plan=await workspace(current).makePlan(),j=plan.files[0].jobs[0];validatePlan(plan);validateCreation(j,current.file);assert.deepEqual(Array.from(j.box),region);assert.deepEqual(JSON.parse(JSON.stringify(j.position)),{x:region[0],y:region[1]});assert.equal(j.target,f.records[0].target);assert.equal(j.font,'ArialMT');assert.equal(j.size,30);assert.equal(j.previewLayout.box[0]+j.previewLayout.box[2],region[0]+region[2]);assert.ok(j.previewLayout.box[0]>=region[0]);assert.ok(j.previewLayout.box[1]+j.previewLayout.box[3]<=region[1]+region[3]);assert.equal(JSON.stringify(current.file),before);assert.equal(j.nativeCreation.boardKey,'id:3');
   const inkOutside={...j,previewLayout:{...j.previewLayout,box:[region[0]+region[2]-1,region[1],2,20]}};assert.throws(()=>validateCreation(inkOutside,current.file),/批准区域/);
  }
 }
});
test('existing native text keeps source bounds while new text uses position plus current region dimensions',async()=>{
 for(const format of ['PSD','PSB','AI']){const f=fixture();f.file.format=format;const l=f.file.layers[0];l.sourceBox=[20,20,400,80];l.box=[40,50,300,60];l.position={x:45,y:55};const j=(await workspace(f).makePlan()).files[0].jobs[0];assert.deepEqual(Array.from(j.box),l.sourceBox);assert.equal(j.position.x,45);assert.equal(j.position.y,55);}
 const {createTextLayer}=require('../native-text-objects.cjs'),f=fixture();f.file.format='PSD';f.file.layers=[createTextLayer(f.file,{recordIds:['r'],box:[20,20,400,80],style:{font:'ArialMT',size:30,color:'#112233',alignment:'right'},reason:'Approved caption'},f.records)];const l=f.file.layers[0];l.sourceBox=[20,20,400,80];l.box=[40,50,300,60];l.position={x:45,y:55};const j=(await workspace(f).makePlan()).files[0].jobs[0];validatePlan(j?{version:1,records:f.records,files:[{...f.file,jobs:[j]}]}:null);assert.deepEqual(Array.from(j.box),[45,55,300,60]);assert.equal(j.previewLayout.box[0]+j.previewLayout.box[2],345);
});

test('actual project import restores verified new text before container associations and export filtering',async()=>{
 const {createTextLayer,validateCreation}=require('../native-text-objects.cjs'),m={exports:{}};vm.runInNewContext(require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../renderer/extracted-container-state.js')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,{module:m,exports:m.exports});
 const code=app.slice(app.indexOf('async function parseImported('),app.indexOf('\nfunction render()')),parse=vm.runInNewContext(code+';parseImported',{setTimeout,structuredClone,validateCreation,restoreExtractedContainers:m.exports.restoreExtractedContainers,validateArtworkHides:require('../artwork-visibility.cjs').validateArtworkHides,validateMixedEdits:require('../mixed-text.cjs').validateMixedEdits});
 for(const format of ['AI','PSD','PSB']){
  const f=fixture();Object.assign(f.file,{format,artboards:[{id:9,name:'Page',box:[0,0,1000,1000]}]});const l=createTextLayer({...f.file,layers:[]},{boardId:9,recordIds:['r'],box:[60,80,300,50],style:{font:'ArialMT',size:20,color:'#112233',alignment:'left'},reason:'Approved caption'},f.records);l.containerId=2;
  const shape={id:2,name:'Rectangle',shapeType:'rectangle',box:[20,40,400,150],issues:[]},edit={layerId:2,textLayerId:-1,sourceBox:[...shape.box],box:[40,60,360,110]},metadata={width:1000,height:1000,bitsPerChannel:8,colorMode:3,layers:[],containers:[shape],artboards:f.file.artboards},item={...f.file,layers:[l],containerEdits:[edit],metadata,preview:'synthetic-preview'};
  for(let cycle=0;cycle<2;cycle++){const restored=await parse(JSON.parse(JSON.stringify(item)));assert.equal(restored.layers[0].containerId,2);assert.deepEqual(JSON.parse(JSON.stringify(restored.containerEdits)),[edit]);const plan=await workspace({...f,file:restored}).makePlan();validatePlan(plan);assert.deepEqual(JSON.parse(JSON.stringify(plan.files[0].containerEdits)),[edit]);assert.equal(plan.files[0].jobs[0].layerId,-1);item.layers=JSON.parse(JSON.stringify(restored.layers));item.containerEdits=JSON.parse(JSON.stringify(restored.containerEdits));}
  for(const patch of [{layerId:99},{textLayerId:-99},{sourceBox:[0,0,1,1]}]){const restored=await parse({...item,containerEdits:[{...edit,...patch}]});assert.equal(restored.containerEdits.length,0);assert.equal((await workspace({...f,file:restored}).makePlan()).files[0].containerEdits.length,0);}
  const changed=await parse({...item,metadata:{...metadata,containers:[{...shape,box:[21,40,400,150]}]}});assert.equal(changed.containerEdits.length,0);
  const missing=await parse({...item,metadata:{...metadata,containers:[]}});assert.equal(missing.containerEdits.length,0);assert.equal(missing.layers[0].containerId,undefined);
  for(const patch of [{id:1},{nativeCreation:{...l.nativeCreation,boardId:88}},{nativeCreation:{...l.nativeCreation,boardBox:[0,0,20,20]}}])await assert.rejects(parse({...item,layers:[{...l,...patch}]}));
  const noText=await parse({...item,layers:[]});assert.equal(noText.containerEdits.length,0);
 }
});

test('virtual text/container IDs allocate jointly and legacy collision restores into a valid production plan',async()=>{
 const {createTextLayer,validateCreation}=require('../native-text-objects.cjs'),{nextVirtualId}=require('../virtual-object-ids.cjs'),m={exports:{}};vm.runInNewContext(require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../renderer/extracted-container-state.js')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,{module:m,exports:m.exports});
 const parse=vm.runInNewContext(app.slice(app.indexOf('async function parseImported('),app.indexOf('\nfunction render()'))+';parseImported',{setTimeout,structuredClone,validateCreation,restoreExtractedContainers:m.exports.restoreExtractedContainers,validateArtworkHides:require('../artwork-visibility.cjs').validateArtworkHides,validateMixedEdits:require('../mixed-text.cjs').validateMixedEdits});
 const f=fixture();f.file.format='PSD';f.file.layers[0].supported=true;
 const definition={id:-1,name:'Extracted',box:[10,10,500,200],radii:[8,8,8,8],fill:'#112233',background:'#ffffff',sourceFingerprint:f.file.fingerprint,anchorTextId:1};
 const args={recordIds:['r'],box:[50,60,350,60],style:{font:'ArialMT',size:20,color:'#112233',alignment:'left'},reason:'Approved caption'};
 const afterExtraction=createTextLayer({...f.file,extractedContainers:[definition]},args,f.records);assert.equal(afterExtraction.id,-2);
 const firstText=createTextLayer(f.file,args,f.records);assert.equal(firstText.id,-1);assert.equal(nextVirtualId({...f.file,layers:[...f.file.layers,firstText]}),-2);
 const created={...firstText,containerId:-1},edit={layerId:-1,textLayerId:-1,sourceBox:definition.box,box:[40,60,360,110]},metadata={width:1000,height:1000,bitsPerChannel:8,colorMode:3,layers:f.file.layers,containers:[],artboards:[]};let item={...f.file,layers:[...f.file.layers,created],metadata,preview:'synthetic',extractedContainers:[definition],containerEdits:[edit]};
 for(let cycle=0;cycle<2;cycle++){const before=JSON.stringify(item),restored=await parse(JSON.parse(before)),text=restored.layers.find(l=>l.nativeCreation);assert.equal(text.id,-1);assert.equal(text.containerId,-2);assert.equal(restored.extractedContainers[0].id,-2);assert.equal(restored.extractedContainers[0].anchorTextId,1);assert.equal(restored.containerEdits[0].layerId,-2);assert.equal(restored.containerEdits[0].textLayerId,-1);const plan=await workspace({...f,file:restored}).makePlan();validatePlan(plan);assert.equal(plan.files[0].containerEdits[0].layerId,-2);assert.equal(plan.files[0].containerEdits[0].textLayerId,-1);assert.equal(JSON.stringify(item),before);item={...item,layers:JSON.parse(JSON.stringify(restored.layers)),extractedContainers:JSON.parse(JSON.stringify(restored.extractedContainers)),containerEdits:JSON.parse(JSON.stringify(restored.containerEdits))};}
 const forged={...item,extractedContainers:[{...item.extractedContainers[0],sourceFingerprint:'b'.repeat(64)}]},restored=await parse(forged);await assert.rejects(workspace({...f,file:restored}).makePlan().then(p=>validatePlan(p)),/来源/);
 assert.throws(()=>m.exports.restoreExtractedContainers({layers:[{id:1}],containers:[]},[{...definition,id:1}]),/原生/);
 assert.throws(()=>m.exports.restoreExtractedContainers({layers:[],containers:[]},[definition,definition]),/重复/);
 const originalText=JSON.stringify(firstText);const migrated=m.exports.restoreExtractedContainers({layers:[JSON.parse(originalText)],containers:[],containerEdits:[edit]},[definition]);assert.equal(migrated.layers[0].id,-1);assert.equal(migrated.extractedContainers[0].id,-2);
});
