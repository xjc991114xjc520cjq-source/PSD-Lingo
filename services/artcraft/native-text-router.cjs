'use strict';
// A scan stays owned by its original provider across backend selection and restoration.
function nativeTextRouter(adobe,artcraft){
 const craftOwns=id=>String(id).startsWith('craft-native:')||artcraft.capture([id]).scans.length>0;
 return {
  capture(ids){return {schema:2,adobe:adobe.capture(ids),artcraft:artcraft.capture(ids)};},
  restore(value){if(value?.schema===2){adobe.restore(value.adobe);artcraft.restore(value.artcraft);}else adobe.restore(value);},
  inspect(args){return (args.metadata?.backend==='artcraft'?artcraft:adobe).inspect(args);},
  run(args){return (craftOwns(args.plan.nativeTextScanId)?artcraft:adobe).run(args);}
 };
}
module.exports={nativeTextRouter};
