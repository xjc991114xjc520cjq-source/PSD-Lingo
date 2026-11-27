// Own each UI action across awaits. Journal persistence may overlap the next action,
// but its operation list and final snapshot must already be sealed.
export function createWorkActionSessions({snapshot,begin,finish,clone=v=>structuredClone(v)}){
 let current=null,invoking=null,bodyTail=Promise.resolve();
 function track(method,input,execute){
  const owner=current;if(!owner)return null;
  const operation={method,input:clone(input),durationMs:0},started=Date.now();owner.operations.push(operation);
  let pending;pending=(async()=>{try{const result=await Promise.resolve().then(()=>execute(input));operation.result=clone(result);return result;}catch(e){operation.error=e.message;throw e;}finally{operation.durationMs=Date.now()-started;owner.pending.delete(pending);}})();
  owner.pending.add(pending);pending.catch(()=>{});return pending;
 }
 async function run(fn,options){
  // Only synchronous composition belongs to the current action. A later UI event
  // gets its own owner, even if the previous callback or journal is still pending.
  if(invoking)return fn();
  const previous=bodyTail;let release;const done=new Promise(resolve=>{release=resolve;});bodyTail=previous.then(()=>done);
  await previous;
  const session={operations:[],pending:new Set()};current=session;let id,result,failure;
  try{
   const before=snapshot();id=await begin({...options,before});
   let value;invoking=session;try{value=fn();}catch(e){failure=e;}finally{invoking=null;}
   if(!failure)try{result=await value;}catch(e){failure=e;}
   while(session.pending.size)await Promise.allSettled([...session.pending]);
   const after=snapshot(),operations=clone(session.operations);
   if(current===session)current=null;
   const writing=finish(id,{snapshot:after,result:{operations},...(failure?{error:failure.message}:operations.length?{}:{status:'edited'})});
   release();await writing;
   if(failure)throw failure;return result;
  }finally{if(current===session)current=null;release();}
 }
 return {run,track,get active(){return !!current;}};
}
