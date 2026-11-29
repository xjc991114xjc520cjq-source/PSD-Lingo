// Lossless top-level inheritance for one audit exchange only. Original requests
// remain authoritative for every page parser, cache and approval check.
function packPageData(entries){
 const sharedPageData={},pages={};
 if(entries.length>1)for(const [key,value]of Object.entries(entries[0].data)){const text=JSON.stringify(value);if(text!==undefined&&Buffer.byteLength(text)>=120&&entries.every(e=>Object.hasOwn(e.data,key)&&JSON.stringify(e.data[key])===text))sharedPageData[key]=value;}
 for(const e of entries)pages[e.key]={name:e.name,imageIndices:e.imageIndices,data:Object.fromEntries(Object.entries(e.data).filter(([key])=>!Object.hasOwn(sharedPageData,key)))};
 return {sharedPageData,pages};
}
module.exports={packPageData};
