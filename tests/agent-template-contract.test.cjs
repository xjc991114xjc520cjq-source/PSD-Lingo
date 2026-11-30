const {test}=require('node:test'),assert=require('node:assert/strict');
const {contract,validate}=require('../services/agent-template-contract.cjs');
const {resolvedArgumentKeys}=require('../services/agent-argument-recovery.cjs');

test('corrected date preparation retires only pre-execution argument errors for that same file',()=>{
 const bad={fileIndex:0,rules:[{find:'bad'}]},keys=(t,a)=>[t+':'+JSON.stringify(a)];
 const history=[{type:'tool_start',tool:'prepare_text_replacements',args:bad},{type:'tool_error',tool:'prepare_text_replacements',error:'日期替换须使用真实日期并保持原日期格式及补零方式'}];
 assert.deepEqual(resolvedArgumentKeys(history,'prepare_text_replacements',{fileIndex:0,rules:[]},keys),keys('prepare_text_replacements',bad));
 assert.deepEqual(resolvedArgumentKeys(history,'prepare_text_replacements',{fileIndex:1},keys),[]);
 history[1].error='native write uncertain';assert.deepEqual(resolvedArgumentKeys(history,'prepare_text_replacements',{fileIndex:0},keys),[]);
});
test('template errors can carry a complete structured contract with precise missing fields',()=>{
 assert.throws(()=>validate('configure_product_template',{fileIndex:0}),e=>e.code==='TOOL_ARGUMENTS'&&e.missingFields.includes('sourceFileId')&&e.missingFields.includes('templateFields')&&e.toolContract.configuration.single.templateFields[0].objectIds.length===1);
 assert.equal(contract('preview'),undefined);assert.match(contract('configure_product_template').configuration.multiple,/SAME PSD/);
});
test('successful parameter correction resolves only known pre-execution failures on the same scope',()=>{
 const history=[{type:'tool_start',tool:'configure_product_template',args:{sourceFileId:'source',mappingId:'m'}},{type:'tool_error',tool:'configure_product_template',error:'请明确模板价格字段与对象角色'},{type:'tool_start',tool:'configure_product_template',args:{sourceFileId:'other'}},{type:'tool_error',tool:'configure_product_template',error:'请明确模板价格字段与对象角色'},{type:'tool_start',tool:'configure_product_template',args:{sourceFileId:'source'}},{type:'tool_error',tool:'configure_product_template',error:'Native timeout; result unknown'}];
 const keys=(t,a)=>[t+':'+a.sourceFileId];assert.deepEqual(resolvedArgumentKeys(history,'configure_product_template',{sourceFileId:'source',mappingId:'m'},keys),['configure_product_template:source']);
});
