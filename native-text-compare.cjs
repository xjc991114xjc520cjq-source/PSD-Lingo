const nativeTextCompare=String.raw`
// textClickPoint is a document-relative percentage, not a glyph position.
// Check real ink separately; retain transform and textShape checks.
function nativeInkSame(a,b,tolerance){if(!a||!b||a.length!==4||b.length!==4)return false;for(var i=0;i<4;i++)if(!isFinite(a[i])||!isFinite(b[i])||Math.abs(a[i]-b[i])>tolerance)return false;return true;}
function nativeStyleDifferences(a,b,path,result){result=result||[];if(result.length>=12||compatible(a,b,path))return result;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(var k in a)if(a.hasOwnProperty(k)){if(path===''&&(k==='textKey'||k==='bounds'||k==='boundingBox'||k==='textClickPoint'))continue;if(k==='fontAvailable')continue;if((k==='leading'||k==='impliedLeading')&&effectiveAutoLeading(a)===true&&effectiveAutoLeading(b)===true)continue;nativeStyleDifferences(a[k],b[k],path+'.'+k,result);if(result.length>=12)break;}}else result.push(path||'$');return result;}

// Photoshop can split equivalent ranges at paragraph boundaries. Compare every
// visible character; ignore only its implicit single terminator, never glyph styles.
function visibleTextDescriptor(t,target){var out={},n=target.length;for(var k in t)if(t.hasOwnProperty(k))out[k]=t[k];var keys=['textStyleRange','paragraphStyleRange'];for(var ki=0;ki<keys.length;ki++){var key=keys[ki],ranges=t[key];if(!ranges||!ranges.length)continue;ranges=compactStyleRanges(ranges,key);var list=[],pos=0;for(var i=0;i<ranges.length;i++){var r=ranges[i];if(r.from<0||r.to<=r.from||r.to>n+1||r.from>n)throw Error('原生样式范围无效');if(r.from===n)continue;if(r.from!==pos)throw Error('原生样式存在缺口或重叠');for(var j=r.from;j<Math.min(n,r.to);j++){var copy={};for(var p in r)if(r.hasOwnProperty(p))copy[p]=r[p];copy.from=j;copy.to=j+1;list.push(copy);}pos=Math.min(n,r.to);}if(key!=='kerningRange'&&pos!==n)throw Error('原生样式未覆盖全部字符');out[key]=list;}return out;}
function visibleTextSame(before,after,target){try{return compatible(visibleTextDescriptor(before,target),visibleTextDescriptor(after,target),'');}catch(_){return false;}}
`;
module.exports={nativeTextCompare};
