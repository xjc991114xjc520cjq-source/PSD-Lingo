// Retire only pre-execution argument/discovery failures after a successful
// replacement on the same known resource. Never retire unknown native writes.
function resolvedArgumentKeys(history,tool,args,keys){
 const family=t=>['read_product_mapping','confirm_product_mapping','import_product_mapping'].includes(t)?'mapping':t;
 const directAttachments=new Set(['import_source','read_document','list_folder','import_document','inspect_product_gifts']);
 const allowed=new Set([...directAttachments,'configure_product_template','inspect_product_template','inspect_product_copy','read_product_mapping','import_product_mapping','confirm_product_mapping','typography_fonts','prepare_text_replacements']);
 if(!allowed.has(tool))return [];
 const resolved=[];let start;
 for(const h of history){if(h.type==='tool_start'){start=h;continue;}if(h.type!=='tool_error'||!start||!allowed.has(h.tool)||family(h.tool)!==family(tool))continue;
  // These exact failures occur before opening anything. A successful same-tool
  // operation with a corrected, authority-checked ID retires the rejected call;
  // native failures, other tools and cross-task histories retain their gates.
  if(directAttachments.has(tool)){
   if((h.code==='ATTACHMENT_REFERENCE_INVALID'||h.error==='只能读取用户已附加的文件或文件夹')&&typeof args.fileId==='string'&&args.fileId&&args.fileId!==start.args?.fileId)resolved.push(...keys(h.tool,start.args||{}));
   if(tool!=='inspect_product_gifts')continue;
  }
  if(tool==='prepare_text_replacements'){
   const a=start.args||{};
   if(Number.isInteger(args.fileIndex)&&a.fileIndex===args.fileIndex&&/^(日期替换须使用真实日期并保持原日期格式及补零方式|目标片段未出现在引用的用户需求中，不能编造文案|新日期未在本次用户要求中明确提供，不能自行推算)$/.test(h.error||''))resolved.push(...keys(h.tool,a));
   continue;
  }
  if(tool==='typography_fonts'){
   const a=start.args||{},index=a.fileIndex;
   const unavailable=!Number.isInteger(index)||index<0||Number.isInteger(h.totalFiles)&&index>=h.totalFiles;
   if(unavailable&&Number.isInteger(args.fileIndex)&&args.fileIndex>=0&&/^字体目录需要明确fileIndex；/.test(h.error||''))resolved.push(...keys(h.tool,a));
   continue;
  }
  const known=h.code==='TOOL_ARGUMENTS'||/^(只能读取用户已附加的文件或文件夹|产品对应记录ID无效|请选择可见的模板顶层分组\/智能对象|请明确模板价格字段与对象角色|模板替换必须恰好覆盖全部采用画板)$/.test(h.error||'');
  if(!known)continue;
  const a=start.args||{},scope=['sourceFileId','workbookFileId','mappingId','fileIndex',...(tool==='inspect_product_gifts'?['fileId']:[])];
  if(scope.some(k=>a[k]!==undefined&&a[k]!==args[k]))continue;
  if(!scope.some(k=>args[k]!==undefined))continue;
  resolved.push(...keys(h.tool,a));
 }
 return resolved;
}
module.exports={resolvedArgumentKeys};
