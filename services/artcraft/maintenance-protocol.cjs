'use strict';
const {verifyEnvelope,compareVersion,canonical}=require('../protocol.cjs'),origins=require('./origins.cjs');
const kinds=Object.keys(origins),hash=/^[a-f0-9]{64}$/;
function assetUrl(url,config,tag){const base='https://github.com/'+config.repository+'/releases/download/'+tag+'/';if(typeof url!=='string'||!url.startsWith(base)||!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\/[\w.-]+\/[\w.-]+\.zip$/.test(url))throw Error('引擎资产不属于 Sparkit 维护仓库');}
function validateChannel(envelope,config){const p=verifyEnvelope(envelope,config.keys);if(p.channelId!==config.channelId||p.schema!==1||!Number.isSafeInteger(p.generation)||p.generation<1||!Number.isFinite(Date.parse(p.publishedAtUtc))||!p.engines||Object.keys(p.engines).sort().join()!==kinds.slice().sort().join())throw Error('引擎更新清单身份或字段无效');
 for(const kind of kinds){const s=p.engines[kind];if(!s||s.kind!==kind||!Number.isSafeInteger(s.revision)||s.revision<1||typeof s.upstreamVersion!=='string'||s.version!==s.upstreamVersion+'-sparkit.'+s.revision||s.executable!==kind+'-cli.exe'||s.name!==origins[kind].name||!hash.test(s.sha256)||!hash.test(s.binarySha256)||!Number.isSafeInteger(s.size)||s.size<1||s.size>512*1024*1024||!Array.isArray(s.files)||s.files.length<6||s.files.length>2000||typeof s.notes!=='string'||s.notes.length>10000||s.minimumClientVersion===undefined)throw Error('引擎版本或资产字段无效');compareVersion(s.upstreamVersion,s.upstreamVersion);compareVersion(s.minimumClientVersion,s.minimumClientVersion);assetUrl(s.url,config,s.releaseTag);assetUrl(s.sourceUrl,config,s.releaseTag);if(!hash.test(s.sourceSha256)||canonical(s.origin)!==canonical(origins[kind]))throw Error('引擎来源署名或源码摘要不完整');
  const names=new Set();let size=0;for(const f of s.files){if(!f||typeof f.path!=='string'||!/^[\w./-]+$/.test(f.path)||f.path.split('/').some(v=>!v||v==='.'||v==='..')||/[. ]$/.test(f.path)||names.has(f.path.toLowerCase())||!hash.test(f.sha256)||!Number.isSafeInteger(f.size)||f.size<0||(size+=f.size)>1536*1024*1024)throw Error('引擎文件清单无效');names.add(f.path.toLowerCase());}
  for(const name of [kind+'-cli.exe',kind+'.exe','LICENSE-MIT','LICENSE-APACHE','NOTICE','SPARKIT-NOTICE.txt'])if(!s.files.some(f=>f.path===name))throw Error('引擎包缺少程序或许可证：'+name);if(s.files.find(f=>f.path===s.executable).sha256!==s.binarySha256)throw Error('引擎程序摘要不一致');
 }return p;
}
function compareBuild(a,b){return compareVersion(a.upstreamVersion,b.upstreamVersion)||Math.sign(a.revision-b.revision);}
function sameBuild(a,b){return compareBuild(a,b)===0;}
module.exports={validateChannel,compareBuild,sameBuild,kinds};
