'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{apply}=require('../services/artcraft/vector-template-appearance.cjs');
const initial=()=>({text:'A中',runs:[{text:'A',style:{font_family:'Arial',font_style:'Bold',size:20,fill:{type:'solid',color:'red'}}},{text:'中',style:{font_family:'Noto',font_style:'Regular',size:30,fill:{type:'solid',color:'blue'}}}]});
function fixture(mutate){let current=initial();return {text:async()=>structuredClone(current),session:{execute:async(_c,p)=>{current=mutate(current,p);}},result:()=>current};}
test('Vector appearance verifies every mixed character and rejects ignored or collateral engine edits',async()=>{
 const doc=fixture((text,p)=>({...text,runs:text.runs.map(r=>({...r,style:{...r.style,faux_italic:p.fauxItalic}}))}));
 const expected=initial();await apply(doc,7,{syntheticItalic:true});assert(doc.result().runs.every(r=>r.style.faux_italic));await apply(doc,7,{syntheticItalic:false});assert(doc.result().runs.every(r=>r.style.faux_italic===false));assert.deepEqual(doc.result().runs.map(r=>{const {faux_italic,...style}=r.style;return style;}),expected.runs.map(r=>r.style));
 await assert.rejects(apply(fixture(t=>t),7,{syntheticItalic:true}),/未应用/);
 await assert.rejects(apply(fixture((t,p)=>({...t,runs:t.runs.map(r=>({...r,style:{...r.style,faux_italic:p.fauxItalic,size:99}}))})),7,{syntheticItalic:true}),/保留字符样式/);
 await assert.rejects(apply(fixture(t=>({...t,text:'Other'})),7,{syntheticItalic:true}),/批准文案/);
});
test('Vector appearance accepts only explicit boolean appearance contract',async()=>{
 for(const value of [{},{syntheticItalic:1},{syntheticItalic:true,font:'Other'},null])await assert.rejects(apply(fixture(t=>t),7,value),/参数/);
});
