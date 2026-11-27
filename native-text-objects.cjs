// Shared contract for reversible workspace edits and native copy-only writes.
const {boardFields,boardKey,selectBoard,sameBox}=require("./board-identity.cjs");
const {nextVirtualId}=require('./virtual-object-ids.cjs');
const validBox=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0;
const inside=(b,a)=>validBox(b)&&validBox(a)&&b[0]>=a[0]-.01&&b[1]>=a[1]-.01&&b[0]+b[2]<=a[0]+a[2]+.01&&b[1]+b[3]<=a[1]+a[3]+.01;
function textActionsFor(file){return (file.layers||[]).filter(l=>!l.nativeCreation&&['hidden','clear'].includes(l.nativeDisposition)).map(l=>({layerId:l.id,mode:l.nativeDisposition,original:l.original,font:l.font,size:l.size,box:l.sourceBox||l.box,reason:l.presenceReason}));}
function validateTextActions(actions=[],{layers,jobs=[]}={}){
 if(!Array.isArray(actions)||actions.length>500)throw Error('文字对象处理列表无效');
 const seen=new Set();for(const a of actions){if(!a||!Number.isInteger(a.layerId)||a.layerId<=0||seen.has(a.layerId)||!['hidden','clear'].includes(a.mode)||typeof a.original!=='string'||typeof a.font!=='string'||!Number.isFinite(a.size)||!validBox(a.box)||typeof a.reason!=='string'||!a.reason.trim()||a.reason.length>2000||jobs.some(j=>j.layerId===a.layerId))throw Error('文字对象处理参数无效或与改字冲突');seen.add(a.layerId);
  if(layers){const l=layers.find(l=>l.id===a.layerId);if(!l?.supported||l.original!==a.original||l.font!==a.font||l.size!==a.size||JSON.stringify(l.box)!==JSON.stringify(a.box))throw Error('文字对象来源已变化或不支持，请重新导入');}}
 return actions;
}
// Explicit catalogs include empty boards. Created text never proves a source board exists.
function creationBoards(file){
 const explicit=[file.boards,file.artboards].find(Array.isArray);
 const input=explicit?.length?explicit:[...(file.layers||[]),...(file.artworkObjects||[])].filter(l=>!l.nativeCreation&&l.boardNames?.length===1&&validBox(l.boardBox));
 const map=new Map();for(const b of input){const box=b.boardBox||b.box||b.crop,name=b.boardNames?.[0]??b.name;if(!validBox(box)||typeof name!=='string'||!name)throw Error('原稿画板目录无效');const board={name,box:[...box],...boardFields(b)},key=boardKey(board);if(map.has(key)&&(!sameBox(map.get(key).box,box)||map.get(key).name!==name))throw Error('原稿画板身份冲突');map.set(key,board);}
 if(!map.size&&file.format!=='AI'&&!(Number(file.artboards)>0)&&validBox([0,0,file.width,file.height]))map.set('canvas',{name:'画布',box:[0,0,file.width,file.height],boardKey:'canvas'});
 return [...map.values()];
}
function validateCreation(job,source={}){
 const {width,height}=source,c=job.nativeCreation;if(!c)return;
 if(!Number.isInteger(job.layerId)||job.layerId>=0||job.original!==''||Object.keys(c).some(k=>!['color','boardBox','boardName','boardKey','boardId'].includes(k))||!/^#[\da-f]{6}$/i.test(c.color)||(typeof job.target==='string'&&!job.previewLayout)||!inside(job.box,c.boardBox)||!inside(job.previewLayout?.box||job.box,c.boardBox)||typeof c.boardName!=='string'||!c.boardName||(c.boardKey!==undefined&&(typeof c.boardKey!=='string'||!c.boardKey))||(c.boardId!==undefined&&(!Number.isInteger(c.boardId)||c.boardId<1)))throw Error('新增文字身份、颜色或画板无效');
 const region=job.position?[job.position.x,job.position.y,job.box?.[2],job.box?.[3]]:job.box;if(!inside(region,c.boardBox)||job.previewLayout&&!inside(job.previewLayout.box,region))throw Error('新增文字字形超出当前批准区域或目标画板');
 const hasSource=source.layers!==undefined||Array.isArray(source.artboards)||Array.isArray(source.boards);
 if(job.boardId!=null&&String(job.boardId)!==String(c.boardId)||job.boardKey&&c.boardKey&&job.boardKey!==c.boardKey||job.boardBox&&!sameBox(job.boardBox,c.boardBox))throw Error('新增文字与画板合同身份不符');
 if(hasSource){const boards=creationBoards(source),board=selectBoard(boards,{boardKey:c.boardKey,boardId:c.boardId,boardName:c.boardName});if(!sameBox(board.box,c.boardBox))throw Error('新增文字的画板未经原稿验证');}
 else if(c.boardKey==='canvas'&&width!==undefined&&!sameBox(c.boardBox,[0,0,width,height]))throw Error('新增文字超出指定画板');
}
function createTextLayer(file,args,records){
 if(!['AI','PSD','PSB'].includes(file.format)||typeof args.reason!=='string'||!args.reason.trim()||args.reason.length>2000)throw Error('新增文字需要真实原稿及依据');
 if(!Array.isArray(args.recordIds)||!args.recordIds.length||args.recordIds.length>100||new Set(args.recordIds).size!==args.recordIds.length||args.recordIds.some(id=>!records.some(r=>r.id===id)))throw Error('新增文字必须引用已导入的批准文案');
 if(!['\n',' ',''].includes(args.separator??'\n'))throw Error('文案分隔符无效');
 const style=args.style;if(!style||typeof style.font!=='string'||!style.font||style.font.length>200||!Number.isFinite(style.size)||style.size<1||style.size>2000||!['left','center','right'].includes(style.alignment)||!/^#[\da-f]{6}$/i.test(style.color||''))throw Error('请指定已安装字体、字号、颜色和对齐方式');
 const board=selectBoard(creationBoards(file),args),boardBox=board.box,boardName=board.name;if(!inside(args.box,boardBox))throw Error('新增文字缺少明确画板或超出画板');
 if(file.layers.filter(l=>l.nativeCreation).length>=100)throw Error('单个文件最多新增100个文字对象');
 const target=args.recordIds.map(id=>records.find(r=>r.id===id).target).join(args.separator??'\n'),id=nextVirtualId(file);
 return {id,name:'新增文字 '+(-id),original:'',font:style.font,family:style.family||style.font,fontStyle:'Regular',size:style.size,minSize:style.size*.75,leading:style.size*1.2,tracking:0,aspectScale:1,color:style.color,alignment:style.alignment,box:[...args.box],...boardFields(board),boardBox:[...boardBox],boardNames:[boardName],recordId:args.recordIds[0],customText:target,copyAdjustment:{text:target,recordIds:[...args.recordIds],separator:args.separator??'\n',reason:args.reason},nativeCreation:{color:style.color,boardBox:[...boardBox],boardName,...boardFields(board)},supported:true,visible:true,issues:[],group:'新增可编辑文字',nativeKind:'point',capitalization:'normal',stackIndex:-1,smart:{allowWrap:true,allowLeading:true,trackingLimit:30}};
}
const nativeCreationKeyNative=String.raw`
function nativeCreationEncode(v){if(typeof v==='number')return String(v);if(typeof v==='string')return '"'+v.replace(/[\\"\x00-\x1f]/g,function(c){var n=c.charCodeAt(0).toString(16);var controls={'8':'b','9':'t','10':'n','12':'f','13':'r'};if(controls[c.charCodeAt(0)])return '\\'+controls[c.charCodeAt(0)];return c==='\\'? '\\\\':c==='"'?'\\"':'\\u'+('0000'+n).slice(-4);})+'"';var out=[];for(var i=0;i<v.length;i++)out.push(nativeCreationEncode(v[i]));return '['+out.join(',')+']';}
`;
const photoshopTextObjects=nativeCreationKeyNative+String.raw`
function nativeTextActions(doc,actions){var items=[];for(var i=0;i<actions.length;i++){var a=actions[i],l=findLayer(doc,a.layerId);if(!l||l.typename!=='ArtLayer'||l.kind!==LayerKind.TEXT||String(l.textItem.contents).replace(/\r\n?/g,'\n')!==a.original||l.textItem.font!==a.font)throw Error('文字对象来源已变化：'+a.layerId);items.push(l);}for(var i=0;i<actions.length;i++){if(actions[i].mode==='clear')items[i].remove();else items[i].visible=false;}}
function nativeCreationBoards(doc){var out=[];function walk(p){for(var i=0;i<p.layers.length;i++){var l=p.layers[i];if(l.typename!=='LayerSet')continue;var ref=new ActionReference();ref.putIdentifier(charIDToTypeID('Lyr '),l.id);var desc=executeActionGet(ref),key=stringIDToTypeID('artboard');if(desc.hasKey(key)){var a=desc.getObjectValue(key).getObjectValue(stringIDToTypeID('artboardRect')),left=a.getDouble(stringIDToTypeID('left')),top=a.getDouble(stringIDToTypeID('top'));out.push({layer:l,id:l.id,name:String(l.name),box:[left,top,a.getDouble(stringIDToTypeID('right'))-left,a.getDouble(stringIDToTypeID('bottom'))-top]});}walk(l);}}walk(doc);return out;}
function nativeCreationSameBox(a,b){if(!a||!b||a.length!==4||b.length!==4)return false;for(var k=0;k<4;k++)if(Math.abs(a[k]-b[k])>.01)return false;return true;}
function nativeCreationBoard(doc,job){var c=job.nativeCreation,boards=nativeCreationBoards(doc),found=[];if(!boards.length){if(c.boardId!=null||c.boardKey&&c.boardKey!=='canvas'||!nativeCreationSameBox(c.boardBox,[0,0,doc.width.as('px'),doc.height.as('px')]))throw Error('新增文字画布来源已变化');return null;}
 for(var i=0;i<boards.length;i++){var b=boards[i],key='id:'+b.id,geometryKey='box:'+nativeCreationEncode([b.name,b.box]);if(c.boardId!=null&&String(c.boardId)!==String(b.id))continue;if(c.boardKey&&c.boardKey!==key&&c.boardKey!==geometryKey)continue;if(b.name!==c.boardName||!nativeCreationSameBox(b.box,c.boardBox))continue;found.push(b);}
 if(found.length!==1)throw Error('新增文字目标画板身份不符或不唯一');return found[0].layer;}
function nativeNewText(doc,job){var parent=nativeCreationBoard(doc,job),l=(parent||doc).artLayers.add();if(parent&&(!l.parent||l.parent.id!==parent.id))throw Error('新增文字未归入目标原生画板');doc.activeLayer=l;l.kind=LayerKind.TEXT;l.name=job.name;var t=l.textItem;t.kind=TextType.POINTTEXT;t.contents=job.target.replace(/\n/g,'\r');if(job.alignment==='center'){t.justification=Justification.CENTER;}else if(job.alignment==='right'){t.justification=Justification.RIGHT;}else{t.justification=Justification.LEFT;}var c=new SolidColor();c.rgb.hexValue=job.nativeCreation.color.substring(1);t.color=c;return l;}
`;
module.exports={nativeCreationKeyNative,creationBoards,textActionsFor,validateTextActions,validateCreation,createTextLayer,photoshopTextObjects};
