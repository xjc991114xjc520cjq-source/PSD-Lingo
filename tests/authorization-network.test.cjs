const test=require('node:test'),assert=require('node:assert/strict');
const {configuredMacProxy,createAuthorizationFetch}=require('../services/authorization-network.cjs');
const {Authorization}=require('../services/authorization.cjs');
test('Mac proxy uses only a valid active local port; other platforms and malformed configuration stay direct',async()=>{
 for(const [text,expected] of [['mixed-port: 7897','http://127.0.0.1:7897'],['mixed-port: 0',null],['mixed-port: 65536',null],['mixed-port: http://evil',null]])assert.equal(await configuredMacProxy({platform:'darwin',home:'/fixture',readFile:async()=>text}),expected);
 assert.equal(await configuredMacProxy({platform:'win32',readFile:async()=>{throw Error('must not read');}}),null);
});
test('connection fallback stays isolated, retains exact signed body and signal, and never retries HTTP or TLS errors',async()=>{
 let direct=0,proxied=0,options;const session={fromPartition:name=>{assert.equal(name,'sparkit-authorization-route');return {setProxy:async v=>assert.equal(v.proxyRules,'http://127.0.0.1:7897'),fetch:async(u,o)=>{proxied++;assert.equal(o,options);return new Response('{}');}};}};
 const make=error=>createAuthorizationFetch({serverUrl:'https://service.invalid',session,createFetch:s=>(...args)=>s.fetch(...args),discover:async()=> 'http://127.0.0.1:7897',fetch:async()=>{direct++;if(error)throw Error(error);return new Response('{}',{status:403});}});
 options={method:'POST',body:'signed bytes',signal:AbortSignal.timeout(5000)};
 assert.equal((await make('net::ERR_CONNECTION_CLOSED')('https://service.invalid/v1/challenge',options)).status,200);assert.equal(proxied,1);
 await assert.rejects(make('net::ERR_CERT_AUTHORITY_INVALID')('https://service.invalid',options));
 assert.equal((await make()('https://service.invalid',options)).status,403);assert.equal(proxied,1);
 await assert.rejects(make('net::ERR_CONNECTION_CLOSED')('https://unrelated.invalid',options));assert.equal(proxied,1);assert.equal(direct,4);
});
test('authorization network failure preserves valid lease, expires normally, roundtrips phase and cannot authorize a task',async()=>{
 let now=0;const a=new Authorization({config:{authorizationEnabled:true,serverUrl:'https://service.invalid'},now:()=>now,fetch:async()=>{throw Object.assign(Error('net::ERR_CONNECTION_CLOSED'),{code:-100});},helperFn:async()=>({signature:'fixture'})});
 a.license='fixture';a.lease={duration:1000,received:0,envelope:{},payload:{features:['codex-match'],leaseId:'fixture',serverTimeUtc:new Date().toISOString()}};
 try{await a.renew();assert(a.status().active);a.assert('codex-match');assert.equal(a.code,'AUTHORIZATION_NETWORK_UNAVAILABLE');now=1001;assert.throws(()=>a.assert('codex-match'));a.lease=null;
  let e;try{a.assert('codex-match');}catch(v){e=v;}const {errorDetails,restoreError}=require('../services/operation-error.cjs');const restored=restoreError({error:e.message,...errorDetails(e)});assert.equal(restored.nativePhase,'authorization');assert.equal(restored.code,'AUTHORIZATION_NETWORK_UNAVAILABLE');assert(!restored.message.includes('net::'));
 }finally{a.close();}
});
test('Mac diagnostic redaction removes home, mounted volume, application and temporary paths',()=>{
 const {diagnostic}=require('../services/diagnostic-schema.cjs');const r=diagnostic({error:Error('at /Users/private person/Documents/中文 文件.psb\nat /Volumes/客户卷/稿件.ai\nat /Applications/Sparkit.app/Contents/main.cjs\nat /private/tmp/secret')});const json=JSON.stringify(r);for(const text of ['private person','客户卷','Contents/main','tmp/secret'])assert(!json.includes(text));assert.deepEqual(diagnostic(r),r);
});
