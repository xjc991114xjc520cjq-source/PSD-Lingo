const fs=require('node:fs/promises'),path=require('node:path');
// Built-in macOS Foundation/osascript only: no Node, CLT or account required.
function script(){return `#!/bin/zsh
set -eu
/usr/bin/osascript -l JavaScript <<'SPARKIT_READONLY_DIAGNOSTICS'
ObjC.import('Foundation');
const home=ObjC.unwrap($.NSHomeDirectory()),fm=$.NSFileManager.defaultManager;
const scrub=${require('../services/diagnostic-schema.cjs').scrub.toString()};
function read(file){const data=$.NSData.dataWithContentsOfFile(file);if(!data||Number(data.length)>2097152)return null;const text=$.NSString.alloc.initWithDataEncoding(data,$.NSUTF8StringEncoding);return text?ObjC.unwrap(text):null;}
const result={schema:1,createdAt:new Date().toISOString(),platform:'darwin',os:ObjC.unwrap($.NSProcessInfo.processInfo.operatingSystemVersionString),readOnly:true,networkRequests:false,reports:[],notes:[]};
try{const queue=JSON.parse(read(home+'/Library/Application Support/PSD Lingo/diagnostics/cloud/reports.json')||'{}');
 result.reports=(Array.isArray(queue.reports)?queue.reports:[]).slice(-30).map(row=>{const v=row.value||{},out={};for(const key of ['id','version','operation','code','networkCode','nativePhase','phase'])out[key]=scrub(v[key],120);for(const key of ['message','stack'])out[key]=scrub(v[key],1800);out.at=Number(v.at)||0;out.taskCreated=!!v.taskId;out.synced=row.synced===true;return out;});
}catch{result.notes.push('诊断队列无法读取；未修改原文件');}
const proxy=read(home+'/Library/Application Support/io.github.clash-verge-rev.clash-verge-rev/clash-verge.yaml');result.existingLocalProxyConfigured=!!proxy&&/^mixed-port:\\s*[1-9]\\d{0,4}\\s*$/m.test(proxy);
const desktop=ObjC.unwrap($.NSSearchPathForDirectoriesInDomains(12,1,true).firstObject),output=desktop+'/Sparkit-启动诊断-'+Date.now()+'.json';
const text=$(JSON.stringify(result,null,2));if(!text.writeToFileAtomicallyEncodingError(output,true,$.NSUTF8StringEncoding,null))throw Error('无法写入桌面诊断文件');
'只读取证完成。桌面已生成 Sparkit-启动诊断 文件；请将该文件发给维护人员。未读取许可证、登录配置、提示词或客户文件。';
SPARKIT_READONLY_DIAGNOSTICS
`;}
async function generate(out){await fs.mkdir(out,{recursive:true});const file=path.join(out,'Sparkit-启动诊断.command');await fs.writeFile(file,script(),{mode:0o755});await fs.chmod(file,0o755);return file;}
module.exports={script,generate};
if(require.main===module)generate(path.resolve(process.argv[2]||'.')).then(file=>console.log(file)).catch(e=>{console.error(e.message);process.exitCode=1;});
