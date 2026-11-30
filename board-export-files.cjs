// Use names for user-facing files; keep board IDs/keys in receipts for identity.
const nativeJpegNames=String.raw`
function deliveryJpegNames(boards){var used={},names=[];for(var i=0;i<boards.length;i++){var stem=String(boards[i].name||'').replace(/[<>:"\/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,120)||'SKU-'+(i+1);if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(stem))stem='SKU-'+stem;var file=stem+'.jpg',n=2;while(used['$'+file.toLowerCase()])file=stem+'-'+(n++)+'.jpg';used['$'+file.toLowerCase()]=true;names.push(file);}return names;}
`;
const namesFunction=new Function(nativeJpegNames+';return deliveryJpegNames;')();
function boardFiles(boards){const names=namesFunction(boards);return boards.map((b,i)=>({...b,file:names[i]}));}
module.exports={boardFiles,nativeJpegNames};
