// ExtendScript: reopen can renumber IDs; require the original name and full rectangle.
// A unique geometric match is the only fallback, never the first same-name layer.
const native=String.raw`
function findBoardRecord(d,b){var exact=null,matches=[];for(var i=0;i<d.layers.length;i++){var l=d.layers[i];if(l.typename!=='LayerSet')continue;if(b.id!==undefined&&l.id===b.id)exact=l;try{if(l.name===b.name&&near(rect(l),b.box))matches.push(l);}catch(_){}}
 if(exact){if(exact.name!==b.name||!near(rect(exact),b.box))throw Error('画板身份与名称或范围不符：'+b.name);return exact;}
 if(matches.length!==1)throw Error('画板身份失效或范围不唯一：'+b.name);return matches[0];}
`;
module.exports={native};
