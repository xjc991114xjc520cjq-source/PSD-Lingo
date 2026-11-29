// Adjustment effects have no independently positionable pixel rectangle.
const adjustmentKinds=new Set(['ADJUSTMENT','BLACKANDWHITE','BRIGHTNESSCONTRAST','CHANNELMIXER','COLORBALANCE','COLORLOOKUP','CURVES','EXPOSURE','GRADIENTMAP','HUESATURATION','INVERSION','LEVELS','PHOTOFILTER','POSTERIZE','SELECTIVECOLOR','THRESHOLD','VIBRANCE']);
function isAdjustment(o){return o?.kind==='adjustment'||adjustmentKinds.has(String(o?.nativeKind||'').replace(/^LayerKind\./i,'').replace(/[^a-z]/gi,'').toUpperCase());}
function hasExactGeometry(o){const b=o?.localBox||o?.box;return !!o&&!isAdjustment(o)&&o.boundsExact!==false&&o.layoutEligible!==false&&Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0;}
module.exports={isAdjustment,hasExactGeometry};
