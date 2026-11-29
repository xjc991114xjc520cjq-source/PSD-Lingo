const fields=['inputTokens','cachedInputTokens','outputTokens'];
function usageDelta(prior,total,keys=fields){if(!total||keys.some(k=>!Number.isSafeInteger(total[k])||total[k]<0))return null;const next=Object.fromEntries(keys.map(k=>[k,Math.max(prior?.[k]||0,total[k])])),delta=Object.fromEntries(keys.map(k=>[k,next[k]-(prior?.[k]||0)]));return {next,delta};}
function observeUsage(task,state,total){
 const p=task.performance||={},m=p.nativeUsage||={schema:1,basis:'thread-cumulative-high-water',events:0,duplicates:0,regressions:0,invalidEvents:0,observedStages:{}};m.events++;
 if(!total||fields.some(k=>!Number.isSafeInteger(total[k])||total[k]<0)||total.cachedInputTokens>total.inputTokens){m.invalidEvents++;return;}
 const prior=state.usage||{},{next,delta:d}=usageDelta(prior,total);
 if(fields.some(k=>total[k]<(prior[k]||0)))m.regressions++;
 state.usage=next;if(task.nativeSession)task.nativeSession.usage={...next};
 if(!fields.some(k=>d[k])){m.duplicates++;return;}
 const stage=task.analysisExchange?.pending?.request?.taskName||task.currentTool||'model-turn';
 const row=m.observedStages[stage]||={events:0,inputTokens:0,cachedInputTokens:0,outputTokens:0};row.events++;for(const k of fields)row[k]+=d[k];
 require('./agent-context.cjs').recordMetrics(task,{taskName:'codex_native_inference',usage:{input_tokens:d.inputTokens,cached_input_tokens:d.cachedInputTokens,output_tokens:d.outputTokens}});
}
module.exports={observeUsage,usageDelta};
