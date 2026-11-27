'use strict';
function snapshot(metadata){
 const tree=nodes=>(nodes||[]).map(n=>({id:n.id,name:n.name,kind:n.kind,visible:n.visible,locked:n.locked,blend:n.blend,clipped:n.clipped,hasMask:n.hasMask,hasVectorMask:n.hasVectorMask,artboard:n.artboard,children:tree(n.children)}));
 return {width:metadata.width,height:metadata.height,mode:metadata.colorMode,depth:metadata.bitsPerChannel,boards:metadata.artboards,tree:tree(metadata.raw.layers),layers:metadata.layers.map(l=>({id:l.id,original:l.original,box:l.box,hidden:l.hidden,locked:l.locked,runs:l.engineRuns,transform:l.engineText.transform,paragraphs:l.engineText.paragraphs}))};
}
function assertSnapshot(expected,actual,at='document'){
 if(typeof expected==='number'&&typeof actual==='number'&&Number.isFinite(expected)&&Number.isFinite(actual)&&Math.abs(expected-actual)<=.05)return;
 if(expected===actual)return;
 if(expected&&actual&&typeof expected==='object'&&typeof actual==='object'&&Array.isArray(expected)===Array.isArray(actual)){
  const keys=[...new Set([...Object.keys(expected),...Object.keys(actual)])];
  for(const key of keys)assertSnapshot(expected[key],actual[key],at+'.'+key);return;
 }
 throw Error('原生文件保存重开后结构、样式或位置变化：'+at);
}
module.exports={snapshot,assertSnapshot};
