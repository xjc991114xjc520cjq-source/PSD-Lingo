'use strict';
function assertSource(metadata,edit){
 const layer=metadata.layers.find(l=>l.id===edit.layerId);
 if(!layer||layer.original!==edit.original||layer.font!==edit.font)throw Error('字体修改的原始对象已变化');
 if(!layer.supported){
  // A mixed source is intentionally excluded from ordinary replacement. Font
  // changes retain every source run and use the same native eligibility checks.
  require('./mixed-text.cjs').validate([{layerId:layer.id,original:layer.original,target:layer.original,anchor:'left',scale:1,reason:'Validate unchanged mixed source for typography',spans:(layer.mixedStyleRuns||[]).map(r=>({text:layer.original.slice(r.from,r.to),sourceStart:r.from}))}],metadata);
 }
 return layer;
}
module.exports={assertSource};
