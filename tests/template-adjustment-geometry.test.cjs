const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {templateNative,placementNative}=require('../sku-template-native.cjs');
const {hasExactGeometry}=require('../sku-template-object-geometry.cjs');
function nativeFixture(){
 const c=vm.createContext({LayerKind:{SMARTOBJECT:'smart',TEXT:'text',CURVES:'LayerKind.CURVES',HUESATURATION:'LayerKind.HUESATURATION'},enc:JSON.stringify});
 vm.runInContext(templateNative+placementNative,c);
 c.sid=s=>s;c.desc=l=>({hasKey:k=>k in (l.values||{}),getInteger:k=>l.values[k],getObjectValue:k=>l.values[k]});c.objectValue=(d,k)=>JSON.parse(JSON.stringify(d.getObjectValue(k)));c.objectData=v=>v;c.fontsFor=()=>['FixtureFont'];
 c.boardFor=l=>l.board||null;c.bounds=l=>{if(l.noBounds)throw Error('no independent pixel bounds');return l.box;};
 const doc={id:1,typename:'Document',width:{as:()=>600},height:{as:()=>500},layers:[]};c.app={activeDocument:doc,documents:[doc]};
 const adjustment=(kind='LayerKind.CURVES')=>({id:2,name:'effect',typename:'ArtLayer',kind,visible:true,grouped:true,noBounds:true,values:{adjustment:[{type:kind,curve:[0,40,200,255]}],userMaskEnabled:true,userMaskDensity:85,opacity:80}});
 return {c,doc,adjustment};
}
for(const kind of ['LayerKind.CURVES','LayerKind.HUESATURATION'])test(kind+' scans without pixel bounds and keeps following text effects and clipping',()=>{
 const {c,doc,adjustment}=nativeFixture(),effect=adjustment(kind),text={id:3,name:'price',typename:'ArtLayer',kind:'text',visible:true,box:[20,30,60,25],textItem:{contents:'159'},values:{textKey:{textStyleRange:[]}}};doc.layers=[effect,text];
 const result=c.tplScan(doc,false),e=result.objects[0];assert.equal(result.issues.length,0);assert.equal(result.objects.length,2);assert.equal(e.kind,'adjustment');assert.equal(e.boundsKind,'document-influence-envelope');assert.equal(e.boundsExact,false);assert.equal(e.layoutEligible,false);assert.equal(e.pixelBounds,null);assert.equal(e.clipped,true);assert.deepEqual(Array.from(e.localBox),[0,0,600,500]);assert.equal(hasExactGeometry(e),false);assert.equal(result.objects[1].original,'159');assert.equal(e.adjustmentState.userMaskDensity,85);assert.equal(effect.grouped,true);
});
test('nested rotated scaled adjustment envelope uses local document while sibling text stays readable',()=>{
 const {c,doc,adjustment}=nativeFixture(),effect=adjustment(),child={id:9,typename:'Document',width:{as:()=>200},height:{as:()=>100},layers:[effect],saved:true,close(){this.closed=true;}};
 const smart={id:8,name:'nested',typename:'ArtLayer',kind:'smart',visible:true,box:[-100,50,200,400],values:{smartObject:{hasKey:k=>k==='fileReference',getString:()=> 'embedded.psb'}}};doc.layers=[smart];c.linkInfo=()=>null;c.quad=()=>[100,50,100,450,-100,450,-100,50];c.executeAction=()=>{c.app.activeDocument=child;};c.DialogModes={NO:0};c.SaveOptions={DONOTSAVECHANGES:0};
 const result=c.tplScan(doc,true),e=result.objects.find(o=>o.kind==='adjustment');assert.equal(result.issues.length,0);assert.deepEqual(Array.from(e.localBox),[0,0,200,100]);assert.deepEqual(Array.from(e.box),[-100,50,200,400]);assert.equal(e.steps.length,2);assert.equal(e.boundsExact,false);assert.equal(child.closed,true);assert.equal(c.app.activeDocument,doc);
});
test('capture and reopen verification compare actual adjustment settings without accessing pixel bounds',()=>{
 const {c,doc,adjustment}=nativeFixture(),effect=adjustment();doc.layers=[effect];const checks=c.tplCapture(doc,doc,0);assert.equal(checks[0].box,null);assert.doesNotThrow(()=>c.tplVerify(doc,checks));
 for(const mutate of [()=>effect.values.adjustment[0].curve[1]++,()=>effect.values.userMaskEnabled=false,()=>effect.grouped=false]){
  const original=JSON.parse(JSON.stringify(effect));mutate();assert.throws(()=>c.tplVerify(doc,checks),/调整效果、蒙版设置或剪贴关系/);Object.assign(effect,original);
 }
 assert.doesNotThrow(()=>c.tplRestoreCopiedPosition(effect,null));assert.equal(hasExactGeometry({kind:'pixel',nativeKind:'LayerKind.HUESATURATION',box:[0,0,600,500]}),false);
});
test('unreadable ordinary pixel geometry remains a real error rather than becoming an adjustment envelope',()=>{
 const {c,doc}=nativeFixture();doc.layers=[{id:5,name:'broken pixels',kind:'pixel',typename:'ArtLayer',visible:true,noBounds:true}];assert.throws(()=>c.tplScan(doc,false),/no independent pixel bounds/);
});
test('isolated native assembly keeps adjustment order clipping and mask settings without inventing pixel positions',()=>{
 const {c,doc,adjustment}=nativeFixture(),effect=adjustment(),pixels={id:4,name:'pixels',kind:'pixel',typename:'ArtLayer',visible:true,box:[20,30,80,40]};doc.layers=[effect,pixels];
 const staging={id:20,typename:'Document',layers:[],flatten(){},close(){this.closed=true;}};const raster={remove(){staging.layers.splice(staging.layers.indexOf(raster),1);}};staging.layers=[raster];doc.duplicate=()=>staging;
 for(const source of doc.layers)source.duplicate=target=>{const copy={...source,values:source.values?JSON.parse(JSON.stringify(source.values)):undefined,parent:target};target.layers.unshift(copy);return copy;};
 function Descriptor(){}Descriptor.prototype.putReference=Descriptor.prototype.putEnumerated=Descriptor.prototype.putBoolean=function(){};
 function Reference(){}Reference.prototype.putIdentifier=Reference.prototype.putClass=Reference.prototype.putEnumerated=function(){};
 Object.assign(c,{ActionDescriptor:Descriptor,ActionReference:Reference,ElementPlacement:{PLACEATBEGINNING:0},SaveOptions:{DONOTSAVECHANGES:0},DialogModes:{NO:0},unlock:()=>[],relock:()=>{},executeAction:op=>{if(op==='make'){const holder={id:30,typename:'LayerSet',parent:staging,layers:staging.layers.slice()};holder.layers.forEach(l=>l.parent=holder);staging.layers=[holder];staging.activeLayer=holder;}}});
 const holder=c.tplHolder(doc,doc,true);assert.deepEqual(holder.layers.map(l=>l.name),['effect','pixels']);assert.equal(holder.layers[0].grouped,true);assert.deepEqual(holder.layers[0].values,effect.values);assert.equal(c.app.activeDocument,doc);assert.equal(staging.closed,undefined);
});
