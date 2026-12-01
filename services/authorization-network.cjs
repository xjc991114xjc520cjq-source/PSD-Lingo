const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const connectionFailure=e=>/net::ERR_(CONNECTION_(CLOSED|RESET|REFUSED|TIMED_OUT)|TIMED_OUT|NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|PROXY_CONNECTION_FAILED)|ECONNRESET|ECONNREFUSED|ETIMEDOUT/.test(String(e?.message||''));
// Read only the active local application's port, never subscriptions or credentials.
async function configuredMacProxy({platform=process.platform,home=os.homedir(),readFile=fs.readFile}={}){
 if(platform!=='darwin')return null;
 try{const text=await readFile(path.join(home,'Library/Application Support/io.github.clash-verge-rev.clash-verge-rev/clash-verge.yaml'),'utf8');const m=/^mixed-port:\s*(\d{1,5})\s*$/m.exec(text),port=Number(m?.[1]);return port>0&&port<=65535?'http://127.0.0.1:'+port:null;}catch{return null;}
}
function createAuthorizationFetch({serverUrl,fetch,session,discover=configuredMacProxy,onRoute=()=>{},createFetch=s=>require('./electron-fetch.cjs').createElectronFetch({net:require('electron').net,session:s})}){
 const origin=new URL(serverUrl).origin;let fallback,fallbackFetch,usingProxy=false;
 return async(url,options)=>{
  // The isolated route is never used for model traffic or unrelated endpoints.
  if(new URL(url).origin!==origin)return fetch(url,options);
  if(usingProxy){try{return await fallbackFetch(url,options);}catch(e){usingProxy=false;throw e;}}
  const directTimeout=AbortSignal.timeout(5000);
  try{return await fetch(url,{...options,signal:options?.signal?AbortSignal.any([options.signal,directTimeout]):directTimeout});}catch(e){
   if((!connectionFailure(e)&&!directTimeout.aborted)||options?.signal?.aborted)throw e;
   const proxy=await discover();if(!proxy)throw e;
   fallback??=session.fromPartition('sparkit-authorization-route');
   await fallback.setProxy({mode:'fixed_servers',proxyRules:proxy,proxyBypassRules:'<-loopback>'});
   fallbackFetch??=createFetch(fallback);
   onRoute('configured-local-proxy');
   const response=await fallbackFetch(url,options);usingProxy=true;return response;
  }
 };
}
module.exports={connectionFailure,configuredMacProxy,createAuthorizationFetch};
