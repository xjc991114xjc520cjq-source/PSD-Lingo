export function installAdobeEngines({call}){
 const section=document.getElementById('adobeEngineSettings');if(!section)return {opened(){}};
 section.hidden=window.desktop?.platform!=='darwin';
 const scan=document.getElementById('findAdobeEngines'),status=document.getElementById('adobeEngineDiscoveryState');let running=false;
 const choices=Object.fromEntries(['photoshop','illustrator'].map(host=>[host,document.getElementById(host+'EngineChoose')]));
 function busy(value){running=value;scan.disabled=value;for(const button of Object.values(choices))button.disabled=value;section.setAttribute('aria-busy',String(value));}
 function render(result){for(const engine of result.engines||[]){const value=engine.selected,output=document.getElementById(engine.host+'EngineStatus'),path=document.getElementById(engine.host+'EnginePath');if(!output||!path)continue;output.textContent=value?(value.running?'已运行':'已找到')+' · '+value.name+' '+value.version:'未找到应用';path.textContent=value?.path||'可点击“选择应用”指定已安装的 .app';path.title=value?.path||'';}status.textContent=result.partial?'已完成部分检测。未找到的应用可手动选择，或再次查找。':result.engines?.every(v=>v.selected)?'Photoshop 和 Illustrator 均已找到，制作时会自动连接。':'检测完成。请为未找到的引擎选择应用，或安装后再次查找。';}
 async function refresh(){if(running||section.hidden)return;busy(true);status.textContent='正在查找已运行的应用和安装位置…';try{render(await call('discoverAdobeEngines'));}catch(e){status.textContent='查找未完成：'+e.message+(e.reportId?' · 错误编号：'+e.reportId:'');}finally{busy(false);}}
 scan.onclick=refresh;
 for(const [host,button]of Object.entries(choices))button.onclick=async()=>{if(running)return;busy(true);status.textContent='请选择已安装的 Adobe 应用…';try{const app=await call('chooseAdobeEngine',{host});if(app){status.textContent='已保存应用位置，正在重新检测…';render(await call('discoverAdobeEngines'));}else status.textContent='已取消选择，保留原设置。';}catch(e){status.textContent=e.message+(e.reportId?' · 错误编号：'+e.reportId:'');}finally{busy(false);}};
 return {opened(){void refresh();},refresh};
}
