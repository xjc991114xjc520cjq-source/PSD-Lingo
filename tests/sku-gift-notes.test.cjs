const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {productRows,matchProducts,confirmMapping}=require('../sku-product-matching.cjs');
const {giftAction,giftNotes}=require('../sku-gifts.cjs');
const {joinGiftRows}=require('../services/sku-template-gift-source.cjs');
const book={sheets:[{name:'Now',cells:[{row:2,column:1,value:'Keyboard A'},{row:2,column:2,value:'001'},{row:2,column:3,value:'199'},{row:2,column:5,value:'Cap 价值79元'},{row:2,column:6,value:'Ships separately'},{row:3,column:1,value:'Keyboard B'},{row:3,column:2,value:'002'},{row:3,column:3,value:'99'},{row:3,column:5,value:'Cap 价值79元'}]}]};
const selection={sheet:'Now',fields:[{key:'price',role:'price',column:'C'},{key:'Gift',role:'gift',column:'E',noteColumn:'F'}]};
test('approved row notes retain exact source, stay optional and never leak to next product',()=>{
 const rows=productRows(book,selection),report=matchProducts([{id:1,name:'Keyboard A'},{id:2,name:'Keyboard B'}],rows,{});
 const approval=confirmMapping(report,{identityDigest:report.identityDigest,choices:rows.map((r,i)=>({boardId:i+1,rowId:r.id,action:'use',reason:'exact'}))});
 assert.equal(approval.boards[0].fields[1].note.cell,'F2');assert.equal(approval.boards[0].fields[1].note.value,'Ships separately');assert.equal(approval.boards[1].fields[1].note.state,'missing');
 const plain=productRows(book,{...selection,fields:selection.fields.map(f=>{const {noteColumn,...r}=f;return r;})});assert.equal(plain[0].fields[1].note,undefined);
 assert.throws(()=>productRows(book,{...selection,fields:[{key:'price',role:'price',column:'C',noteColumn:'F'}]}),/只可关联赠品/);
 const invalid=structuredClone(book);invalid.sheets[0].cells.find(c=>c.column===6).cellError='#REF!';assert.throws(()=>productRows(invalid,selection),/单元格出错/);
});
test('multi gift notes require exact current gift ownership, blanks never inherit template copy',()=>{
 const gifts=[{name:'Cap'},{name:'Mat'}],note={value:'Later delivery',state:'value',cell:'F2'};
 assert.throws(()=>giftNotes(gifts,{note}),/多个赠品/);assert.throws(()=>giftNotes(gifts,{note},'Old Cap'),/不在本产品/);
 const r=giftNotes(gifts,{note:{...note,giftName:'Cap'}});assert.equal(r[0].note.value,note.value);assert.equal(r[1].note,undefined);assert.equal(gifts[0].note,undefined);
 for(const state of ['missing','placeholder'])assert.equal(giftNotes(gifts,{note:{...note,state}}),gifts);
 assert.throws(()=>giftNotes([],{note}),/没有赠品/);
});
test('same-product supplemental notes cannot silently collapse conflicts even if gift cells match',()=>{
 const mapping={approved:{boards:[{action:'use',code:'001',fields:[]}]}},config={field:'Gift',sheet:'Now',workbook:{fingerprint:'source'}};
 const rows=productRows(book,selection),giftRows=rows.map(r=>({...r,fields:[r.fields[1]]})),joined=joinGiftRows(mapping,giftRows,config);
 assert.equal(joined.approved.boards[0].fields[0].note.cell,'F2');assert.equal(joined.approved.boards[0].fields[0].sourceWorkbookFingerprint,'source');
 const duplicate=structuredClone(giftRows[0]);duplicate.fields[0].note.value='Different';assert.throws(()=>joinGiftRows(mapping,[giftRows[0],duplicate],config),/冲突/);
});
function fixture(note='Caption'){
 const obj=(id,kind,original)=>({id,kind,original,steps:[{path:id.split('.').map(Number)}],nativePath:id.split('.').map(Number)});
 const objects=[obj('0','group'),obj('0.0','group'),obj('0.0.0','text','Cap 价值79元'),obj('0.0.1','text','Template note'),obj('0.0.2','pixel'),obj('0.1','text','99')];
 return {objects,config:{field:'Gift',containerId:'0.0',textObjectId:'0.0.0',textParts:[{token:'name',sourceStart:0},{text:' 价值',sourceStart:3},{token:'value',sourceStart:6},{text:'元',sourceStart:8}],contentObjectIds:['0.0.0','0.0.2'],imageNote:{textObjectId:'0.0.1',gap:3},frame:[0,0,400,100],imageFrame:[.5,0,.5,1],textFrame:[0,0,.5,1]},catalog:{assets:[{name:'Cap',fingerprint:'img'}]},approved:{fields:[{key:'Gift',role:'gift',value:'Cap 价值79元',state:'value',note:{value:note,state:note?'value':'missing',cell:'F2'}}]},priceFields:[{objectIds:['0.1']}]};
}
test('caption action is mandatory only for actual approved note and removes sample note on blank rows',()=>{
 const f=fixture(),a=giftAction(f);assert.equal(a.gifts[0].note.value,'Caption');assert.deepEqual(a.imageNote.path,[0,0,1]);assert.ok(a.contentPaths.some(p=>p.join('.')==='0.0.1'));assert.equal(a.reference.gifts[0].note.cell,'F2');
 delete f.config.imageNote;assert.throws(()=>giftAction(f),/说明小字原型/);
 const empty=giftAction(fixture(''));assert.equal(empty.gifts[0].note,undefined);assert.ok(empty.contentPaths.some(p=>p.join('.')==='0.0.1'));
 const bad=fixture();bad.config.imageNote.textObjectId='0.1';assert.throws(()=>giftAction(bad),/独立文字原型/);
});
test('visible image-caption stack fits across sizes while keeping caption size and nonnegative spacing',()=>{
 const c=vm.createContext({});vm.runInContext(require('../sku-gift-native.cjs').giftNative,c);
 for(const scale of [1,2,3]){const p=c.giftNoteGeometry([100,50,160*scale,60*scale],[0,0,170*scale,10*scale],180*scale,70*scale,5*scale);assert.ok(p.scale<1);assert.equal(p.width,170*scale);assert.equal(p.height,70*scale);}
 assert.throws(()=>c.giftNoteGeometry([0,0,100,50],[0,0,200,10],100,80,4),/说明放不下/);
});
test('prepared template remaps note paths only in the root document, not nested smart objects',()=>{
 const c=vm.createContext({});vm.runInContext(require('../sku-template-native.cjs').placementNative,c);
 const result=vm.runInContext("tplRemapActions([{steps:[{path:[5,1]}],imageNote:{path:[5,2]}},{steps:[{path:[5,0]},{path:[3]}],imageNote:{path:[4,2]}}],[5])",c);
 assert.equal(JSON.stringify(result[0].imageNote.path),'[0,2]');assert.equal(JSON.stringify(result[1].imageNote.path),'[4,2]');
});
const explicitStyle=()=>({font:'ArialMT',size:10,color:'#123456',alignment:'center',leading:12,tracking:5,box:[0,0,400,100]});
test('missing same-group prototype can use explicit current-template caption style without changing approved copy',()=>{
 const f=fixture();f.objects=f.objects.filter(o=>o.id!=='0.0.1');f.config.imageNote={create:explicitStyle(),gap:3};const before=structuredClone(f),a=giftAction(f);assert.deepEqual(a.imageNote,{create:explicitStyle(),original:'',gap:3});assert.equal(a.gifts[0].note.value,'Caption');assert.equal(a.gifts[0].note.cell,'F2');assert.deepEqual(f,before);assert.ok(!a.contentPaths.some(p=>p.join('.')==='0.0.1'));
 const empty=fixture('');empty.config.imageNote={create:explicitStyle(),gap:3};assert.equal(giftAction(empty).gifts[0].note,undefined);
 for(const patch of [{font:''},{size:0},{color:'white'},{alignment:'left'},{leading:undefined},{tracking:undefined},{box:[390,0,30,10]},{weight:'Bold'}]){const bad=fixture();bad.config.imageNote={create:{...explicitStyle(),...patch},gap:3};assert.throws(()=>giftAction(bad),/新增说明/);}
 for(const note of [{create:explicitStyle()},{create:explicitStyle(),gap:-1},{create:explicitStyle(),textObjectId:'0.0.1',gap:3},{create:explicitStyle(),gap:3,target:'Invented copy'}]){const bad=fixture();bad.config.imageNote=note;assert.throws(()=>giftAction(bad));}
});
test('retained sibling small-text donor resolves native path without entering replacement cleanup, including nested document identity',()=>{
 const f=fixture(),donor={id:'0.2',kind:'text',original:'Small donor',nativePath:[0,2],steps:[{path:[0,2]}],visible:true};f.objects.push(donor);f.config.imageNote={createFrom:{textObjectId:donor.id,reason:'Existing independent small caption matches the approved design'},gap:4};const a=giftAction(f);assert.deepEqual(a.imageNote,{path:[0,2],createFrom:true,original:'Small donor',reason:f.config.imageNote.createFrom.reason,gap:4});assert.ok(!a.contentPaths.some(p=>p.join('.')==='0.2'));
 const nested=structuredClone(f);for(const o of nested.objects)o.steps.unshift({path:[3],name:'Embedded'});assert.deepEqual(giftAction(nested).imageNote.path,[0,2]);nested.objects.at(-1).steps[0].path=[9];assert.throws(()=>giftAction(nested),/同一模板子文档/);
 for(const id of ['0.0.0','0.1','0.0.1','missing']){const bad=structuredClone(f);bad.config.imageNote.createFrom.textObjectId=id;assert.throws(()=>giftAction(bad));}
 const bad=structuredClone(f);delete bad.config.imageNote.createFrom.reason;assert.throws(()=>giftAction(bad),/视觉依据/);
});
test('prepared explicit creation and outside-group donor remap preserve nested coordinate contract',()=>{
 const c=vm.createContext({});vm.runInContext(require('../sku-template-native.cjs').placementNative,c);const input=[{steps:[{path:[5,1]}],imageNote:{create:explicitStyle(),gap:3}},{steps:[{path:[5,1]}],imageNote:{path:[5,2],createFrom:true,original:'Small'}},{steps:[{path:[5,0]},{path:[3]}],imageNote:{path:[4,2],createFrom:true}}];const value=vm.runInContext('tplRemapActions('+JSON.stringify(input)+',[5])',c);assert.deepEqual(JSON.parse(JSON.stringify(value[0].imageNote.create)),explicitStyle());assert.equal(JSON.stringify(value[1].imageNote.path),'[0,2]');assert.equal(JSON.stringify(value[2].imageNote.path),'[4,2]');
});
test('generated Adobe caption creation applies exact pixels at non72 dpi, font style, no faux flags and target group ownership',()=>{
 const layers=[],unit=(n,u)=>({value:n,as:other=>{assert.equal(other,u);return n;}}),c=vm.createContext({app:{fonts:{getByName:font=>({postScriptName:font})}},LayerKind:{TEXT:'text'},TextType:{POINTTEXT:'point'},Justification:{CENTER:'center'},UnitValue:unit,SolidColor:function(){this.rgb={};},giftPlaceIn:(d,l,p)=>assert.equal(l.parent,p)});vm.runInContext(require('../sku-gift-native.cjs').giftNative,c); // real ownership helper replaces the test helper
 const parent={id:12,artLayers:{add(){const l={parent,textItem:{}};layers.push(l);return l;}}},doc={resolution:300};const l=c.giftCreateCaption(doc,parent,explicitStyle(),'Separate shipping');assert.equal(layers.length,1);assert.equal(l.parent,parent);assert.equal(l.textItem.contents,'Separate shipping');assert.equal(l.textItem.size.value,2.4);assert.equal(l.textItem.leading.value,2.88);assert.equal(l.textItem.tracking,5);assert.equal(l.textItem.color.rgb.hexValue,'123456');assert.equal(l.textItem.fauxBold,false);assert.equal(l.textItem.fauxItalic,false);assert.equal(l.textItem.position[0].value,200);
 c.app.fonts.getByName=()=>({postScriptName:'FallbackFont'});assert.throws(()=>c.giftCreateCaption(doc,parent,explicitStyle(),'Caption'),/款式不存在/);assert.equal(layers.length,1);
});
test('blank note creates no temporary caption; final glyph verification uses image alignment and explicit local region',()=>{
 const c=vm.createContext({bounds:o=>o.box});vm.runInContext(require('../sku-gift-native.cjs').giftNative,c);const image={box:[200,10,80,40]},p={noteGap:3,action:{frame:[0,0,400,100]},createdNotes:[{image,text:{box:[210,53,60,10]},box:[200,50,80,30]}]};assert.equal(c.giftAttachNote(null,null,null,image,{},0,0).unit,image);c.giftVerifyCaptions(p);p.createdNotes[0].text.box[0]=220;assert.throws(()=>c.giftVerifyCaptions(p),/视觉对齐/);p.createdNotes[0].text.box=[190,53,100,10];assert.throws(()=>c.giftVerifyCaptions(p),/批准局部区域/);
});

test('Adobe caption approval region follows approved reading translation without expanding or mutating the region',()=>{
 const c=vm.createContext({bounds:o=>o.box});vm.runInContext(require('../sku-gift-native.cjs').giftNative,c);
 for(const offset of [[0,0],[100,40],[-30,-20]]){
  const box=[200,50,80,30],p={noteGap:3,action:{frame:[0,0,400,100],readingOffset:offset},createdNotes:[{image:{box:[200+offset[0],10+offset[1],80,40]},text:{box:[210+offset[0],53+offset[1],60,10]},box}]};
  c.giftVerifyCaptions(p);assert.deepEqual(box,[200,50,80,30]);
  // Still centered under the image, but wider than the approved note region.
  p.createdNotes[0].text.box=[190+offset[0],53+offset[1],100,10];assert.throws(()=>c.giftVerifyCaptions(p),/批准局部区域/);
  p.createdNotes[0].text.box=[210+offset[0],53+offset[1],60,10];p.createdNotes[0].image.box[0]+=2;assert.throws(()=>c.giftVerifyCaptions(p),/视觉对齐/);
 }
});

test('Adobe approved removal closure uses layer identity, not shared smart-object contents or instance totals',()=>{
 const c=vm.createContext({});vm.runInContext(require('../sku-template-native.cjs').templateNative,c);
 const parent={layers:[]},shared={id:'same-embedded-content',instances:2},main={id:1,parent,grouped:false,smartContents:shared},old={id:2,parent,grouped:false,smartContents:shared},clipped={id:3,parent,grouped:true};parent.layers=[clipped,old,main];
 const removal=c.tplRemovalClosure([old]);assert.deepEqual(Array.from(removal,l=>l.id),[3,2]);assert.equal(removal.includes(main),false);assert.equal(main.smartContents,shared);assert.equal(shared.instances,2);
});
