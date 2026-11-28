'use strict';
const {snapshot,assertSnapshot}=require('./snapshot.cjs');
const validRuntime=id=>Number.isSafeInteger(id)&&id>0;
const validPersistent=id=>Number.isSafeInteger(id)&&id>=0&&id<=0xffffffff;
function nodes(metadata){
 const result=[],seen=new Set();
 function visit(list,depth){if(depth>256)throw Error('PhotoCraft 图层身份树过深');for(const n of list||[]){if(!validRuntime(n.id)||seen.has(n.id)||result.length>=100000)throw Error('PhotoCraft 图层运行时身份缺失、重复或数量超限');seen.add(n.id);result.push(n);visit(n.children,depth+1);}}
 visit(metadata.raw.layers,0);return result;
}
function table(metadata,list,exporting){
 const ids=new Map(),persistent=new Set(),byRuntime=new Map(list.map(n=>[n.id,n]));
 const entries=exporting?metadata.raw.psdExportLayerIds:list.map(n=>({id:n.id,psdId:n.psdId}));
 if(!Array.isArray(entries)||entries.length!==list.length)throw Error('PhotoCraft 保存状态的完整持久身份分配表缺失');
 for(const entry of entries){if(!byRuntime.has(entry.id)||ids.has(entry.id)||!validPersistent(entry.psdId)||persistent.has(entry.psdId))throw Error('PhotoCraft 持久身份分配缺失、重复或冲突');ids.set(entry.id,entry.psdId);persistent.add(entry.psdId);}
 return ids;
}
function canonical(metadata,ids){
 const s=snapshot(metadata),id=value=>{if(!ids.has(value))throw Error('PhotoCraft 引用未列入完整持久身份表：'+value);return 'psd:'+ids.get(value);};
 // inspect.selected comes from DocState.selected_layers(), not the saved Document.
 // A new session chooses its own active layer; visibility, locks and all file fields stay checked.
 const tree=list=>list.map(({selected,...n})=>({...n,id:id(n.id),psdId:ids.get(n.id),children:tree(n.children)}));
 return {...s,nativePhotoShapes:s.nativePhotoShapes?.map(shape=>({...shape,layer:id(shape.layer)})),tree:tree(require('./embedded-identity.cjs').canonicalTree(s.tree)),layers:s.layers.map(l=>({...l,id:id(l.id)})),boards:s.boards.map(b=>b.id==null?b:{...b,id:id(b.id),...(b.boardKey==='id:'+b.id?{boardKey:id(b.id)}:{})})};
}
function verifyRoundtripIdentity(expected,actual){
 const before=nodes(expected),after=nodes(actual);
 // Older installed binaries expose only runtime handles. Keep the original strict check.
 if(expected.raw.psdExportLayerIds===undefined&&after.every(n=>n.psdId===undefined)){
  assertSnapshot(snapshot(expected),snapshot(actual));const ids=new Set(after.map(n=>n.id));return {persistent:false,actualId:id=>{if(!ids.has(id))throw Error('原生对象保存重开后不存在：'+id);return id;}};
 }
 const saved=table(expected,before,true),opened=table(actual,after,false),byPersistent=new Map([...opened].map(([id,psd])=>[psd,id])),forward=new Map();
 if(saved.size!==opened.size)throw Error('PhotoCraft 保存重开后对象身份数量变化');
 for(const [id,psd]of saved){if(!byPersistent.has(psd))throw Error('PhotoCraft 保存重开后持久对象丢失：'+psd);forward.set(id,byPersistent.get(psd));}
 assertSnapshot(canonical(expected,saved),canonical(actual,opened));
 return {persistent:true,actualId:id=>{if(!forward.has(id))throw Error('原生对象保存重开后不存在：'+id);return forward.get(id);}};
}
module.exports={verifyRoundtripIdentity};
