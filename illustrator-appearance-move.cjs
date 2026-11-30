// A temporary native symbol supplies a local coordinate system for opacity masks.
// Expand it back to editable artwork immediately; no raster flattening or live
// symbol definitions remain in the saved document.
const nativeAppearanceMove=String.raw`
function moveAppearance(d,items,dx,dy,folder){
 for(var i=0;i<items.length;i++){
  var item=items[i],b=item.visibleBounds,symbol=d.symbols.add(item,SymbolRegistrationPoint.SYMBOLTOPLEFTPOINT),instance=null;
  try{instance=d.symbolItems.add(symbol);instance.move(item,ElementPlacement.PLACEBEFORE);var ib=instance.visibleBounds;instance.translate(b[0]+dx-ib[0],b[1]+dy-ib[1]);item.remove();instance.breakLink();instance=null;}
  finally{if(instance)try{instance.remove();}catch(e){}symbol.remove();}
 }
}
`;
module.exports={nativeAppearanceMove};
