const {Writable}=require('node:stream');

// Electron 35 net.fetch constructs Response in an unguarded event callback.
// Invalid native status/headers must reject the request, never escape that event
// into the application's uncaughtException handler.
function createElectronFetch({net,session}={}){
 return async function electronFetch(input,init){
  const request=new Request(input,init);
  if(!/^https?:$/.test(new URL(request.url).protocol))throw new TypeError('仅支持 HTTP/HTTPS 网络请求');
  if(request.signal.aborted)throw request.signal.reason;
  return new Promise((resolve,reject)=>{
   let native,controller,finished=false;
   const cleanup=()=>request.signal.removeEventListener('abort',abort);
   const stop=()=>{try{native?.abort();}catch{}};
   const fail=error=>{if(finished)return;finished=true;cleanup();reject(error);try{controller?.error(error);}catch{}stop();};
   const abort=()=>fail(request.signal.reason||new DOMException('请求已取消','AbortError'));
   try{
    const origin=request.headers.get('origin')||undefined;
    native=net.request({url:request.url,method:request.method,session,origin,credentials:request.credentials==='same-origin'&&!origin?'include':request.credentials,cache:request.cache,redirect:request.redirect,referrerPolicy:request.referrerPolicy});
    native.on('error',fail);
    native.on('redirect',(status,method,url,headers)=>{
     if(request.redirect!=='manual'||finished)return;
     try{const value=new Response(null,{status,headers:{...headers,location:url}});finished=true;cleanup();resolve(value);stop();}catch(e){fail(e);}
    });
    native.on('response',incoming=>{
     // Attach the error listener before validation and before aborting a bad response.
     incoming.on('error',fail);
     if(finished){stop();return;}
     try{
      const status=incoming.statusCode;
      if(!Number.isInteger(status)||status<200||status>599){const e=new TypeError('网络响应状态无效（'+String(status)+'），请稍后重试');e.code='ERR_INVALID_HTTP_RESPONSE';throw e;}
      const headers=new Headers();for(const [key,value] of Object.entries(incoming.headers))headers.set(key,Array.isArray(value)?value.join(', '):value);
      const empty=request.method==='HEAD'||[204,205,304].includes(status);
      let body=null;
      if(!empty){
       incoming.pause();
       body=new ReadableStream({start(c){controller=c;},pull(){incoming.resume();},cancel(){finished=true;cleanup();stop();}});
       incoming.on('data',chunk=>{if(finished)return;try{controller.enqueue(new Uint8Array(chunk));if(controller.desiredSize<=0)incoming.pause();}catch(e){fail(e);}});
      }
      incoming.on('end',()=>{if(finished)return;finished=true;cleanup();controller?.close();});
      incoming.on('aborted',()=>fail(new TypeError('网络响应中断')));
      incoming.on('close',()=>{if(!finished)fail(new TypeError('网络响应提前关闭'));});
      const value=new Response(body,{status,statusText:incoming.statusMessage,headers});
      Object.defineProperty(value,'url',{value:incoming.url||request.url});
      resolve(value);
      if(empty)incoming.resume();
     }catch(e){fail(e);}
    });
    request.signal.addEventListener('abort',abort,{once:true});
    if(request.signal.aborted){abort();return;}
    for(const [key,value] of request.headers)native.setHeader(key,value);
    if(request.body)request.body.pipeTo(Writable.toWeb(native)).catch(fail);
    else native.end();
   }catch(e){fail(e);}
  });
 };
}
module.exports={createElectronFetch};
