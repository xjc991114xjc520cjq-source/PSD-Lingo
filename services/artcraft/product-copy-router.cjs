'use strict';
// Continuations retain both providers. Backend selection cannot reroute an existing scan.
function productCopyRouter(adobe,artcraft){return {
 capture(ids){return {schema:2,adobe:adobe.capture(ids),artcraft:artcraft.capture(ids)};},
 restore(value){if(value?.schema===2){adobe.restore(value.adobe);artcraft.restore(value.artcraft);}else adobe.restore(value);},
 inspect(args){return (args.metadata?.backend==='artcraft'?artcraft:adobe).inspect(args);},
 run(args){return (artcraft.capture([args.plan.productCopyScanId]).scans.length?artcraft:adobe).run(args);}
};}
module.exports={productCopyRouter};
