// Count execution, pause and user-wait separately. Anchors are never reused after recovery.
const bucket=status=>['running','pausing','stopping'].includes(status)?'activeMs':status==='paused'?'pausedMs':status==='waiting'?'waitingMs':null;
function initial(value){return {version:1,activeMs:Math.max(0,Number(value?.activeMs)||0),pausedMs:Math.max(0,Number(value?.pausedMs)||0),waitingMs:Math.max(0,Number(value?.waitingMs)||0)};}
function advance(task,at){const now=Date.parse(at);task.timing=initial(task.timing);const anchor=task._timingAnchor;if(anchor&&Number.isFinite(now)){const field=bucket(anchor.status);if(field)task.timing[field]+=Math.max(0,now-anchor.at);}task._timingAnchor={at:now,status:task.status};return task.timing;}
function legacyDuration(task,record={}){if(task?.timing?.version===1)return initial(task.timing).activeMs;const dates=[record.createdAt,...(task?.history||[]).map(h=>h.at)].map(Date.parse).filter(Number.isFinite);const end=Date.parse(task?.updatedAt||record.updatedAt);return dates.length&&Number.isFinite(end)?Math.max(0,end-Math.min(...dates)):null;}
module.exports={advance,initial,legacyDuration};
