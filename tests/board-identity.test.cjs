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

test('explicit canvas key survives created-only and ordinary mixed text delivery groups',()=>{
 const {createTextLayer}=require('../native-text-objects.cjs'),records=[{id:'r',target:'Approved'}],file={format:'PSD',width:300,height:100,layers:[],artboards:[]},added=createTextLayer(file,{recordIds:['r'],reason:'Approved caption',box:[10,10,80,20],style:{font:'ArialMT',size:12,color:'#112233',alignment:'left'}},records);file.layers.push(added);
 const before=JSON.stringify(file),only=deliveryBoardsFor(file,records);assert.equal(only.length,1);assert.equal(only[0].boardKey,'canvas');assert.equal(only[0].boardId,undefined);assert.deepEqual(only[0].crop,[0,0,300,100]);assert.equal(JSON.stringify(file),before);
 for(const metadata of [{},{boardNames:['画布'],boardBox:[0,0,300,100]},{boardKey:'canvas',boardNames:['画布'],boardBox:[0,0,300,100]}]){const ordinary={id:5,name:'Old',recordId:'r',box:[100,20,80,20],...metadata},mixed={...file,layers:[ordinary,added]},groups=boardGroups(mixed,mixed.layers);assert.equal(groups.length,1);assert.equal(groups[0].boardKey,'canvas');assert.deepEqual(groups[0].ids,[5,-1]);assert.equal(deliveryBoardsFor(mixed,records)[0].boardKey,'canvas');assert.deepEqual(boardGroups({...mixed,layers:[added,ordinary]},[added,ordinary])[0].crop,[0,0,300,100]);}
});
test('explicit keys reject conflicting source names, ranges and IDs and never absorb native-board unknowns as canvas',()=>{
 const a={id:-1,boardKey:'canvas',boardNames:['画布'],boardBox:[0,0,300,100],box:[10,10,80,20]},file={format:'PSD',width:300,height:100,layers:[a]};
 for(const patch of [{boardNames:['Other']},{boardBox:[0,0,200,100]},{boardId:2}]){const first=patch.boardId?{...a,boardId:1}:a,second={...a,id:2,...patch};assert.throws(()=>boardGroups({...file,layers:[first,second]},[first,second]),/不一致/);}
 const unknown={id:3,box:[20,20,50,20]};assert.deepEqual(boardGroups({...file,artboards:[{id:9,name:'real',box:[0,0,300,100]}],layers:[a,unknown]},[a,unknown]),[]);
 const native={...a,id:8,boardKey:'id:8',boardId:8,boardNames:['Real']};assert.equal(boardGroups({...file,layers:[native]},[native])[0].boardKey,'id:8');
});

test('canvas creation and hidden-only targets keep the same key through final-image routing and audit',async()=>{
 const records=[{id:'r',target:'Approved'}],added={id:-1,recordId:'r',boardKey:'canvas',boardNames:['画布'],boardBox:[0,0,300,100],box:[10,10,80,20],nativeCreation:{boardKey:'canvas',boardName:'画布',boardBox:[0,0,300,100],color:'#123456'},copyAdjustment:{recordIds:['r']}},ordinary={id:5,recordId:'r',box:[100,20,80,20]},file={format:'PSD',width:300,height:100,layers:[ordinary,added]},images=[],requests=[];
 const result=await auditDesignFile({file,records,requireDelivery:true,buildRequest:({file:f})=>({layers:f.layers.map(l=>({layerKey:String(l.id),box:l.box,sourceBox:l.box})),containers:[]}),getVisual:async q=>{images.push(q);return [{stage:'current',crop:q.crop,origin:'exported-jpeg',deliveryEvidence:{reopened:true,boardKey:q.boardKey}}];},call:async(_n,r)=>{requests.push(r);return {audit:passed()};}});
 assert.equal(result.passed,true);assert.equal(images.length,1);assert.equal(images[0].boardKey,'canvas');assert.equal(requests[0].finalDelivery.boardKey,'canvas');assert.equal(requests[0].layers.length,2);assert.equal(result.boards[0].boardKey,'canvas');
 const object={objectId:'o',sourceIdentity:'source',boardKey:'canvas',boardNames:['画布'],boardBox:[0,0,300,100],box:[10,10,20,20]},hidden={...file,layers:[],artworkObjects:[object],artworkHides:[{objectId:'o',sourceIdentity:'source'}]};assert.equal(deliveryBoardsFor(hidden,[])[0].boardKey,'canvas');
});
