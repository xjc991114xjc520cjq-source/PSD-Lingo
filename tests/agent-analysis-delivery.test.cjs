const {test}=require('node:test'),assert=require('node:assert/strict');
const {compactSchema,prepareAnalysisDelivery,recordNativeDelivery}=require('../services/agent-analysis-delivery.cjs');
const {issuesFor,shape}=require('../services/analysis-contract.cjs');
const expand=(v,defs=v?.$defs)=>{if(!v||typeof v!=='object')return v;if(v.$ref)return expand(defs[v.$ref.split('/').at(-1)],defs);if(Array.isArray(v))return v.map(x=>expand(x,defs));return Object.fromEntries(Object.entries(v).filter(([k])=>k!=='$defs').map(([k,x])=>[k,expand(x,defs)]));};
const page={type:'object',additionalProperties:false,properties:{approved:{type:'boolean'},summary:{type:'string',minLength:1,maxLength:200},issues:{type:'array',minItems:0,maxItems:100,items:{type:'object',additionalProperties:false,properties:{kind:{type:'string',enum:['copy','spacing','alignment']},box:{type:'array',minItems:4,maxItems:4,items:{type:'number',minimum:0,maximum:10000}},reason:{type:'string',minLength:1}},required:['kind','box','reason']}}},required:['approved','summary','issues']};
test('production six-page audit schema keeps every design skill and repair constraint in the same request',()=>{
 const production=require('../services/design-page-audit.cjs').schemaFor({compactAuditVersion:1,designReviewSources:[{id:'design-critique'},{id:'atk-design-review'}]});
 const schema={type:'object',additionalProperties:false,properties:Object.fromEntries(Array.from({length:6},(_,i)=>['page'+i,production])),required:Array.from({length:6},(_,i)=>'page'+i)};
 assert.deepEqual(expand(compactSchema(schema)),schema);assert.ok(Buffer.byteLength(JSON.stringify(compactSchema(schema)))<Buffer.byteLength(JSON.stringify(schema))/2);
});
test('six complete page schemas factor losslessly without dropping required fields, bounds or enums',()=>{
 const schema={type:'object',additionalProperties:false,properties:Object.fromEntries(Array.from({length:6},(_,i)=>['page'+i,page])),required:Array.from({length:6},(_,i)=>'page'+i)},before=JSON.stringify(schema),packed=compactSchema(schema);
 assert.ok(packed.$defs);assert.deepEqual(expand(packed),schema);assert.equal(JSON.stringify(schema),before);
 assert.ok(Buffer.byteLength(JSON.stringify(packed))<Buffer.byteLength(before)/2);
 for(const answer of [{}, {page0:{approved:true,summary:'',issues:[{kind:'unknown',box:[-1],reason:''}]}}])assert.deepEqual(issuesFor(answer,expand(packed)),issuesFor(answer,schema));
});
test('existing references and identifiers are never rewritten; enum data is not treated as schema',()=>{
 for(const key of ['$ref','$defs','$id','$anchor','$dynamicRef','definitions']){const s={...page,[key]:key};assert.equal(compactSchema(s),s);}
 const s={type:'object',properties:{a:{enum:[page,page]},b:{const:{properties:page}}}};assert.deepEqual(compactSchema(s),s);
});
test('delivery retains full prompt, schema, images and local shape while metrics measure actual raw and delivered fields',()=>{
 const task={},schema={type:'object',properties:{a:page,b:page}},raw={analysisRequired:{id:'id',taskName:'audit',prompt:'Complete original instructions',outputSchema:schema,outputShape:shape(schema),sharedInstructions:'Complete shared skills',images:['data:image/png;base64,AAAA']}};
 const transformed={analysisRequired:{...raw.analysisRequired,sharedInstructions:{id:'shared',alreadyProvided:true}}},wire=prepareAnalysisDelivery(transformed,task,raw);
 assert.equal(wire.analysisRequired.prompt,raw.analysisRequired.prompt);assert.deepEqual(wire.analysisRequired.images,raw.analysisRequired.images);assert.deepEqual(expand(wire.analysisRequired.outputSchema),schema);assert.equal(wire.analysisRequired.outputShape,undefined);assert.ok(raw.analysisRequired.outputShape);
 const m=task.performance.analysisDelivery;assert.equal(m.rawBytes,Buffer.byteLength(JSON.stringify(raw)));assert.equal(m.deliveredBytes,Buffer.byteLength(JSON.stringify(wire)));assert.equal(m.byTask.audit.fields.sharedInstructions.rawBytes,Buffer.byteLength(JSON.stringify(raw.analysisRequired.sharedInstructions)));assert.equal(m.byTask.audit.fields.outputShape.deliveredBytes,0);
 recordNativeDelivery(task,'steer','中文',{rawBytes:10});assert.equal(task.performance.nativeDelivery.channels.steer.bytes,6);
});
