'use strict';
function vectorRuns(runs){let pos=0;return runs.map(r=>{const start=pos;pos+=[...r.text].length;return {start,end:pos,style:r.style,text:r.text};});}
function mapRuns(kind,original,target,runs,spans){
 const src=[...original],dst=[...target];
 const source=kind==='vectorcraft'?vectorRuns(runs):runs;
 let mapping=[];
 if(spans){
  if(!Array.isArray(spans)||spans.map(s=>s.text).join('').replace(/\r\n?/g,'\n')!==target)throw Error('样式映射文案与目标不一致');
  for(const s of spans){
   if(typeof s.text!=='string'||!Number.isInteger(s.sourceStart)||s.sourceStart<0||s.sourceStart>=original.length)throw Error('样式映射源索引无效');
   const prefix=original.slice(0,s.sourceStart);if(/[\uD800-\uDBFF]$/.test(prefix))throw Error('样式映射不能切开代理对');
   // Each approved span names one source character's complete style, matching
   // the existing Illustrator contract even when a span crosses source runs.
   const start=[...prefix].length;
   [...s.text.replace(/\r\n?/g,'\n')].forEach(()=>mapping.push(start));
  }
 }else{
  let prefix=0;while(prefix<Math.min(src.length,dst.length)&&src[prefix]===dst[prefix])prefix++;
  let suffix=0;while(suffix<src.length-prefix&&suffix<dst.length-prefix&&src[src.length-1-suffix]===dst[dst.length-1-suffix])suffix++;
  mapping=dst.map((_,i)=>i<prefix?i:i>=dst.length-suffix?src.length-(dst.length-i):Math.min(prefix,src.length-1));
 }
 const mapped=[],styleKeys=new WeakMap();
 for(let i=0;i<dst.length;i++){
  const style=src.length===0?source[0]?.style:source.find(r=>mapping[i]>=r.start&&mapping[i]<r.end)?.style;
  if(!style)throw Error('无法定位完整原字符样式');
  // Styles are immutable during this mapping. Long strings commonly reuse one
  // complete style for thousands of characters; serialize it only once here.
  if(!styleKeys.has(style))styleKeys.set(style,JSON.stringify(style));
  const key=styleKeys.get(style),last=mapped.at(-1);
  if(last?.key===key){last.end=i+1;last.text+=dst[i];}else mapped.push({start:i,end:i+1,text:dst[i],style,key});
 }
 return mapped;
}
function photoStyle(s){
 const c=s.color?.c;
 if(s.color?.mode&&s.color.mode!=='Rgb')throw Error('非 RGB 字符样式尚未接通');
 return {font:s.font_family,fontStyle:s.font_style,postscriptName:s.postscript_name||undefined,size:s.size_pt,weight:s.weight,italic:s.italic,tracking:s.tracking,leading:s.leading_pt??'auto',baselineShift:s.baseline_shift_pt,horizontalScale:s.horizontal_scale*100,verticalScale:s.vertical_scale*100,underline:s.underline,strikethrough:s.strikethrough,fauxBold:s.faux_bold,fauxItalic:s.faux_italic,ligatures:s.ligatures,discretionaryLigatures:s.discretionary_ligatures,caps:{SmallCaps:'small',AllCaps:'all',Normal:'normal'}[s.caps],baseline:String(s.baseline).toLowerCase(),kerning:s.kern?s.kern:String(s.kerning).toLowerCase(),features:Object.fromEntries((s.features||[]).map(f=>[f.tag,f.value])),variations:Object.fromEntries((s.variations||[]).map(f=>[f.axis,f.value])),language:s.language,...(c?{color:[...c.slice(0,3),s.color.alpha]}:{})};
}
module.exports={vectorRuns,mapRuns,photoStyle};
