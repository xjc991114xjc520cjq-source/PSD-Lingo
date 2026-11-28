'use strict';
const {assertSnapshot}=require('./snapshot.cjs');
const {vectorRuns}=require('./text-runs.cjs');
async function apply(doc,id,appearance){
 if(!appearance||typeof appearance.syntheticItalic!=='boolean'||Object.keys(appearance).some(k=>k!=='syntheticItalic'))throw Error('Vector模板文字外观参数无效');
 const before=await doc.text(id),value=appearance.syntheticItalic;
 await doc.session.execute('text.setRangeStyle',{id,fauxItalic:value});
 const after=await doc.text(id);
 if(before.text!==after.text)throw Error('Vector模板文字外观改变了批准文案');
 const old=vectorRuns(before.runs),actual=vectorRuns(after.runs),without=style=>{const {faux_italic,...rest}=style;return rest;};
 for(let i=0;i<[...before.text].length;i++){
  const source=old.find(r=>r.start<=i&&r.end>i),target=actual.find(r=>r.start<=i&&r.end>i);
  if(!source||!target||Boolean(target.style.faux_italic)!==value)throw Error('Vector引擎未应用原生伪斜体样式，需要已验证的源码执行器');
  assertSnapshot(without(source.style),without(target.style),'Vector文字外观的保留字符样式.'+i);
 }
 return after;
}
module.exports={apply};
