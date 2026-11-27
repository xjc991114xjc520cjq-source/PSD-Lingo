// One document-scoped namespace for all virtual objects. Native positive IDs stay untouched.
function nextVirtualId(file){let next=0;for(const items of [file.layers,file.containers,file.extractedContainers])for(const item of items||[])if(Number.isSafeInteger(item.id)&&item.id<next)next=item.id;return next-1;}
module.exports={nextVirtualId};
