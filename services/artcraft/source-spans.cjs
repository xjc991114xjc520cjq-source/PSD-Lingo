'use strict';
// Reuse the application's Adobe character correspondence, with UTF-16 offsets
// converted into whole Unicode characters before passing native run contracts.
const characterMap=require('node:vm').runInNewContext(require('../../text-style-map.cjs').styleMapNative+'\ncharacterMap');
function spansFor(original,target){
 const map=characterMap(original,target),spans=[];let offset=0;
 for(const text of target){let from=map[offset];if(from>0&&/[\uDC00-\uDFFF]/.test(original[from])&&/[\uD800-\uDBFF]/.test(original[from-1]))from--;const last=spans.at(-1);if(last?.sourceStart===from)last.text+=text;else spans.push({text,sourceStart:from});offset+=text.length;}
 return spans;
}
module.exports={spansFor};
