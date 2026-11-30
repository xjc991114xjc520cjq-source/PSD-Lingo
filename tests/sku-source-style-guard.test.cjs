const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {skuNative}=require('../sku-workflow.cjs');
function context(){const c={};vm.createContext(c);vm.runInContext(skuNative,c);return c;}
test('document percentage recalculation does not masquerade as a font change; real geometry and style stay protected',()=>{
 const c=context();vm.runInContext(`var before={textKey:'日期',textClickPoint:{horizontal:{value:-53.0610236220473}},transform:{xx:1.25},textShape:[{base:{horizontal:12387.94,vertical:9779.65}}],textStyleRange:[{from:0,to:2,textStyle:{fontPostScriptName:'Font-Light',size:18,tracking:2,leading:27,autoLeading:false}}]};var after=JSON.parse(JSON.stringify(before));after.textClickPoint.horizontal.value=-49.1019382104343;`,c);
 assert.equal(vm.runInContext("compatible(before,after,'')",c),true);
 for(const edit of ["after.transform.xx=1.3","after.textShape[0].base.horizontal+=10","after.textStyleRange[0].textStyle.fontPostScriptName='Other'","after.textStyleRange[0].textStyle.size=20","after.textStyleRange[0].textStyle.leading=30"]){vm.runInContext("after=JSON.parse(JSON.stringify(before));"+edit,c);assert.equal(vm.runInContext("compatible(before,after,'')",c),false,edit);assert.ok(vm.runInContext("nativeStyleDifferences(before,after,'').length",c)>0);}
 assert.equal(c.nativeInkSame([8150,3233,1192,24],[8150,3233,1192,24],.5),true);
 assert.equal(c.nativeInkSame([8150,3233,1192,24],[8152,3233,1192,24],.5),false);
 assert.equal(c.nativeInkSame([0,0,10,10],[NaN,0,10,10],.5),false);
});
test('save/reopen geometry review ignores only percentage bookkeeping, not actual text transforms',()=>{
 const c=context();vm.runInContext("var e={transform:{xx:1},textClickPoint:{horizontal:2},textShape:[{base:{horizontal:40,vertical:60}}]},a={transform:{xx:1},textClickPoint:{horizontal:4},textShape:[{base:{horizontal:40,vertical:60}}]};reviewPs(e,a,{geometry:true},'board');",c);
 assert.throws(()=>vm.runInContext("a.textShape[0].base.vertical=80;reviewPs(e,a,{geometry:true},'board')",c),/文字变换/);
});
