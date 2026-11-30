'use strict';
// Prepare reviewable local assets only. This module neither reads keys nor signs or publishes.
const fs=require('node:fs/promises'),path=require('node:path');
const {archive}=require('./prepare-engine-channel.cjs'),{digest}=require('../../services/artcraft/engine-installer.cjs');
const config=require('../../services/artcraft/maintenance-config.cjs'),origins=require('../../services/artcraft/origins.cjs');
const {validateChannel}=require('../../services/artcraft/maintenance-protocol.cjs');
async function prepareCandidate({directory,sourceArchive,outputDirectory,previousChannel,revision,releaseTag,minimumClientVersion,notes}){
 if(!Number.isSafeInteger(revision)||revision<1||!/^[\w.-]+$/.test(releaseTag)||!/^\d+\.\d+\.\d+$/.test(minimumClientVersion))throw Error('候选版本参数无效');
 const previous=validateChannel(JSON.parse(await fs.readFile(previousChannel,'utf8')),config);
 if(revision<=previous.engines.photocraft.revision)throw Error('候选引擎版本必须增加');
 await fs.mkdir(outputDirectory,{recursive:true});
 const upstreamVersion=previous.engines.photocraft.upstreamVersion,version=upstreamVersion+'-sparkit.'+revision;
 const name='photocraft-'+version+'-windows-x64.zip',sourceName='photocraft-'+version+'-source.zip';
 const zip=path.join(outputDirectory,name),source=path.join(outputDirectory,sourceName);
 const files=await archive(directory,zip);await fs.copyFile(sourceArchive,source,require('node:fs').constants.COPYFILE_EXCL);
 for(const required of ['photocraft-cli.exe','photocraft.exe','LICENSE-MIT','LICENSE-APACHE','NOTICE','SPARKIT-NOTICE.txt'])if(!files.some(f=>f.path===required))throw Error('候选包缺少 '+required);
 const base='https://github.com/'+config.repository+'/releases/download/'+releaseTag+'/';
 const photo={kind:'photocraft',name:origins.photocraft.name,upstreamVersion,revision,version,executable:'photocraft-cli.exe',releaseTag,url:base+name,size:(await fs.stat(zip)).size,sha256:await digest(zip),binarySha256:files.find(f=>f.path==='photocraft-cli.exe').sha256,files,sourceUrl:base+sourceName,sourceSha256:await digest(source),origin:origins.photocraft,minimumClientVersion,notes};
 const payload={schema:1,channelId:config.channelId,generation:previous.generation+1,publishedAtUtc:new Date().toISOString(),engines:{photocraft:photo,vectorcraft:previous.engines.vectorcraft}};
 await fs.writeFile(path.join(outputDirectory,'engines.unsigned.json'),JSON.stringify(payload,null,2)+'\n',{flag:'wx'});
 const hashes=[];for(const file of [name,sourceName,'engines.unsigned.json'])hashes.push(await digest(path.join(outputDirectory,file))+'  '+file);
 await fs.writeFile(path.join(outputDirectory,'SHA256SUMS.txt'),hashes.join('\n')+'\n',{flag:'wx'});
 return {signed:false,published:false,payload,assets:[name,sourceName]};
}
if(require.main===module)fs.readFile(process.argv[2],'utf8').then(JSON.parse).then(prepareCandidate).then(v=>console.log(JSON.stringify({signed:v.signed,published:v.published,assets:v.assets}))).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={prepareCandidate};
