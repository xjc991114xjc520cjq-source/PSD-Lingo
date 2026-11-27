'use strict';
const path=require('node:path');
function executableFor(kind,{executables={},env=process.env}={}){
 if(!['photocraft','vectorcraft'].includes(kind))throw Error('未知 ArtCraft 引擎');
 const explicit=executables[kind]||env[kind==='photocraft'?'SPARKIT_PHOTOCRAFT_EXE':'SPARKIT_VECTORCRAFT_EXE'];
 const file=explicit||path.join(env.ARTCRAFT_HOME||'D:/ArtCraft',kind==='photocraft'?'PhotoCraft':'VectorCraft',kind+'-cli.exe');
 if(typeof file!=='string'||!path.isAbsolute(file)||/[\r\n\0]/.test(file)||path.extname(file).toLowerCase()!=='.exe')throw Error('ArtCraft 引擎程序路径必须是本机绝对 EXE 路径');
 return path.normalize(file);
}
module.exports={executableFor};
