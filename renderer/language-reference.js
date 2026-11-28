import {installLanguageRecipe} from './language-recipe.js';
import {showTaskProgress,confirmAction} from './dialogs.js';
export function installLanguageReference({$,call,state,toast,setupAction}){
 const recipeUi=installLanguageRecipe({$,call,state,toast,setupAction});
 let plan=null,rows=[],activeProgress=null,restoreRevision=0;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const number=(value,label)=>{const n=el('input');n.type='number';n.step='any';n.value=value;n.setAttribute('aria-label',label);return n;};
 window.desktop?.onLanguageReferenceProgress?.(p=>{activeProgress?.update({indeterminate:true,message:[p.phase,p.board?'画板「'+p.board+'」':'',p.current&&p.total?'第 '+p.current+' / '+p.total+' 个画板':''].filter(Boolean).join(' · ')});});
 const withProgress=async(title,action)=>{activeProgress=showTaskProgress({title});try{return await action();}finally{activeProgress.close();activeProgress=null;}};
 $('analyzeLanguageReference').onclick=async()=>{try{await setupAction(async()=>{
  const source=state.files[state.fileIndex];if(!source||source.format!=='AI')throw Error('请先在工作台导入 AI 原稿。');
  await withProgress('核对原稿与已确认的语言成稿',async()=>{
   activeProgress.update({indeterminate:true,message:'读取独立副本的画板、文字样式和图形。'});
   const result=await call('analyzeLanguageReference',{source:source.path});if(!result)return;if(state.files[state.fileIndex]?.path!==source.path)throw Error('当前原稿已切换，请重新核对参考成稿');showPlan(result);
  });
 });}catch(e){toast(e.message,true);$('languageReferenceStatus').textContent=e.message;}};
 $('runLanguageReference').onclick=async()=>{try{await setupAction(async()=>{
  syncSource();if(!plan)throw Error('请先核对参考成稿');const chosen=rows.filter(r=>r.selected.checked&&!r.selected.disabled);if(!chosen.length)throw Error('请选择画板');if(new Set(chosen.map(r=>r.mapping.referenceIndex)).size!==chosen.length)throw Error('同一参考画板不能重复使用，请重新选择');
  if(!await confirmAction('将为 '+chosen.length+' 个画板另存可编辑副本。参考稿的价格、日期、活动文案将作为本轮批准目标；配图或活动不同的画板请使用逐项译文模式。',{title:'确认本轮多语言目标',acceptLabel:'另存工作副本'}))return;
  await withProgress('生成多语言工作副本',async()=>{
   const overrides=chosen.filter(r=>r.mode.checked).map(r=>{const b=r.source.rect;return {sourceIndex:r.mapping.sourceIndex,frames:r.frames.map(({frame,text,size,leading,position,x,y})=>({sourceFrameIndex:frame.index,original:frame.contents,text:text.value,size:Number(size.value),leading:Number(leading.value),tracking:0,...(position.checked?{position:[b[0]+Number(x.value),b[1]-Number(y.value)]}:{})}))};});
   const adjustments=chosen.filter(r=>!r.mode.checked).flatMap(r=>{const b=r.source.rect;return r.targets.filter(t=>t.enabled.checked).map(t=>({sourceIndex:r.mapping.sourceIndex,referenceFrameIndex:t.frame.index,color:t.color.value,...(!t.size.disabled?{size:Number(t.size.value)}:{}),position:[b[0]+Number(t.x.value),b[1]-Number(t.y.value)]}));});
   const result=await call('runLanguageReference',{planId:plan.id,mappings:chosen.map(r=>r.mapping),overrides,adjustments,exportJpg:$('languageReferenceJpg').checked});if(!result)return;
   $('languageReferenceStatus').textContent='已另存：'+result.output+'。'+result.changes.length+' 个画板；图片和非文字路径校验通过。'+(result.reopenVerified?'保存重开审查通过，已导出 '+result.jpgFiles.length+' 张 JPG。':'请在原生文件中审核文字与排版。');
  });
 });}catch(e){toast(e.message,true);$('languageReferenceStatus').textContent=e.message;}};
 const boardLabel=b=>{const r=b.rect,n=v=>Number(v.toFixed(2));return `第 ${b.index+1} 张 · ${b.name} · ${n(r[2]-r[0])} × ${n(r[1]-r[3])} pt · 范围 [${r.map(n).join(', ')}]`;};
 const sameSize=(a,b)=>a&&b&&Math.abs((a.rect[2]-a.rect[0])-(b.rect[2]-b.rect[0]))<=.05&&Math.abs((a.rect[1]-a.rect[3])-(b.rect[1]-b.rect[3]))<=.05;
 function updateChoices(){
  const chosen=rows.filter(r=>r.selected.checked),used=new Map();for(const r of chosen)used.set(r.mapping.referenceIndex,(used.get(r.mapping.referenceIndex)||0)+1);
  for(const r of rows){r.mapping.selected=r.selected.checked;for(const option of r.reference.options){if(option.value==='')continue;const index=Number(option.value),b=plan.reference.boards.find(b=>b.index===index);option.disabled=!sameSize(r.source,b)||index!==r.mapping.referenceIndex&&chosen.some(other=>other!==r&&other.mapping.referenceIndex===index);}}
  const conflict=chosen.some(r=>used.get(r.mapping.referenceIndex)>1),pending=rows.filter(r=>r.mapping.referenceIndex===null).length;
  $('runLanguageReference').disabled=!chosen.length||conflict;
  $('languageReferenceStatus').textContent=conflict?'同一张参考画板已被重复选择，请更换对应或取消其中一项。':`已选择 ${chosen.length} 个画板`+(pending?`，另有 ${pending} 个尚未选择参考画板。`:'。')+'同名画板请按序号、尺寸和范围核对；未勾选的画板保持原样。';
 }
 function buildTargets(row){
  const {mapping:m,targetFields}=row;targetFields.replaceChildren(el('summary','按原稿底色调整参考文字颜色、字号和位置'),el('p','仅勾选的文字会调整。混合样式保留各段字号；位置以原稿画板左上角为原点，单位 pt。'));
  const rb=plan.reference.boards.find(b=>b.index===m.referenceIndex)?.rect;row.targets=[];if(!rb)return;
  row.targets=plan.reference.frames.filter(f=>f.visible&&f.boardIds.length===1&&f.boardIds[0]===m.referenceIndex).map(f=>{
   const label=el('label'),caption=el('span',f.contents),enabled=el('input'),color=el('input'),size=number(f.runs[0]?.size||16,'参考字号 · '+f.index),x=number(f.bounds[0]-rb[0],'参考左侧 · '+f.index),y=number(rb[1]-f.bounds[1],'参考上侧 · '+f.index);label.className='language-reference-adjustment';caption.className='language-reference-text';label.append(caption);enabled.type='checkbox';color.type='color';const rgb=/rgb\((\d+),(\d+),(\d+)\)/.exec(f.runs[0]?.color||'');color.value=rgb?'#'+rgb.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join(''):'#ffffff';color.setAttribute('aria-label','字色 · '+f.index);size.disabled=f.runs.length!==1;label.prepend(enabled);label.append(el('span','字色'),color,el('span','字号'),size,el('span','左'),x,el('span','上'),y);targetFields.append(label);return {frame:f,enabled,color,size,x,y};
  });
 }
 function chooseReference(row,index){
  const b=plan.reference.boards.find(b=>b.index===index),valid=sameSize(row.source,b);row.mapping.referenceIndex=valid?index:null;row.mapping.referenceName=valid?b.name:null;row.mapping.reason=valid?'已明确选择参考画板':'请选择同尺寸的参考画板';row.reference.value=valid?String(index):'';row.selected.disabled=!valid;if(!valid)row.selected.checked=false;row.mapping.selected=row.selected.checked;buildTargets(row);updateChoices();
 }
 function showPlan(value){plan=structuredClone(value);rows=[];$('languageReferenceBoards').replaceChildren();
  for(const m of plan.mappings){
   const source=plan.source.boards.find(b=>b.index===m.sourceIndex);if(!source)continue;
   const box=el('details'),summary=el('summary'),selected=el('input'),mode=el('input');box.dataset.sourceIndex=String(m.sourceIndex);selected.type=mode.type='checkbox';selected.checked=!!m.selected;selected.setAttribute('aria-label','处理原稿第 '+(m.sourceIndex+1)+' 张画板');summary.append(selected,el('span',boardLabel(source)));selected.onclick=e=>e.stopPropagation();box.append(summary);
   const choice=el('label','对应的参考画板'),reference=el('select');choice.className='language-reference-board-choice';reference.setAttribute('aria-label','原稿第 '+(m.sourceIndex+1)+' 张对应的参考画板');const empty=el('option','请选择参考画板');empty.value='';reference.append(empty);for(const b of plan.reference.boards){const option=el('option',boardLabel(b)+(sameSize(source,b)?'':' · 尺寸不符'));option.value=String(b.index);option.disabled=!sameSize(source,b);reference.append(option);}choice.append(reference);box.append(choice,el('p','重名画板不会自动对应。请核对序号和范围，选择后勾选本画板。'));
   const label=el('label','保留此画板原布局，逐项输入译文（配图／权益与参考成稿不同时使用）');label.prepend(mode);box.append(label);
   const fields=el('div');fields.hidden=true;
   const frames=plan.source.frames.filter(f=>f.visible&&f.boardIds.length===1&&f.boardIds[0]===m.sourceIndex).map(f=>{
    const label=el('label',f.contents),text=el('textarea'),size=number(f.runs[0]?.size||16,'字号 · '+f.index),leading=number(f.runs[0]?.leading||20,'行距 · '+f.index),position=el('input'),sb=source.rect,x=number(f.bounds[0]-sb[0],'距画板左侧 · '+f.index),y=number(sb[1]-f.bounds[1],'距画板上侧 · '+f.index);position.type='checkbox';text.value=f.contents;text.rows=3;text.setAttribute('aria-label','译文 · '+f.index);label.append(text,el('span','字号'),size,el('span','行距'),leading,position,el('span','同时设置位置（pt）：左'),x,el('span','上'),y);fields.append(label);return {frame:f,text,size,leading,position,x,y};
   });
   const targetFields=el('details'),row={mapping:m,source,selected,reference,mode,frames,targets:[],targetFields};rows.push(row);
   mode.onchange=()=>{fields.hidden=!mode.checked;targetFields.hidden=mode.checked;};selected.onchange=updateChoices;reference.onchange=()=>chooseReference(row,reference.value===''?null:Number(reference.value));box.append(fields,targetFields);$('languageReferenceBoards').append(box);chooseReference(row,m.referenceIndex);
  }
  updateChoices();
 }
 const controls=items=>Object.fromEntries(items.map(({frame,...fields})=>[frame.index,Object.fromEntries(Object.entries(fields).filter(([,n])=>n instanceof HTMLInputElement||n instanceof HTMLTextAreaElement).map(([key,n])=>[key,{value:n.value,checked:n.checked}]))]));
 const restoreControls=(items,values)=>{for(const {frame,...fields}of items)for(const [key,n]of Object.entries(fields)){const saved=values?.[frame.index]?.[key];if(saved&&(n instanceof HTMLInputElement||n instanceof HTMLTextAreaElement)){n.value=saved.value;n.checked=!!saved.checked;}}};
 function clearPlan(){restoreRevision++;plan=null;rows=[];$('languageReferenceBoards').replaceChildren();$('runLanguageReference').disabled=true;$('languageReferenceStatus').textContent='尚未核对参考成稿';}
 const sourceKey=p=>String(p||'').replace(/\\/g,'/').toLowerCase();
 function syncSource(){const source=state.files[state.fileIndex];if(plan&&(sourceKey(source?.path)!==sourceKey(plan.source.path)||source?.fingerprint&&plan.source.fingerprint&&source.fingerprint!==plan.source.fingerprint))clearPlan();}
 document.addEventListener('sparkit-workspace-change',syncSource);
 return {captureWork:()=>({version:2,exportJpg:$('languageReferenceJpg').checked,plan:plan&&{id:plan.id,source:{path:plan.source.path}},open:[...$('languageReferenceBoards').querySelectorAll('details')].map(n=>n.open),rows:rows.map(r=>({sourceIndex:r.mapping.sourceIndex,referenceIndex:r.mapping.referenceIndex,selected:r.selected.checked,mode:r.mode.checked,frames:controls(r.frames),targets:controls(r.targets)})),recipe:recipeUi.captureWork()}),async restoreWork(saved){
  const restoreToken=++restoreRevision;await recipeUi.restoreWork(saved?.recipe);if(restoreToken!==restoreRevision)return;$('languageReferenceJpg').checked=saved?.exportJpg!==false;if(!saved?.plan){clearPlan();return;}
  const source=state.files[state.fileIndex];if(source?.format!=='AI'||sourceKey(source.path)!==sourceKey(saved.plan.source?.path)){clearPlan();throw Error('参考画板配置不属于当前原稿，请重新核对');}
  clearPlan();const token=restoreRevision;const trusted=await call('restoreLanguageReference',{planId:saved.plan.id,source:source.path});
  if(token!==restoreRevision||sourceKey(state.files[state.fileIndex]?.path)!==sourceKey(source.path))return;
  showPlan(trusted);
  if(saved.version===2){for(const r of rows){const value=saved.rows?.find(v=>v.sourceIndex===r.mapping.sourceIndex);if(!value)continue;chooseReference(r,value.referenceIndex);r.selected.checked=!r.selected.disabled&&!!value.selected;r.mode.checked=!!value.mode;restoreControls(r.frames,value.frames);restoreControls(r.targets,value.targets);r.mode.onchange();}}
  else{[...$('languageReferenceBoards').querySelectorAll('input,textarea')].forEach((n,i)=>{if(!saved.values?.[i])return;n.value=saved.values[i].value;n.checked=saved.values[i].checked;});for(const r of rows){if(r.selected.disabled)r.selected.checked=false;r.mode.onchange();}}
  updateChoices();[...$('languageReferenceBoards').querySelectorAll('details')].forEach((n,i)=>n.open=!!saved.open?.[i]);
 }};
}
