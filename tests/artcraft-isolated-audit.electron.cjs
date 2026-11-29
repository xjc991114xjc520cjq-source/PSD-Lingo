// Real Craft save/reopen/JPG bytes through production review packing and the
// isolated provider; model protocol responses are deterministic, not visual QA.
const {app,nativeImage}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {ArtcraftWorkflow}=require('../services/artcraft/workflow.cjs');
const out='D:/PSD-Lingo/work/artcraft-isolated-audit';
app.setPath('userData',out+'/profile');
app.whenReady().then(async()=>{let provider;try{
 await fs.mkdir(out,{recursive:true});
 const workflow=new ArtcraftWorkflow({directory:out+'/native',nativeImage});
 const pages=[],native=[];
 for(const [format,engine]of [['psd','photocraft'],['psb','photocraft'],['ai','vectorcraft']]){
  const filename=out+'/source-'+Date.now()+'.'+format,seed=await workflow.document(engine,filename);
  try{await seed.session.execute('file.new',{width:480,height:320,name:'Independent audit fixture'});await seed.session.execute(engine==='photocraft'?'type.create':'text.create',{x:30,y:110,text:'Approved price 100',font:'Arial',size:26});const staged=path.join(seed.directory,'source.'+format);await seed.save(staged);await fs.copyFile(staged,filename);}finally{seed.close();}
  const doc=await workflow.document(engine,filename),jpeg=filename+'.jpg';let metadata;
  try{metadata=await doc.open(filename);const staged=path.join(doc.directory,'final.jpg');await doc.exportImage(staged);await fs.copyFile(staged,jpeg);await doc.verifySource();}finally{doc.close();}
  const bytes=await fs.readFile(jpeg),image='data:image/jpeg;base64,'+bytes.toString('base64');
  assert.deepEqual(nativeImage.createFromBuffer(bytes).getSize(),{width:480,height:320});
  native.push({format,engine,path:filename,jpeg,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex'),reopened:true,text:metadata.layers.map(l=>l.original)});
  pages.push({version:1,phase:'audit',scope:'full',compactAuditVersion:1,reviewProfile:'delivery',designReviewVersion:1,repairGuidanceVersion:1,canvas:{width:480,height:320},layers:[],containers:[],copyReferences:[{id:'approved-'+format,target:'Approved price 100',boundInThisBoard:true}],activeBoard:{name:format,boardKey:'canvas',box:[0,0,480,320]},finalDelivery:{board:format,jpegPath:jpeg,jpegHash:native.at(-1).sha256,reopened:true},visuals:[{stage:'current',crop:[0,0,480,320],quality:'original-source',origin:'exported-jpeg',dataURL:image}]});
 }
 await fs.writeFile(out+'/native-fixtures.json',JSON.stringify(native,null,2));
 if(process.env.SPARKIT_AUDIT_FIXTURES_ONLY==='1'){console.log('Prepared three real native save/reopen/JPG fixtures; isolation not yet tested.');return;}
 const starts=[],turns=[],requests=[],sentinel='PRIVATE_MAKER_HISTORY_MUST_NOT_CROSS';
 const task={id:'craft-'+Date.now(),executionScope:'craft-'+Date.now(),revision:1,model:'selected-model',codexProject:{key:'fixture',projectId:'project',directory:out},history:[{text:sentinel.repeat(20000)}],nativeSession:{threadId:'maker',usage:{inputTokens:9000000}},controller:new AbortController()};
 const expand=(s,root=s)=>s?.$ref?expand(root.$defs[s.$ref.split('/').at(-1)],root):s;
 function answer(schema,root=schema){schema=expand(schema,root);if(schema.properties?.checks)return {checks:Object.fromEntries(expand(schema.properties.checks,root).required.map(k=>[k,'pass'])),design:Object.fromEntries(expand(schema.properties.design,root).required.map(k=>[k,'accept'])),skills:Object.fromEntries(expand(schema.properties.skills,root).required.map(k=>[k,'accept'])),summary:'Deterministic protocol fixture only.',repairPlan:[]};return Object.fromEntries(Object.entries(schema.properties).map(([k,v])=>[k,answer(v,root)]));}
 provider=require('../services/agent-audit-provider.cjs').createAuditProvider({directory:out+'/receipts',settings:()=>({get:async()=>({executable:'C:/fixture.exe',localModel:'selected-model'})}),validate:async()=>{},prepareProject:async(_,p)=>p,createSession:hooks=>{
  const threadId='review-'+starts.length;return {queue:Promise.resolve(),initialize:async()=>{},close(){},request:async(method,p)=>{
   if(method==='config/read')return {config:{mcp_servers:{fixture:{}}}};
   if(method==='thread/start'){starts.push(p);return {thread:{id:threadId,projectId:p.projectId}};}
   if(method==='turn/start'){turns.push(p);queueMicrotask(()=>{hooks.onEvent('item/completed',{threadId,item:{type:'agentMessage',text:JSON.stringify(answer(p.outputSchema))}});hooks.onEvent('turn/completed',{threadId,turn:{id:'turn',status:'completed'}});});return {turn:{id:'turn'}};}
   throw Error('Unexpected method '+method);
  }};
 }});
 const deps={localAnalysis:r=>{requests.push(r);return provider.run(task,r);}},layout=require('../services/ai-layout.cjs');
 const batch=await require('../services/design-audit-batch.cjs').auditBatch(pages,{mode:'local'},deps,layout);
 assert.equal(batch.pages.length,3);assert(batch.pages.every(p=>p.audit.passed));
 for(const page of pages)assert((await layout.suggestLayout(page,{mode:'local'},deps)).audit.passed);
 assert.equal(starts.length,4);assert.equal(new Set(turns.map(t=>t.threadId)).size,4);
 assert.equal(requests[0].taskName,'design_page_audit_batch');assert(requests.slice(1).every(r=>r.taskName==='design_page_audit'));
 for(const s of starts){assert.deepEqual(s.dynamicTools,[]);assert.equal(s.sandbox,'read-only');assert.equal(s.model,'selected-model');assert.equal(s.config['features.shell_tool'],false);assert.equal(s.config['mcp_servers.fixture.enabled'],false);}
 for(let i=0;i<turns.length;i++){const turn=turns[i];assert(!JSON.stringify(turn).includes(sentinel));assert.equal(turn.effort,'high');assert.deepEqual(turn.input.filter(x=>x.type==='image').map(x=>x.url),requests[i].images);for(const image of requests[i].images)assert(pages.some(p=>p.visuals[0].dataURL===image));}
 assert.equal(task.nativeSession.threadId,'maker');assert.equal(task.nativeSession.usage.inputTokens,9000000);
 const proof={passed:true,native,isolatedThreads:4,batchAndSinglePage:true,exactJpegBytes:true,makerHistoryBytes:Buffer.byteLength(task.history[0].text),makerHistoryAbsent:true,makerSessionUnchanged:true,readOnlyNoTools:true,selectedModelPreserved:true,productionSkillsAndStrictPageParsers:true,externalModel:false,adobe:false,clientThroughputMeasured:false};
 await fs.writeFile(out+'/verified.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof));
 }catch(e){console.error(e);process.exitCode=1;}finally{provider?.close();app.exit(process.exitCode||0);}});
