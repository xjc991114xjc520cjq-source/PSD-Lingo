'use strict';
function snapshot(metadata){
 const tree=nodes=>(nodes||[]).map(n=>({...n,children:tree(n.children)}));
 return {width:metadata.width,height:metadata.height,mode:metadata.colorMode,depth:metadata.bitsPerChannel,boards:metadata.artboards,tree:tree(metadata.raw.layers),nativeVectorRoots:metadata.nativeVectorRoots,nativeVectorThreads:metadata.nativeVectorThreads,nativePhotoShapes:metadata.nativePhotoShapes,layers:metadata.layers.map(l=>({id:l.id,original:l.original,box:l.box,hidden:l.hidden,locked:l.locked,runs:l.engineRuns,transform:l.transform,paragraphs:l.paragraphs,node:l.engineNode}))};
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
