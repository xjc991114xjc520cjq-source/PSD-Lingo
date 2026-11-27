'use strict';
function textMetadata(kind,text,node={}){
 const photo=kind==='photocraft',style=(text.runs?.[0]||{}).style||{},full=photo?text:node.kind;
 const transform=photo?text.transform:full?.xf;
 const [a,b,c,d]=transform||[1,0,0,1],sx=Math.hypot(a,b),sy=Math.hypot(c,d);
 const hs=photo?(style.horizontal_scale??1):(style.h_scale??100)/100,vs=photo?(style.vertical_scale??1):(style.v_scale??100)/100;
 const unit=photo?(text.pxPerPt??1):1,baseSize=style.size_pt??style.size??12;
 const size=baseSize*unit*sy*vs,paragraphs=photo?text.paragraphs:full?.paras?.length?full.paras:[full?.para||{}];
 const paragraph=photo?paragraphs?.[0]?.style:paragraphs?.[0],align=paragraph?.align??paragraph?.justify??'Left';
 const alignment={Left:'left',Center:'center',Right:'right'}[align]||'left';
 const rawLeading=style.leading_pt??style.leading;
 const leading=rawLeading==null?size*(paragraph?.auto_leading??1.2):rawLeading*unit*sy;
 const rgb=photo?style.color?.mode==='Rgb'?style.color.c:null:style.fill?.type==='solid'&&style.fill.color?.model==='rgb'?[style.fill.color.r,style.fill.color.g,style.fill.color.b]:null;
 const color=rgb?'rgb('+rgb.slice(0,3).map(v=>Math.round(Math.max(0,Math.min(1,v))*255)).join(',')+')':undefined;
 const issues=[];
 if(!transform||![...transform,sx,sy,hs,vs,size].every(Number.isFinite)||sx<=0||sy<=0||hs<=0||vs<=0)issues.push('文字变换缺失或不可逆');
 else if(a<=0||d<=0||Math.abs(b)>1e-7||Math.abs(c)>1e-7)issues.push('旋转、倾斜或镜像文字的预览尚未接通验收');
 if(!['Left','Center','Right'].includes(align))issues.push('此段落对齐方式的预览尚未接通验收');
 if(paragraphs?.some(p=>JSON.stringify(photo?p.style:p)!==JSON.stringify(paragraph)))issues.push('多段落不同样式的预览尚未接通验收');
 if(photo?text.orientation!=='Horizontal':full?.vertical)issues.push('竖排文字的预览尚未接通验收');
 if(!color)issues.push('非实色 RGB 文字的预览尚未接通验收');
 return {size,minSize:Math.max(1,size*.75),leading,aspectScale:sx*hs/(sy*vs),scaleX:sx,scaleY:sy,alignment,color,previewIssues:issues,transform,paragraphs};
}
module.exports={textMetadata};
