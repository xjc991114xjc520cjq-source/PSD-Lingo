const crypto=require('node:crypto');
// Stable within the original task, independent of attachment order and process.
function attachmentRef(task,file){
 const scope=task?.executionScope||task?.id;
 if(!scope||!file?.id)return undefined;
 return 'att:'+crypto.createHash('sha256').update(JSON.stringify([scope,file.id])).digest('hex').slice(0,12);
}
function describeAttachment(task,file){const ref=attachmentRef(task,file);return {...file,...(ref?{attachmentRef:ref}:{})};}
const instruction='附件引用：fileId、sourceFileId、workbookFileId、templateFileId、directoryFileId优先原样使用attachmentRef短引用，不手抄长UUID、不猜编号。短引用限当前原任务；同名文件按各自引用选择。附件失效时读取返回的当前清单修正，不能要求用户因参数写错而重新上传。';
const tools=new Set(['import_source','read_document','import_document','list_folder','inspect_product_gifts','match_product_boards','read_product_mapping','confirm_product_mapping','import_product_mapping','inspect_product_copy','configure_product_copy','inspect_product_template','configure_product_template','configure_image_replacement']);
const fields=new Set(['fileId','sourceFileId','workbookFileId','templateFileId','directoryFileId','imageFileId']);
async function prepareArguments(tool,args,task,get){
 if(tool==='read_batch'&&Array.isArray(args.queries))return {...args,queries:await Promise.all(args.queries.map(async q=>({...q,arguments:await prepareArguments(q.tool,q.arguments,task,get)})))};
 if(!tools.has(tool))return args;
 const required=['import_source','read_document','import_document','list_folder','inspect_product_gifts'].includes(tool)?['fileId']:tool==='configure_image_replacement'?['imageFileId']:['sourceFileId','workbookFileId'];
 for(const key of required)if(typeof args?.[key]!=='string'||!args[key])await get(undefined,task);
 const visit=async value=>{if(Array.isArray(value))return Promise.all(value.map(visit));if(!value||typeof value!=='object')return value;const pairs=[];for(const [key,v] of Object.entries(value))pairs.push([key,fields.has(key)&&typeof v==='string'?(await get(v,task)).id:await visit(v)]);return Object.fromEntries(pairs);};
 return visit(args);
}
async function prepareOperations(operations,task,get){const ready=[];for(let operation of operations){if(operation.tool==='workspace'&&operation.args?.imageOperation){const {tool,...args}=operation.args.imageOperation;if(!['inspect_images','configure_image_replacement'].includes(tool))throw Error('未知图片操作');operation={...operation,tool,args};}ready.push({...operation,args:await prepareArguments(operation.tool,operation.args,task,get)});}return ready;}
module.exports={attachmentRef,describeAttachment,instruction,prepareArguments,prepareOperations};
