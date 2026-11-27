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
