const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {duplicateFixture}=require('./helpers/product-copy-fixture.cjs');
const {validateArtboardPlan,makeArtboardPlan,renameArtboardPlan}=require('../photoshop-artboard-plan.cjs');
const {plannedBoardForResult}=require('../services/artboard-result-identity.cjs');
const {selectBoard}=require('../board-identity.cjs');
const {deliveryBoardsFor}=require('../design-document-audit.cjs');
test('in-place duplicate product names preserve both native identities while compose and rename reject duplicate new names',()=>{
 const f=duplicateFixture(),plan=f.file.artboardPlan,boards=validateArtboardPlan(plan,f.file);
 assert.deepEqual(boards.map(b=>b.name),['Same','Same']);assert.deepEqual(boards.map(b=>b.templateId),[2,5]);assert.deepEqual(boards.map(b=>b.box),f.metadata.artboards.map(b=>b.box));
 assert.throws(()=>makeArtboardPlan(f.file,{boards:plan.boards.map(b=>({...b,changes:[]}))},f.records),/重复/);
 assert.throws(()=>renameArtboardPlan(f.file,{names:[{boardId:2,name:'New'},{boardId:5,name:'New'}]}),/重复/);
 assert.throws(()=>validateArtboardPlan({...plan,boards:[plan.boards[0],plan.boards[0]]},f.file),/完整保留/);
 const delivery=boards.map(b=>({name:b.name,id:b.templateId,boardId:b.templateId,box:b.box,crop:b.box}));
 const requested=deliveryBoardsFor({...f.file,composedBoards:delivery},[]);assert.equal(requested.length,2);assert.deepEqual(requested.map(b=>b.boardKey),['id:2','id:5']);
 assert.equal(selectBoard(delivery,{boardKey:'id:5'}).crop[0],310);assert.throws(()=>selectBoard(delivery,{boardName:'Same'}),/不唯一/);
 for(const [i,b]of boards.entries())assert.equal(plannedBoardForResult(boards,{planIndex:i,sourceBoardId:b.templateId,name:b.name,box:b.box}),b);
 assert.throws(()=>plannedBoardForResult(boards,{planIndex:0,sourceBoardId:5,name:'Same',box:boards[1].box}),/不符/);
 assert.equal(plannedBoardForResult(boards,{sourceBoardId:5,name:'Same',box:boards[1].box}),boards[1]);
});
test('native reopen resolves same-name boards by ID and checked geometry across reordered or renumbered catalogs',()=>{
 const ctx={near:(a,b)=>JSON.stringify(a)===JSON.stringify(b),rect:l=>l.box};vm.createContext(ctx);vm.runInContext(require('../services/native-board-identity.cjs').native,ctx);
 const a={typename:'LayerSet',id:2,name:'Same',box:[0,0,100,80]},b={typename:'LayerSet',id:5,name:'Same',box:[120,0,80,100]},d={layers:[b,a]};
 assert.equal(ctx.findBoardRecord(d,b),b);assert.equal(ctx.findBoardRecord(d,a),a);
 assert.equal(ctx.findBoardRecord({layers:[{...b,id:55},{...a,id:22}]},b).id,55);
 assert.throws(()=>ctx.findBoardRecord(d,{...b,box:a.box}),/不符/);
 assert.throws(()=>ctx.findBoardRecord({layers:[{...a,id:21},{...a,id:22}]},{...a,id:999}),/不唯一/);
});
test('template donor lookup shares reopen identity validation and does not select the first duplicate name',()=>{
 const a={typename:'LayerSet',id:2,name:'Same',box:[0,0,100,80]},b={typename:'LayerSet',id:5,name:'Same',box:[120,0,80,100]},destination={id:9,typename:'Document'};let copied;
 for(const l of [a,b])l.duplicate=()=>{copied=l.id;return {parent:destination,box:l.box}};
 const donor={saved:true,layers:[a,b]},ctx={File:function(){},app:{open:()=>donor},tplDocs:()=>[donor],tplKnown:()=>true,rect:l=>l.box,near:(a,b)=>JSON.stringify(a)===JSON.stringify(b),ElementPlacement:{PLACEBEFORE:1},checkpoint(){}};
 vm.createContext(ctx);vm.runInContext(require('../services/template-board-reuse-native.cjs').native,ctx);
 ctx.reuseBoard(destination,{remove(){}},{name:'Same',box:b.box},{output:'cached',nativeRecord:{id:5}},[]);assert.equal(copied,5);
});

test('representative preview and remaining work distinguish identical product names by source identity',async()=>{
 const boards=[2,5,8].map((id,i)=>({name:'Same',templateId:id,mode:'duplicate',box:[i*110,0,100,100],changes:[]}));
 const plan={operation:'edit',boards,productTemplate:{templates:[{templateFileId:'one',scanId:'s',template:{path:'template'}}],requests:boards.map(b=>({boardId:b.templateId,templateFileId:'one',scanId:'s',actions:[]}))}};
 let selected;
 const operate=require('../services/agent-artboards.cjs').createArtboardOperations({directory:()=>'.',visual:async(_entry,q)=>({boardId:q.boardId}),run:async({prepared,previewBoardIds})=>{if(prepared)return prepared;selected=previewBoardIds;return {partial:true,boards:boards.filter(b=>previewBoardIds.includes(b.templateId)).map(b=>({...b,id:100+b.templateId,sourceBoardId:b.templateId,boardId:100+b.templateId})),boardReuse:previewBoardIds.map(boardId=>({boardId,key:String(boardId)}))};}});
 const input={action:'preview',source:{path:'source',fingerprint:'unchanged'},plan,artboards:boards.map(b=>({id:b.templateId,box:b.box}))};
 const first=await operate(input,{id:'same-products'});assert.deepEqual(selected,[2]);assert.equal(first.boards.length,1);assert.equal(first.remainingBoards.length,2);assert.equal(first.visuals[0].boardId,102);
 const second=await operate({...input,boardKey:'id:5',boardId:5},{id:'same-products'});assert.deepEqual(selected,[5]);assert.equal(second.visuals[0].boardId,105);
 const returnedKey=await operate({...input,boardScope:'output',boardKey:'id:105',boardId:105},{id:'same-products'});assert.equal(returnedKey.visuals[0].boardId,105);
 assert.throws(()=>require('../services/agent-artboards.cjs').selectPreviewBoards({boards:boards.map(b=>({...b,id:b.templateId}))},{boardName:'Same'}),/不唯一/);
});
