const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
// The .NET COM bridge cannot resolve legacy long script filenames. Keep the
// recorded script in its task directory; only its invocation copy is temporary.
async function prepareBridgeScript(directory,source,{tempDirectory=os.tmpdir()}={}){
 await fs.mkdir(directory,{recursive:true});const recorded=path.resolve(directory,'illustrator.jsx'),bytes='\uFEFF'+source;
 await fs.writeFile(recorded,bytes,'utf8');
 if(recorded.length<240)return {file:recorded,cleanup:async()=>{}};
 const stage=path.join(tempDirectory,'sparkit-ai-'+randomUUID()+'.jsx');
 if(path.resolve(stage).length>=240)throw Error('Illustrator 桥接脚本路径过长，当前临时目录也过长；脚本尚未提交，请将任务临时目录设为较短的本地路径');
 await fs.mkdir(tempDirectory,{recursive:true});await fs.writeFile(stage,bytes,{encoding:'utf8',flag:'wx'});
 return {file:stage,cleanup:()=>fs.unlink(stage).catch(e=>{if(e.code!=='ENOENT')throw e;})};
}
module.exports={prepareBridgeScript};
