const {test}=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const {startCodexSession}=require('../services/codex-session-start.cjs');
const {CodexAppSession}=require('../services/codex-app-session.cjs');
function childFixture(){const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.stdin=new Writable({write(_c,_e,cb){cb();}});child.kill=()=>{};return child;}
test('process exit retains bounded redacted stderr, exit status and pending request cause',async()=>{
 const child=childFixture(),events=[],env={PRIVATE_TOKEN:'very-secret-value'};
 const app=new CodexAppSession({executable:'fixture',env,spawnFn:()=>child,onEvent:(m,p)=>events.push([m,p])});
 const pending=app.initialize();child.stderr.write('x'.repeat(12000)+'\nError loading config: token=very-secret-value url=https://user:pass@host/path?key=abc\n');child.emit('close',23,null);
 await assert.rejects(pending,e=>{assert.equal(e.code,'CODEX_PROCESS_EXIT');assert.equal(e.exitCode,23);assert.match(e.message,/exit=23/);assert.match(e.message,/Error loading config/);assert.doesNotMatch(e.message,/very-secret|user:pass|key=abc/);assert.ok(e.message.length<1000);return true;});
 await assert.rejects(app.request('config/read',{}),/exit=23/);assert.equal(events.length,1);assert.equal(app.pending.size,0);assert.equal(app.stderrTail,'');
});
test('startup exit chooses a different native CLI once with identical environment and hooks',async()=>{
 const calls=[],apps=[],env={CODEX_HOME:'same-login',Path:'native-path',OPENAI_API_KEY:'ignored-by-transport'},onRequest=()=>{};
 const r=await startCodexSession({executable:'old.exe',env,onRequest},{validate:async()=>{},discover:async o=>{assert.equal(o.env,env);return {path:'old.exe',candidates:['old.exe','new.exe']};},createSession:o=>{calls.push(o);const app={closed:false,initialize:async()=>{if(o.executable==='old.exe')throw Object.assign(Error('exit'),{code:'CODEX_PROCESS_EXIT'});},close(){this.closed=true;}};apps.push(app);return app;}});
 assert.deepEqual(calls.map(c=>c.executable),['old.exe','new.exe']);assert.ok(calls.every(c=>c.env===env&&c.onRequest===onRequest));assert.equal(apps[0].closed,true);assert.equal(r.app.closed,false);assert.equal(r.recovered,true);
});
test('missing saved executable recovers before starting a process; bad config never switches CLI',async()=>{
 const spawned=[];const result=await startCodexSession({executable:'missing'},{validate:async p=>{if(p==='missing')throw Error('保存的 Codex 程序已不存在');},discover:async()=>({path:'current'}),createSession:o=>{spawned.push(o.executable);return {initialize:async()=>{},close(){}};}});
 assert.equal(result.executable,'current');assert.deepEqual(spawned,['current']);
 await assert.rejects(startCodexSession({executable:'configured',env:{TOKEN:'private-token'}},{validate:async()=>{},discover:()=>assert.fail('No recovery on config/auth errors'),createSession:()=>({initialize:async()=>{throw Error('Invalid config token=private-token');},close(){}})}),e=>{assert.doesNotMatch(e.message,/private-token/);assert.match(e.message,/Invalid config/);return true;});
});
test('startup candidate attempts are bounded; successful initialization does not replay later requests',async()=>{
 let starts=0;await assert.rejects(startCodexSession({executable:'old'},{validate:async()=>{},discover:async()=>({path:'a',candidates:['a','b','c','d']}),createSession:()=>{starts++;return {initialize:async()=>{throw Object.assign(Error('failed'),{code:'EPERM'});},close(){}};}}),/初始化失败/);assert.equal(starts,3);
 starts=0;const r=await startCodexSession({executable:'valid'},{validate:async()=>{},discover:()=>assert.fail('No discovery after handshake'),createSession:()=>{starts++;return {initialize:async()=>{},request:async()=>{throw Object.assign(Error('write interrupted'),{code:'EPIPE'});},close(){}};}});await assert.rejects(r.app.request('turn/start',{}),/write interrupted/);assert.equal(starts,1);
});
test('cancellation closes pending initialization and never launches an alternative',async()=>{
 const controller=new AbortController();let closed=0;
 const pending=startCodexSession({executable:'current'},{signal:controller.signal,validate:async()=>{},discover:()=>assert.fail('No fallback after cancellation'),createSession:()=>{let reject;return {initialize:()=>new Promise((_r,j)=>{reject=j;queueMicrotask(()=>controller.abort(Error('cancelled')));}),close(){closed++;reject?.(Error('closed'));}};}});
 await assert.rejects(pending,/cancelled/);assert.ok(closed>0);
});

test('transport bounds individual JSON frames rather than a coalesced chunk',async()=>{
 const child=childFixture(),events=[];
 const app=new CodexAppSession({executable:'fixture',env:{},spawnFn:()=>child,onEvent:(m,p)=>events.push([m,p])});
 const line=JSON.stringify({method:'fixture',params:{text:'x'.repeat(17*1024*1024)}})+'\n';
 child.stdout.emit('data',line+line);
 assert.equal(app.closed,false);assert.equal(events.length,2);app.close();
});
test('oversized fragmented frame closes with the original cause and clears pending requests',async()=>{
 const child=childFixture();const app=new CodexAppSession({executable:'fixture',env:{},spawnFn:()=>child});
 const pending=app.request('thread/resume',{threadId:'fixture'});
 child.stdout.emit('data','x'.repeat(17*1024*1024));child.stdout.emit('data','x'.repeat(17*1024*1024));
 await assert.rejects(pending,{code:'CODEX_FRAME_TOO_LARGE'});
 await assert.rejects(app.request('thread/start',{}),{code:'CODEX_FRAME_TOO_LARGE'});assert.equal(app.pending.size,0);
});
