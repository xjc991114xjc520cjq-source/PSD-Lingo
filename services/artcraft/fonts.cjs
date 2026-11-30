'use strict';
// VectorCraft identifies a native face by canonical family + style, PhotoCraft also reports PS names.
async function readCatalog(session,kind){
 const command=kind==='photocraft'?'type.fonts':'text.fontList',all=await session.execute(command,{}),faces=[];
 if(!Array.isArray(all.families))throw Error('制作引擎未返回字体家族');
 for(const family of all.families){
  const result=await session.execute(command,{family});
  if(kind==='photocraft')for(const face of result.faces||[])faces.push({name:face.family+' · '+face.style+(face.postscriptName?' · '+face.postscriptName:''),family:face.family,style:face.style,postscriptName:face.postscriptName,weight:face.weight,italic:face.italic,identity:face.postscriptName?'postscript-with-family':'family-style'});
  else for(const style of result.styles||[])faces.push({name:family+' · '+style,family,style,identity:'family-style'});
 }
 const unique=new Map(),ambiguous=new Set();for(const face of faces){const previous=unique.get(face.name);if(previous&&JSON.stringify(previous)!==JSON.stringify(face))ambiguous.add(face.name);unique.set(face.name,face);}
 if(!faces.length||faces.some(f=>typeof f.name!=='string'||!f.name||!f.family||!f.style))throw Error('制作引擎字体款式缺失');
 const catalog=[...unique.values()].filter(f=>!ambiguous.has(f.name));catalog.excluded=[...ambiguous];return catalog;
}
class FontCatalog{
 constructor({createSession}){this.createSession=createSession;this.cache=new Map();this.pending=new Map();}
 async get(kind,{refresh=false}={}){
  if(!refresh&&this.cache.has(kind))return structuredClone(this.cache.get(kind));
  if(this.pending.has(kind))return structuredClone(await this.pending.get(kind));
  const task=(async()=>{const session=await this.createSession(kind);try{const catalog=await readCatalog(session,kind);this.cache.set(kind,catalog);return catalog;}finally{session.close();}})();
  this.pending.set(kind,task);try{return structuredClone(await task);}finally{this.pending.delete(kind);}
 }
}
module.exports={FontCatalog,readCatalog};
