// Environmental setup and explicit user interaction are not product faults.
// Unknown errors remain reportable; ENOENT alone is not proof of a missing app.
function reportingPolicy(input={}){
 const e=input.error||{},code=String(input.code||e.code||'').toUpperCase(),message=String(input.message||e.message||e||'');
 if(input.question||input.requiresAnswer===true||['USER_QUESTION','USER_INPUT_REQUIRED','TASK_INTERRUPTED','USER_CANCELLED','ABORT_ERR'].includes(code))return {report:false,reason:'user-action'};
 if((!input.nativePhase&&!e.nativePhase)&&/^(?:E(?:CONNRESET|CONNREFUSED|CONNABORTED|NOTFOUND|AI_AGAIN|NETUNREACH|HOSTUNREACH|TIMEDOUT)|ERR_(?:NETWORK|INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION_\w+)|UND_ERR_(?:CONNECT_TIMEOUT|SOCKET))$/.test(code)||/\b(?:fetch failed|failed to fetch|network (?:error|unavailable)|net::ERR_|socket hang up)\b|网络(?:连接)?(?:错误|失败|中断|不可用)|无法连接(?:网络|互联网)|断网/.test(message))return {report:false,reason:'network'};
 if(/^(?:(?:LOCAL_)?CODEX_NOT_(?:INSTALLED|FOUND)|(?:APPLICATION|APP|ENGINE|EXECUTABLE)_NOT_(?:INSTALLED|FOUND))$/.test(code)||/(?:未安装|没有安装|尚未安装|未找到|找不到|不存在|请先安装)[^\n]{0,35}(?:Photoshop|Illustrator|Codex|PhotoCraft|VectorCraft|pwsh(?:\.exe)?|制作引擎)|(?:Photoshop|Illustrator|Codex|PhotoCraft|VectorCraft)[^\n]{0,35}(?:未安装|没有安装|尚未安装|可执行文件不存在|可执行文件未找到|程序已不存在)|(?:ENOENT|no such file)[^\n]*(?:codex|photocraft|vectorcraft|photoshop|illustrator)(?:\.exe)?/i.test(message))return {report:false,reason:'missing-software'};
 return {report:true,reason:'product-error'};
}
function resultFailures(value,depth=0){if(!value||typeof value!=='object'||depth>4||value.selectionRequired||value.question||value.cancelled||value.canceled||value.interrupted)return [];const rows=[];if(value.error||value.ok===false||Number(value.failed)>0||value.qualityPassed===false)rows.push({message:String(value.error||value.message||'软件操作返回失败'),code:value.code||value.errorCode});for(const item of Array.isArray(value.results)?value.results:[]){if(item?.error)rows.push({message:String(item.error),code:item.code});}if(value.operationResult)rows.push(...resultFailures(value.operationResult,depth+1));return rows;}
module.exports={reportingPolicy,resultFailures};
