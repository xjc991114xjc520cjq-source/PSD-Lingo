const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hashFile}=require('../photoshop-file-io.cjs');
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
function providerContract(provider,methods=[]){
 if(!provider||typeof provider.id!=='string'||!provider.id.trim()||provider.format!=='AI'||provider.backend!=='artcraft'||provider.engine!=='vectorcraft'||methods.some(k=>typeof provider[k]!=='function'))throw Error('AI产品提供器合同无效，必须由主进程显式注入VectorCraft能力');
 return {id:provider.id,format:'AI',backend:'artcraft',engine:'vectorcraft'};
}
const extension=file=>path.extname(file||'').slice(1).toUpperCase();
function assertProductFiles(source,template,provider){
 const formats=provider?(providerContract(provider),['AI']):['PSD','PSB'];
 if(!formats.includes(extension(source))||template!==undefined&&!formats.includes(extension(template)))throw Error('当前产品制作引擎仅支持'+formats.join('/')+'原稿和同格式体系的独立模板');
 return formats;
}
function snapshot(s){return {size:s.size,mtimeMs:s.mtimeMs,ctimeMs:s.ctimeMs,ino:s.ino,dev:s.dev};}
async function nativeBoardIndex(file,provider){
 const contract=providerContract(provider,['readBoardIndex']);assertProductFiles(file,undefined,provider);
 const before=snapshot(await fs.stat(file)),fingerprint=await hashFile(file),index=await provider.readBoardIndex(file),after=snapshot(await fs.stat(file));
 if(JSON.stringify(before)!==JSON.stringify(after)||fingerprint!==await hashFile(file))throw Error('读取原生画板期间源文件已变化');
 if(index?.fingerprint!==undefined&&index.fingerprint!==fingerprint)throw Error('原生索引返回的文件指纹与当前原稿不一致');
 if(index?.format!=='AI'||!Number.isFinite(index.width)||index.width<=0||!Number.isFinite(index.height)||index.height<=0||!Array.isArray(index.boards)||!index.boards.length||new Set(index.boards.map(b=>b.id)).size!==index.boards.length||index.boards.some(b=>!Number.isInteger(b.id)||b.id<1||typeof b.name!=='string'||!b.name.trim()||!Array.isArray(b.box)||b.box.length!==4||!b.box.every(Number.isFinite)||b.box[2]<=0||b.box[3]<=0))throw Error('原生产品画板索引不完整，必须提供稳定ID、名称及完整范围');
 const structure={format:'AI',width:index.width,height:index.height,boards:structuredClone(index.boards)};
 return {version:1,...structure,structureDigest:digest(structure),snapshot:after,fingerprint,indexProvider:contract,...(typeof index.pixelDataRead==='boolean'?{pixelDataRead:index.pixelDataRead}:{}),...(Number.isSafeInteger(index.bytesRead)&&index.bytesRead>=0?{bytesRead:index.bytesRead}:{})};
}
module.exports={providerContract,assertProductFiles,nativeBoardIndex,extension};
