'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
function validateBackend(value){if(!['adobe','artcraft'].includes(value))throw Error('请选择 Adobe 或 ArtCraft 制作引擎');return value;}
class BackendSettings{
 constructor(directory){this.file=path.join(directory,'document-backend.json');this.pending=Promise.resolve();}
 async get(){await this.pending;try{const value=JSON.parse(await fs.readFile(this.file,'utf8'));return {backend:validateBackend(value.backend)};}catch(error){if(error.code==='ENOENT')return {backend:'adobe'};throw Error('制作引擎设置无法读取，请重新保存选择：'+error.message);}}
 save(value){const action=this.pending.then(async()=>{const backend=validateBackend(value?.backend);await fs.mkdir(path.dirname(this.file),{recursive:true});const temp=this.file+'.'+crypto.randomUUID()+'.tmp';try{await fs.writeFile(temp,JSON.stringify({schema:1,backend})+'\n');await fs.rename(temp,this.file);}finally{await fs.rm(temp,{force:true});}return {backend};});this.pending=action.catch(()=>{});return action;}
}
module.exports={BackendSettings,validateBackend};
