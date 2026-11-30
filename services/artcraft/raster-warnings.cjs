'use strict';
// These are the engine's documented consequences of writing a flattened raster,
// not warnings from native save/reopen. All other format/color losses stay fatal.
function assertRasterWarnings(warnings,format){
 const unexpected=(warnings||[]).filter(w=>!(typeof w==='string'&&(/^\d+ layer\(s\) flattened; layers, masks and blend modes are not kept$/.test(w)||format==='jpg'&&['lossy compression','transparency composited over white for Jpeg'].includes(w))));
 if(unexpected.length)throw Error('ArtCraft 交付图片报告格式差异：'+unexpected.join('；'));
}
module.exports={assertRasterWarnings};
