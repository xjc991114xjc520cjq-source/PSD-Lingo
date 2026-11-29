const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const text=fs.readFileSync(path.join(__dirname,'../main.cjs'),'utf8'),code=text.slice(text.indexOf('async function runArtboards('),text.indexOf('\nconst agentIntegration='));
for(const mode of ['native','copy','template'])for(const failure of [false,true])test(`actual main ${mode} metadata keeps busy until ${failure?'failure':'settlement'} and emits truthful stages`,async()=>{
 let release,entered;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r),stages=[],source={path:'C:/source.psd',fingerprint:'hash'};
 const execute=async()=>{entered();await hold;if(failure)throw Error('inspection failed');return {inspected:true};};
 const context=vm.createContext({path,psBusy:false,batchBusy:false,imported:new Map([[source.path,'hash']]),hashFile:async()=>source.fingerprint,actualMetadata:async()=>({artboards:[{id:1}],layers:[]}),nativeTextEngine:{inspect:execute},productCopyEngine:{inspect:execute},productTemplateEngine:{configure:execute},productMappings:{read:async(_id,{onProgress})=>{onProgress?.({label:'核对原稿及画板身份'});return {source,approved:{approvalDigest:'approved'}};}}});
 vm.runInContext(code,context);const input={source,metadataOnly:true,onProgress:p=>stages.push(p.label),...(mode==='native'?{nativeText:true}:{productMapping:'mapping'}),...(mode==='template'?{templateInput:{path:'C:/template.psd'},templateAction:'configure_product_template'}:{})};
 const operation=context.runArtboards(input),result=operation.then(value=>({value}),error=>({error}));await ready;assert.equal(context.psBusy,true);await assert.rejects(context.runArtboards(input),/正在运行/);
 assert.equal(stages[0],'读取当前制作引擎的画板目录');if(mode!=='native')assert.ok(stages.includes('核对原稿及画板身份'));if(mode==='template')assert.equal(stages.at(-1),'检查模板对象、价格与赠品结构');if(mode==='copy')assert.equal(stages.at(-1),'扫描选定产品的可编辑文案');
 release();const settled=await result;assert.equal(context.psBusy,false);if(failure)assert.equal(settled.error.message,'inspection failed');else assert.equal(settled.value.inspected,true);
});
