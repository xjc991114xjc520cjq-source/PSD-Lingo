import {nextVirtualId} from '../virtual-object-ids.cjs';
// Raster extraction definitions are separate from the immutable imported artwork.
// Rehydrate their virtual shape metadata whenever a project/language is reopened.
export function restoreExtractedContainers(file,items=[]){
 const copy=value=>JSON.parse(JSON.stringify(value));
 const definitions=copy(items),textIds=new Set((file.layers||[]).map(l=>l.id)),seen=new Set(),remap=new Map();
 let next=nextVirtualId({...file,extractedContainers:definitions});
 for(const item of definitions){if(seen.has(item.id))throw Error('拆分容器ID重复，不能恢复关联');seen.add(item.id);if(textIds.has(item.id)){if(!Number.isInteger(item.id)||item.id>=0)throw Error('原生图层ID冲突，不能重写');remap.set(item.id,next);item.id=next--;}}
 // Only container references migrate; text IDs and extraction anchors remain intact.
 for(const layer of file.layers||[])if(remap.has(layer.containerId))layer.containerId=remap.get(layer.containerId);
 if(file.containerEdits)file.containerEdits=copy(file.containerEdits).map(e=>({...e,layerId:remap.get(e.layerId)??e.layerId}));
 file.containerIdRemap=remap;
 file.extractedContainers=definitions;
 const native=(file.containers||[]).filter(c=>!c.extracted),ids=new Set(native.map(c=>c.id));
 for(const item of file.extractedContainers){
  if(!Number.isInteger(item.id)||item.id>=0||ids.has(item.id))continue;
  const anchor=file.layers?.find(l=>l.id===item.anchorTextId);
  native.push({id:item.id,name:item.name,kind:'shape',shapeType:'rectangle',box:[...item.box],radii:[...item.radii],color:item.fill,issues:[],extracted:true,
   ...(anchor?{parentId:anchor.parentId,group:anchor.group,stackIndex:Number.isFinite(anchor.stackIndex)?anchor.stackIndex+.5:undefined}:{})});
  ids.add(item.id);
 }
 file.containers=native;
 return file;
}
