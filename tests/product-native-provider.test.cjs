const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),JSZip=require('jszip');
const {hashFile}=require('../photoshop-file-io.cjs'),{createProductMappings}=require('../services/sku-product-mappings.cjs'),{createProductTemplateEngine}=require('../services/sku-product-template-engine.cjs');
const {resolveTemplateInputs,validateTemplateAttachments}=require('../services/agent-template-inputs.cjs'),{nativeBoardIndex}=require('../services/product-native-provider.cjs');
const capability=()=>({id:'test-vector-products-v1',format:'AI',backend:'artcraft',engine:'vectorcraft'});
async function temp(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vector-product-contract-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;}
async function workbook(file){const zip=new JSZip();zip.file('xl/workbook.xml','<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Products" r:id="s"/></sheets></workbook>');zip.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="s" Target="worksheets/sheet1.xml"/></Relationships>');zip.file('xl/worksheets/sheet1.xml','<worksheet><sheetData><row><c r="A2" t="inlineStr"><is><t>N9 White</t></is></c><c r="C2"><v>199</v></c></row></sheetData></worksheet>');await fs.writeFile(file,await zip.generateAsync({type:'nodebuffer'}));}
test('trusted native index analyzes and rebuilds real XLSX approval with stable IDs hashes and source snapshots',async t=>{
 const dir=await temp(t),source=path.join(dir,'source.ai'),book=path.join(dir,'Products.xlsx');await fs.writeFile(source,'independent vector fixture');await workbook(book);
 let reads=0;const boards=[{id:1,name:'N9 White',box:[0,0,100,100]},{id:2,name:'N9 White',box:[120,0,80,100]}];const provider={...capability(),readBoardIndex:async()=>{reads++;return {format:'AI',width:200,height:100,boards,pixelDataRead:true,bytesRead:26};}},store=createProductMappings(()=>dir+'/mappings',{nativeProvider:provider});
 const args={source,workbook:book,selection:{sheet:'Products',fields:[{key:'price',column:'C'}]}};
 await assert.rejects(createProductMappings(()=>dir+'/default').analyze({...args,nativeProvider:provider}),/默认PSD/);
 const analyzed=await store.analyze(args);assert.equal(analyzed.source.fingerprint,await hashFile(source));assert.match(analyzed.source.structureDigest,/^[a-f0-9]{64}$/);assert.deepEqual(analyzed.source.boards,boards);assert.equal(analyzed.source.indexProvider.id,provider.id);assert.equal(analyzed.source.pixelDataRead,true);assert.equal(analyzed.source.bytesRead,26);
 const row=analyzed.report.rows[0].id,approved=await store.approve({id:analyzed.id,identityDigest:analyzed.report.identityDigest,choices:boards.map(b=>({boardId:b.id,rowId:row,action:'use',allowReuse:true,reason:'Explicit shared product'})),skipUnusedRows:true});
 assert.ok(approved.approved);assert.equal((await store.read(analyzed.id)).approved.approvalDigest,approved.approved.approvalDigest);assert.equal(reads,3);
 const recordPath=dir+'/mappings/'+analyzed.id+'.json',savedRecord=await fs.readFile(recordPath,'utf8');for(const mutate of [r=>r.source.boards[0].name='forged',r=>r.source.boards[0].box[0]++,r=>r.source.width++,r=>r.approved.approvalDigest='forged']){const r=JSON.parse(savedRecord);mutate(r);await fs.writeFile(recordPath,JSON.stringify(r));await assert.rejects(store.read(analyzed.id));}await fs.writeFile(recordPath,savedRecord);
 boards[1].box[0]++;await assert.rejects(store.read(analyzed.id),/已变化/);boards[1].box[0]--;
 await fs.appendFile(source,'changed');await assert.rejects(store.read(analyzed.id),/已变化/);await fs.writeFile(source,'independent vector fixture');
 // A provider change cannot silently take over an existing approval.
 await assert.rejects(createProductMappings(()=>dir+'/mappings',{nativeProvider:{...provider,id:'different-provider'}}).read(analyzed.id),/已变化/);
 await fs.appendFile(book,'changed');await assert.rejects(store.read(analyzed.id),/已变化/);
});
test('native index refuses partial identities and source mutation during a provider read',async t=>{
 const dir=await temp(t),file=dir+'/source.ai';await fs.writeFile(file,'vector');const base={format:'AI',width:100,height:100,boards:[{id:1,name:'A',box:[0,0,100,100]}]};
 for(const change of [v=>v.boards[0].id=0,v=>v.boards.push({...v.boards[0]}),v=>v.boards[0].box[2]=-1,v=>v.boards[0].name='',v=>v.format='PSD']){const index=structuredClone(base);change(index);await assert.rejects(nativeBoardIndex(file,{...capability(),readBoardIndex:async()=>index}),/不完整/);}
 await assert.rejects(nativeBoardIndex(file,{...capability(),readBoardIndex:async()=>{await fs.appendFile(file,'changed');return base;}}),/已变化/);
});
test('AI template attachments require trusted resolver capability on initial resolution and later validation',async()=>{
 const provider=capability(),file=async id=>({path:id==='ai'?'C:/task/template.ai':'C:/task/template.psd'}),args={templateFileId:'ai',nativeProvider:provider};
 await assert.rejects(resolveTemplateInputs(args,file,{}, {hashInputs:false}),/PSD\/PSB/);
 const input=await resolveTemplateInputs(args,file,{}, {hashInputs:false,nativeProvider:provider});assert.equal(input.templateInput.path,'C:/task/template.ai');
 const p={template:input.templateInput,decisions:input.args};await validateTemplateAttachments(p,file,{files:[{id:'ai'}]},{nativeProvider:provider});await assert.rejects(validateTemplateAttachments(p,file,{files:[{id:'ai'}]}),/PSD\/PSB/);
 await assert.rejects(resolveTemplateInputs({templateFileId:'psd'},file,{}, {hashInputs:false,nativeProvider:provider}),/仅支持AI/);
 await assert.rejects(resolveTemplateInputs(args,file,{}, {hashInputs:false,nativeProvider:{...provider,backend:'adobe'}}),/合同无效/);
});
test('AI template engine uses injected inventory and composition with strict scans approvals and AI output',async t=>{
 const dir=await temp(t),text=await fs.readFile(path.join(__dirname,'sku-template.test.cjs'),'utf8');
 const fixture=vm.runInNewContext(text.slice(text.indexOf('function fixture('),text.indexOf('\nconst plan='))+';fixture',{mappingRecords:require('../sku-product-copy.cjs').mappingRecords});const f=fixture();
 const source={path:dir+'/source.ai'},template={path:dir+'/template.ai'};await fs.writeFile(source.path,'vector source');await fs.writeFile(template.path,'vector template');source.fingerprint=await hashFile(source.path);template.fingerprint=await hashFile(template.path);f.mapping.source.path=source.path;Object.assign(f.mapping.source,{format:'AI',fingerprint:source.fingerprint,indexProvider:capability()});
 let composed=0;const provider={...capability(),inspectInventory:async input=>{if(input.image)await fs.writeFile(input.image,'synthetic JPEG');return {issues:[],...structuredClone(input.deep?f.scan.templateInventory:f.scan.sourceInventory)};},compose:async input=>{composed++;assert.equal(input.metadata.format,'AI');assert.equal(input.metadata.engine,'vectorcraft');return {format:'AI',plan:input.plan};}};
 const deps={directory:dir+'/engine',readMapping:async()=>f.mapping,prepare:()=>assert.fail('no Adobe prepare'),execute:()=>assert.fail('no Adobe script'),compose:()=>assert.fail('no Photoshop compose')},engine=createProductTemplateEngine({...deps,nativeProvider:provider}),metadata={artboards:f.scan.sourceBoards};
 await assert.rejects(createProductTemplateEngine(deps).inspect({source,mapping:f.mapping,template,metadata}),/PSD\/PSB/);
 const scan=await engine.inspect({source,mapping:f.mapping,template,metadata});f.args.scanId=scan.id;const configured=await engine.configure({source,mapping:f.mapping,template,metadata,args:f.args,records:f.records});assert.equal(configured.plan.outputFormat,'AI');assert.equal(scan.provider.id,provider.id);assert.equal((await engine.validate({source,plan:configured.plan})).plan.outputFormat,'AI');assert.equal((await engine.run({source,plan:configured.plan})).format,'AI');assert.equal(composed,1);
 for(const outputFormat of ['PSD','PSB'])await assert.rejects(engine.configure({source,mapping:f.mapping,template,metadata,args:{...f.args,outputFormat},records:f.records}),/auto\/AI/);
 const changed=structuredClone(configured.plan);changed.productTemplate.requests[0].actions[0].target='forged';await assert.rejects(engine.validate({source,plan:changed}),/不一致/);
 await assert.rejects(createProductTemplateEngine({...deps,nativeProvider:{...provider,id:'other'}}).validate({source,plan:configured.plan}),/损坏/);
 await fs.appendFile(template.path,'changed');await assert.rejects(engine.run({source,plan:configured.plan}),/已变化/);assert.equal(composed,1);
 await assert.rejects(engine.inspect({source:{...source,path:dir+'/source.psd'},mapping:{...f.mapping,source:{...f.mapping.source,path:dir+'/source.psd'}},template,metadata}),/仅支持AI/);
});

test('mapping reads reuse XLSX parsing only, while fresh native index bytes and approval stay authoritative',async t=>{
 const dir=await temp(t),source=dir+'/source.ai',book=dir+'/Products.xlsx';await fs.writeFile(source,'vector');await workbook(book);
 let indices=0,parses=0;const provider={...capability(),readBoardIndex:async()=>{indices++;return {format:'AI',width:100,height:100,boards:[{id:1,name:'N9 White',box:[0,0,100,100]}]};}},store=createProductMappings(()=>dir+'/maps',{nativeProvider:provider,parseWorkbook:bytes=>{parses++;return require('../translation-workbook.cjs').readTranslationWorkbook(bytes);}});
 const r=await store.analyze({source,workbook:book,selection:{sheet:'Products',fields:[{key:'price',column:'C'}]}}),row=r.report.rows[0].id;
 await store.approve({id:r.id,identityDigest:r.report.identityDigest,choices:[{boardId:1,rowId:row,action:'use',reason:'User approved'}]});
 const a=await store.read(r.id);a.report.rows[0].name='MUTATED RETURN';assert.notEqual((await store.read(r.id)).report.rows[0].name,'MUTATED RETURN');
 assert.equal(indices,4);assert.equal(parses,1);
 const file=dir+'/maps/'+r.id+'.json',record=await fs.readFile(file,'utf8'),tampered=JSON.parse(record);tampered.approved.approvalDigest='invalid';await fs.writeFile(file,JSON.stringify(tampered));await assert.rejects(store.read(r.id),/确认记录/);await fs.writeFile(file,record);
 const original=await fs.readFile(book);await fs.appendFile(book,'drift');await assert.rejects(store.read(r.id),/已变化/);await fs.writeFile(book,original);assert.equal((await store.read(r.id)).approved.approvalDigest,a.approved.approvalDigest);assert.equal(parses,1);
 await fs.appendFile(source,'drift');await assert.rejects(store.read(r.id),/已变化/);
});
test('failed workbook parsing is not reused on retry',async t=>{
 const dir=await temp(t),source=dir+'/source.ai',book=dir+'/Products.xlsx';await fs.writeFile(source,'vector');await workbook(book);let parses=0;
 const provider={...capability(),readBoardIndex:async()=>({format:'AI',width:100,height:100,boards:[{id:1,name:'N9 White',box:[0,0,100,100]}]})},store=createProductMappings(()=>dir+'/maps',{nativeProvider:provider,parseWorkbook:bytes=>{if(++parses===1)throw Error('parser failed');return require('../translation-workbook.cjs').readTranslationWorkbook(bytes);}}),args={source,workbook:book,selection:{sheet:'Products',fields:[{key:'price',column:'C'}]}};
 await assert.rejects(store.analyze(args),/parser failed/);await store.analyze(args);assert.equal(parses,2);
});
