// Caption creation is scoped to this template and approved gift note. Neither
// a style donor nor an explicit style supplies replacement copy.
function captionSpec({config,container,prototype,objects,priceFields,frame,contains}){
 const note=config.imageNote;if(!note)return null;
 if(!note||typeof note!=='object'||Array.isArray(note)||Object.keys(note).some(k=>!['textObjectId','createFrom','create','gap'].includes(k))||['textObjectId','createFrom','create'].filter(k=>note[k]!==undefined).length!==1)throw Error('赠品说明必须明确选择现有小字、独立小字样式来源或显式新增样式');
 const gap=note.gap;if(gap!==undefined&&(!Number.isFinite(gap)||gap<0||gap>frame[3]/2)||!note.textObjectId&&gap===undefined)throw Error('新增赠品说明需要明确有效的局部间距');
 const get=id=>{const found=objects.filter(o=>o.id===id);if(found.length!==1)throw Error('赠品说明对象不属于当前模板或身份不唯一');return found[0];};
 if(note.textObjectId!==undefined)return {object:get(note.textObjectId),action:null};
 if(note.createFrom){const source=note.createFrom;if(Object.keys(source).some(k=>!['textObjectId','reason'].includes(k))||typeof source.reason!=='string'||!source.reason.trim()||source.reason.length>2000)throw Error('说明小字样式来源需要明确视觉依据');const donor=get(source.textObjectId);
  const sameDocument=donor.steps?.length===container.steps?.length&&donor.steps.slice(0,-1).every((s,i)=>JSON.stringify(s.path)===JSON.stringify(container.steps[i].path));
  if(donor.kind!=='text'||donor.visible===false||typeof donor.original!=='string'||!donor.original||donor.id===prototype.id||contains(container,donor)||!sameDocument||priceFields.some(f=>f.objectIds.includes(donor.id))||config.supportingTextObjectIds?.includes(donor.id)||config.readingObjectIds?.includes(donor.id)||config.contentObjectIds?.includes(donor.id))throw Error('说明样式来源必须是同一模板子文档内保留的独立小字，不能借名称、价格或被替换内容');
  return {object:null,action:{path:donor.nativePath,createFrom:true,original:donor.original,reason:source.reason,gap}};
 }
 const s=note.create,allowed=['font','size','color','alignment','leading','tracking','box'];
 if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).some(k=>!allowed.includes(k))||typeof s.font!=='string'||!s.font.trim()||s.font.length>200||/[\r\n\0]/.test(s.font)||!Number.isFinite(s.size)||s.size<1||s.size>2000||!/^#[a-f\d]{6}$/i.test(s.color||'')||s.alignment!=='center'||!Number.isFinite(s.leading)||s.leading<=0||s.leading>10000||!Number.isFinite(s.tracking)||Math.abs(s.tracking)>1000||!Array.isArray(s.box)||s.box.length!==4||!s.box.every(Number.isFinite)||s.box[2]<=0||s.box[3]<=0||s.box[0]<frame[0]||s.box[1]<frame[1]||s.box[0]+s.box[2]>frame[0]+frame[2]||s.box[1]+s.box[3]>frame[1]+frame[3])throw Error('新增说明需明确真实字体款式、像素字号、颜色、居中、行距、字距及赠品区域内局部box');
 return {object:null,action:{create:structuredClone(s),original:'',gap}};
}
module.exports={captionSpec};
