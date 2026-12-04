// Lossless factoring of repeated JSON Schema nodes. All constraints and their
// definitions remain in the same delivery; the authoritative local parser is unchanged.
function compactSchema(schema){
 if(!schema||typeof schema!=='object'||Array.isArray(schema))return schema;
 const unsafe=v=>v&&typeof v==='object'&&(Object.keys(v).some(k=>['$ref','$defs','definitions','$id','$anchor','$dynamicRef','$dynamicAnchor','$recursiveRef','$recursiveAnchor'].includes(k))||Object.values(v).some(unsafe));
 if(unsafe(schema))return schema;
 const children=(s,fn)=>{const r={...s};for(const k of ['properties','patternProperties','dependentSchemas'])if(s[k])r[k]=Object.fromEntries(Object.entries(s[k]).map(([name,v])=>[name,fn(v)]));for(const k of ['items','additionalProperties','contains','not','if','then','else','propertyNames'])if(s[k]&&typeof s[k]==='object'&&!Array.isArray(s[k]))r[k]=fn(s[k]);for(const k of ['anyOf','oneOf','allOf','prefixItems'])if(Array.isArray(s[k]))r[k]=s[k].map(fn);return r;};
 const counts=new Map();const count=s=>{if(!s||typeof s!=='object'||Array.isArray(s))return s;const key=JSON.stringify(s);counts.set(key,(counts.get(key)||0)+1);children(s,count);return s;};count(schema);
 const chosen=new Map();for(const [key,n]of counts)if(n>1&&Buffer.byteLength(key)>=200&&n*(Buffer.byteLength(key)-65)>Buffer.byteLength(key)+100)chosen.set(key,'sparkitShared'+chosen.size);
 if(!chosen.size)return schema;
 const defs={},used=new Set(),build=(s,root=false)=>{if(!s||typeof s!=='object'||Array.isArray(s))return s;const key=JSON.stringify(s),id=chosen.get(key);if(id&&!root){if(!used.has(id)){used.add(id);defs[id]=build(s,true);}return {$ref:'#/$defs/'+id};}return children(s,v=>build(v));};
 const result=build(schema,true);if(!used.size)return schema;result.$defs=defs;
 return Buffer.byteLength(JSON.stringify(result))<Buffer.byteLength(JSON.stringify(schema))?result:schema;
}
function prepareAnalysisDelivery(value,task,rawValue=value){
 const r=value?.analysisRequired;if(!r?.outputSchema)return value;
 const outputSchema=compactSchema(r.outputSchema),{outputShape,...rest}=r,wire={...value,analysisRequired:{...rest,outputSchema}};
 const raw=rawValue.analysisRequired||r,bytes=v=>v===undefined?0:Buffer.byteLength(JSON.stringify(v)),performance=task.performance||={},metrics=performance.analysisDelivery||={schema:1,unit:'utf8-bytes',requests:0,rawBytes:0,deliveredBytes:0,byTask:{}};
 const row=metrics.byTask[r.taskName||'unknown']||={requests:0,rawBytes:0,deliveredBytes:0,fields:{}};
 for(const target of [metrics,row]){target.requests++;target.rawBytes+=bytes(rawValue);target.deliveredBytes+=bytes(wire);}
 for(const key of ['prompt','outputSchema','outputShape','sharedInstructions']){const field=row.fields[key]||={rawBytes:0,deliveredBytes:0};field.rawBytes+=bytes(raw[key]);field.deliveredBytes+=bytes(wire.analysisRequired[key]);}
 return wire;
}
function recordNativeDelivery(task,channel,text,{rawBytes}={}){const p=task.performance||={},m=p.nativeDelivery||={schema:1,unit:'utf8-text-bytes',channels:{}};const r=m.channels[channel]||={count:0,bytes:0,rawBytes:0};r.count++;r.bytes+=Buffer.byteLength(text);if(rawBytes!==undefined)r.rawBytes+=rawBytes;}
module.exports={compactSchema,prepareAnalysisDelivery,recordNativeDelivery};
