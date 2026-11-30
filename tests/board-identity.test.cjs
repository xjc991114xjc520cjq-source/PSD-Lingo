const {test}=require('node:test'),assert=require('node:assert/strict');
const {boardGroups,planAiFile}=require('../design-layout-planner.cjs');
const {boardFields,selectBoard,expandBoardTargetIds}=require('../board-identity.cjs');
const {deliveryBoardsFor,auditDesignFile}=require('../design-document-audit.cjs');
const fixture=()=>{const layers=[{id:11,recordId:'a',name:'Title A',boardId:1,boardNames:['Same'],boardBox:[0,0,160,100],box:[10,10,100,20],size:12,font:'Arial'},{id:22,recordId:'b',name:'Title B',boardId:2,boardNames:['Same'],boardBox:[210,30,120,80],box:[220,40,100,20],size:12,font:'Arial'}];return {file:{width:330,height:110,layers,containers:[]},records:[{id:'a',target:'One'},{id:'b',target:'Two'}]};};
const passed=()=>({checks:require('../services/design-page-audit.cjs').checks.map(id=>({id,verdict:'pass',evidence:'Fixture image inspected',layerKeys:[]})),designChecks:require('../services/design-composition.cjs').dimensions.map(id=>({id,verdict:'accept',evidence:'Fixture inspected'})),skillReviews:require('../services/design-plugins/manifest.json').skills.map(s=>({id:s.id,verdict:['design-critique','graphic-judgment'].includes(s.id)?'accept':'not-applicable',evidence:'Fixture inspected'}))});
test('same-name boards retain distinct stable IDs, sizes and positions independent of layer ordering',()=>{
 const {file,records}=fixture(),before=JSON.stringify(file),a=boardGroups(file,file.layers),b=boardGroups({...file,layers:[...file.layers].reverse()},[...file.layers].reverse());
 assert.equal(a.length,2);assert.deepEqual(a.map(g=>g.ids),[[11],[22]]);assert.deepEqual(a.map(g=>g.crop),file.layers.map(l=>l.boardBox));assert.deepEqual(a.map(g=>g.boardKey).sort(),b.map(g=>g.boardKey).sort());assert.equal(new Set(deliveryBoardsFor(file,records).map(g=>g.boardKey)).size,2);assert.equal(JSON.stringify(file),before);
 assert.deepEqual(expandBoardTargetIds(file,[file.layers[1]]),[22]);assert.deepEqual(boardGroups(file,[file.layers[1]])[0].ids,[22]);
});
test('box identity separates ID-less Illustrator boards; legacy unique-name selection remains available',()=>{
 const {file,records}=fixture();for(const l of file.layers)delete l.boardId;const boards=deliveryBoardsFor(file,records);assert.equal(boards.length,2);assert.notEqual(boards[0].boardKey,boards[1].boardKey);assert.equal(selectBoard(boards,{boardName:'Same',crop:[220,40,20,10]}),boards[1]);assert.throws(()=>selectBoard(boards,{boardName:'Same'}),/不唯一/);
 file.layers[1].boardNames=['Other'];assert.equal(selectBoard(deliveryBoardsFor(file,records),{boardName:'Other'}).name,'Other');
});
test('same-sized overlapping boards use IDs and ambiguous crop/name cannot choose first',()=>{
 const {file}=fixture();file.layers[1].boardBox=[...file.layers[0].boardBox];const boards=boardGroups(file,file.layers);assert.equal(boards.length,2);assert.equal(selectBoard(boards,{boardId:2}).boardId,2);assert.throws(()=>selectBoard(boards,{boardName:'Same',crop:[10,10,20,10]}),/不唯一/);assert.deepEqual(expandBoardTargetIds(file,[file.layers[0]]),[11]);
});
test('final audit contexts, template references and image routes belong to each actual board',async()=>{
 const {file,records}=fixture();file.composedBoards=file.layers.map(l=>({id:l.boardId,name:'Same',box:l.boardBox,sourceBoardId:l.boardId+100,templateSource:{marker:l.boardId},giftVisualReferences:[l.boardId]}));file.templateCopy={records:file.layers.map(l=>({id:l.recordId,target:'T'+l.boardId,context:{boardId:l.boardId+100,boardName:'Same'}})),decisions:{boards:file.layers.map(l=>({boardId:l.boardId+100}))}};
 const seen=[],images=[];const result=await auditDesignFile({file,records,requireDelivery:true,buildRequest:({file:f})=>({layers:f.layers.map(l=>({layerKey:String(l.id),box:l.box,sourceBox:l.box})),containers:[]}),getVisual:async q=>{images.push(q);return [{stage:'current',crop:q.crop,origin:'exported-jpeg',deliveryEvidence:{reopened:true,boardKey:q.boardKey}}];},call:async(_name,r)=>{seen.push(r);return {audit:passed()};}});
 assert.equal(result.passed,true);assert.equal(result.boards.length,2);for(let i=0;i<2;i++){assert.equal(seen[i].layers.length,1);assert.equal(seen[i].layers[0].layerKey,String(file.layers[i].id));assert.equal(seen[i].activeBoard.boardId,i+1);assert.equal(images[i].boardKey,'id:'+(i+1));assert.equal(seen[i].copyReferences.length,1);assert.equal(seen[i].copyReferences[0].id,records[i].id);assert.equal(seen[i].nativeTemplateReplacement.templateSource.marker,i+1);assert.deepEqual(seen[i].giftVisualReferences,[i+1]);assert.equal(result.boards[i].boardKey,images[i].boardKey);}
});
test('hide-only and composed-only changes do not disappear behind a same-name bound board',()=>{
 const {file,records}=fixture();file.layers.pop();file.artworkObjects=[{objectId:'o',sourceIdentity:'s',boardId:2,boardNames:['Same'],boardBox:[210,30,120,80],box:[220,40,20,20]}];file.artworkHides=[{objectId:'o',sourceIdentity:'s'}];assert.equal(deliveryBoardsFor(file,records).length,2);
 delete file.artworkHides;file.composedBoards=[{id:2,name:'Same',box:[210,30,120,80]}];assert.equal(deliveryBoardsFor(file,records).length,2);
});
test('both native delivery validators accept duplicate labels but reject repeated board identities',()=>{
 const {file,records}=fixture(),boards=deliveryBoardsFor(file,records);for(const format of ['illustrator','photoshop']){const api=require('../'+format+'-delivery.cjs');api.validateBoards(boards);assert.throws(()=>api.validateBoards([boards[0],boards[0]]));api.validateBoards([{name:'Legacy',crop:[0,0,10,10]}]);}
});
test('single-board design repair does not expand to another same-name board',async()=>{
 const {file,records}=fixture(),requests=[];await planAiFile({file,records,targetIds:expandBoardTargetIds(file,[file.layers[1]]),getVisual:async()=>[{stage:'current',quality:'native-background',dataURL:'fixture'}],call:async(_n,r)=>{requests.push(r);return {proposals:[]};}});assert.ok(requests.length);for(const r of requests){assert.deepEqual(r.selectedLayerKeys,['22']);assert.equal(r.activeBoard.boardKey,'id:2');assert.deepEqual(r.layers.map(l=>l.layerKey),['22']);}
});
test('native JPEG scripts retain board identity on their actual per-board receipts',()=>{
 const vm=require('node:vm'),{file,records}=fixture(),boards=deliveryBoardsFor(file,records),files=new Map();
 function File(p){if(files.has(p))return files.get(p);this.fsName=p;this.name=p.split("/").pop();this.parent={fsName:p.includes("/")?p.slice(0,p.lastIndexOf("/")):"."};this.exists=false;this.length=0;files.set(p,this);}
 File.prototype.rename=function(name){const target=new File(this.parent.fsName+'/'+name);if(target.exists)return false;target.exists=this.exists;target.length=this.length;this.exists=false;this.length=0;return true;};
 function Folder(p){this.fsName=p;this.exists=true;this.create=()=>true;}
 const save=f=>{f.exists=true;f.length=100;};
 const ai={rect:()=>[0,110,330,0],File,Folder,ExportOptionsJPEG:function(){},ExportType:{JPEG:1}},a={artboards:[{name:'Same',artboardRect:[0,110,160,10]},{name:'Same',artboardRect:[210,80,330,0]}],exportFile:save};a.artboards.setActiveArtboardIndex=i=>{a.selected=i;};vm.createContext(ai);vm.runInContext(require('../illustrator-delivery.cjs').nativeDelivery,ai);const ar=ai.deliveryJpegs(a,boards,'fixture.ai');assert.deepEqual(Array.from(ar.boards,b=>b.boardKey),['id:1','id:2']);assert.deepEqual(Array.from(ar.boards,b=>b.index),[0,1]);
 const proof={crop(){},saveAs:save,close(){}},flat={flatten(){},mode:1,bitsPerChannel:8,duplicate:()=>proof,close(){}},ps={File,Folder,app:{},DocumentMode:{RGB:1},BitsPerChannelType:{EIGHT:8},UnitValue:function(n){return n;},JPEGSaveOptions:function(){},Extension:{LOWERCASE:1},SaveOptions:{DONOTSAVECHANGES:1},ResampleMethod:{BICUBIC:1}};vm.createContext(ps);vm.runInContext(require('../photoshop-delivery.cjs').nativeDelivery,ps);const pr=ps.psDeliveryJpegs({duplicate:()=>flat},boards,new File('fixture.psd'));assert.deepEqual(Array.from(pr.boards,b=>b.boardKey),['id:1','id:2']);assert.deepEqual(Array.from(pr.boards,b=>b.boardId),[1,2]);
});
