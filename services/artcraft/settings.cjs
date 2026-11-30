'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
function validateBackend(value){if(!['adobe','artcraft'].includes(value))throw Error('请选择 Adobe 或 ArtCraft 制作引擎');return value;}
class BackendSettings{
 constructor(directory){this.file=path.join(directory,'document-backend.json');this.pending=Promise.resolve();}
 async read(){try{const value=JSON.parse(await fs.readFile(this.file,'utf8'));return {backend:validateBackend(value.backend),executables:validatePaths(value.executables)};}catch(error){if(error.code==='ENOENT')return {backend:'adobe',executables:{}};throw Error('制作引擎设置无法读取，请重新保存选择：'+error.message);}}
 async get(){await this.pending;return this.read();}
 save(value){const action=this.pending.then(async()=>{const old=await this.read(),backend=value?.backend===undefined?old.backend:validateBackend(value.backend),executables={...old.executables,...validatePaths(value?.executables)};await fs.mkdir(path.dirname(this.file),{recursive:true});const temp=this.file+'.'+crypto.randomUUID()+'.tmp';try{await fs.writeFile(temp,JSON.stringify({schema:2,backend,executables})+'\n');await fs.rename(temp,this.file);}finally{await fs.rm(temp,{force:true});}return {backend,executables};});this.pending=action.catch(()=>{});return action;}
}
function validatePaths(value){if(value===undefined)return {};if(!value||typeof value!=='object'||Array.isArray(value))throw Error('引擎安装路径无效');const result={};for(const [kind,file] of Object.entries(value)){if(!['photocraft','vectorcraft'].includes(kind))throw Error('未知 ArtCraft 引擎');result[kind]=require('./executables.cjs').executableFor(kind,{executables:{[kind]:file},env:{}});if(typeof file!=='string'||!file)throw Error('引擎安装路径无效');}return result;}
module.exports={BackendSettings,validateBackend};
