export function installEngineManager({call,$}){
 const pending=new Set();
 const name=kind=>kind==='photocraft'?'PhotoCraft':'VectorCraft';
 function busy(kind,value){for(const action of ['Download','Choose'])$(kind+action).disabled=value;$(kind+'Cancel').hidden=!value;$(kind+'Progress').hidden=!value;if(!value)$(kind+'Progress').removeAttribute('value');}
 function render(value){for(const kind of ['photocraft','vectorcraft']){const engine=value.engines?.[kind];if(!engine)continue;$(kind+'Path').textContent=engine.path||'尚未安装';$(kind+'Path').title=engine.path||'';$(kind+'Download').textContent=engine.installed?'重新下载安装':'下载安装';$(kind+'State').textContent=engine.installed?'已安装':engine.path?'安装文件已丢失，请重新选择或下载':'用于 '+(kind==='photocraft'?'PSD / PSB':'AI')+' 文件';if(!pending.has(kind)){busy(kind,engine.busy===true);if(engine.busy)progress({kind,...engine});}}}
 async function load(){const status=$('documentBackendStatus');try{const value=await call('loadBackendSettings');$('documentBackend').value=value.backend;render(value);status.textContent='';}catch(error){status.textContent=error.message;}}
 function progress(value){const {kind}=value;if(!['photocraft','vectorcraft'].includes(kind))return;if(!value.busy)return;busy(kind,true);const bar=$(kind+'Progress');if(value.total>0){bar.max=value.total;bar.value=value.received||0;}else bar.removeAttribute('value');const pct=value.total>0?' '+Math.floor((value.received||0)*100/value.total)+'%':'';$(kind+'State').textContent=value.phase+(value.phase==='正在下载'?pct:'');}
 window.desktop?.onEngineInstallProgress?.(progress);
 for(const kind of ['photocraft','vectorcraft']){
  for(const [action,method] of [['Download','downloadCraftEngine'],['Choose','chooseCraftEngine']])$(kind+action).onclick=async()=>{if(pending.has(kind))return;pending.add(kind);busy(kind,true);$(kind+'Cancel').hidden=true;$(kind+'State').textContent=action==='Download'?'请选择安装文件夹…':'请选择已安装的引擎程序…';let message;try{const result=await call(method,{kind});message=result.cancelled?'已取消':name(kind)+' 已安装并保存路径';}catch(error){message=error.message;}finally{pending.delete(kind);busy(kind,false);try{render(await call('loadBackendSettings'));}catch{}$(kind+'State').textContent=message;}};
  $(kind+'Cancel').onclick=async()=>{try{await call('cancelCraftEngine',{kind});$(kind+'State').textContent='正在取消…';}catch(error){$(kind+'State').textContent=error.message;}};
 }
 $('saveDocumentBackend').onclick=async()=>{const button=$('saveDocumentBackend'),status=$('documentBackendStatus');button.disabled=true;status.textContent='正在保存…';try{await call('saveBackendSettings',{backend:$('documentBackend').value});status.textContent='已保存，下一次导入时生效。';}catch(error){status.textContent=error.message;}finally{button.disabled=false;}};
 return {load};
}
