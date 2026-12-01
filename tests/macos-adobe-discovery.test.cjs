const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {discoverMacAdobe,inspectMacAdobe,chooseMacAdobe}=require('../services/macos-adobe-discovery.cjs');
const bundle=(host,version='27.0')=>({CFBundleIdentifier:host==='photoshop'?'com.adobe.Photoshop':'com.adobe.illustrator',CFBundleShortVersionString:version,CFBundleExecutable:'Adobe',CFBundleName:host});
function fixture({apps={},folders={},running=[],registered=[],spotlight=[],saved={},aliases={},now=()=>0,onExec=()=>{}}={}){
 const calls=[],io={readFile:async()=>JSON.stringify(saved),realpath:async p=>aliases[p]||p,stat:async()=>({isFile:()=>true}),access:async()=>{},readdir:async p=>{if(!folders[p])throw Error('missing');return folders[p].map(name=>({name,isDirectory:()=>true}));}};
 const exec=async(file,args,options)=>{calls.push({file,args,timeout:options.timeout});onExec(file,options);if(file.endsWith('osascript'))return {stdout:JSON.stringify({running,registered})};if(file.endsWith('mdfind'))return {stdout:spotlight.join('\0')};const app=args.at(-1).replace(/\/Contents\/Info.plist$/,'');if(!apps[app])throw Error('missing bundle');return {stdout:JSON.stringify(apps[app])};};
 return {io,exec,calls,home:'/Users/test',dataDirectory:'/settings',now};
}
test('filesystem discovery finds nested Adobe versions without LaunchServices, launches or document operations',async()=>{
 const p='/Applications/Adobe Photoshop 2025/Adobe Photoshop 2025.app',a='/Applications/Adobe Illustrator 2026/Adobe Illustrator.app',f=fixture({apps:{[p]:bundle('photoshop','26.3'),[a]:bundle('illustrator','30.0')},folders:{'/Applications':['Adobe Photoshop 2025','Adobe Illustrator 2026'],'/Applications/Adobe Photoshop 2025':['Adobe Photoshop 2025.app'],'/Applications/Adobe Illustrator 2026':['Adobe Illustrator.app']}});
 const r=await discoverMacAdobe(f);assert.deepEqual(r.engines.map(v=>v.selected.path),[p,a]);assert(f.calls.every(v=>['/usr/bin/plutil','/usr/bin/osascript','/usr/bin/mdfind'].includes(v.file)));assert(f.calls.filter(v=>v.file.endsWith('osascript')).every(v=>!v.args.join(' ').includes('do javascript')));
});
test('running app wins, saved custom app is the stopped fallback, newest version wins otherwise',async()=>{
 const old='/Volumes/设计 盘/Applications/Adobe Photoshop 2024.app',newer='/Applications/Adobe Photoshop 2026.app',f=fixture({apps:{[old]:bundle('photoshop','25.0'),[newer]:bundle('photoshop','27.0')},saved:{photoshop:old},spotlight:[old,newer]});
 assert.equal((await discoverMacAdobe(f)).engines[0].selected.path,old);
 assert.equal((await discoverMacAdobe({...f,inventory:{running:[{id:'com.adobe.Photoshop',path:newer}]}})).engines[0].selected.path,newer);
 assert.equal((await discoverMacAdobe({...f,dataDirectory:'',io:{...f.io,readFile:async()=> '{}'}})).engines[0].selected.path,newer);
});
test('stale preferences recover and canonical aliases deduplicate without lowercasing case-sensitive paths',async()=>{
 const a='/Applications/Photoshop.app',b='/Applications/photoshop.app',alias='/Volumes/链接/Photoshop.app',f=fixture({apps:{[a]:bundle('photoshop'),[b]:bundle('photoshop')},saved:{photoshop:'/moved/Photoshop.app'},spotlight:[a,b,alias],aliases:{[alias]:a}});
 const r=await discoverMacAdobe(f);assert.equal(r.engines[0].candidates.length,2);assert.deepEqual(new Set(r.engines[0].candidates.map(v=>v.path)),new Set([a,b]));
});
test('selection rejects other products, missing binaries and hostile paths',async()=>{
 const p='/Applications/Other.app',f=fixture({apps:{[p]:{...bundle('photoshop'),CFBundleIdentifier:'other'}}});await assert.rejects(inspectMacAdobe(p,'photoshop',f),/不是/);
 for(const p of ['relative.app','/Applications/a\n.app','/tmp/file.exe'])await assert.rejects(inspectMacAdobe(p,'photoshop',f),/请选择/);
 const valid='/Applications/Photoshop.app',v=fixture({apps:{[valid]:bundle('photoshop')}});await assert.rejects(inspectMacAdobe(valid,'photoshop',{...v,io:{...v.io,stat:async()=>({isFile:()=>false})}}),/可执行文件/);
});
test('deadline reports partial detection and starts no additional scan after expiry',async()=>{
 let now=0;const f=fixture({now:()=>now,onExec:(_file,o)=>{assert(o.timeout<=100);now=100;}});const r=await discoverMacAdobe({...f,timeoutMs:100});assert(r.partial);assert.equal(f.calls.length,1);
});
test('manual app choices persist separately, survive restart and preserve both engines under concurrent saves',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'adobe-preferences-')),p='/Applications/Photoshop.app',a='/Applications/Illustrator.app',f=fixture({apps:{[p]:bundle('photoshop'),[a]:bundle('illustrator')}}),io={...fs,realpath:f.io.realpath,stat:f.io.stat,access:f.io.access};
 try{await Promise.all([chooseMacAdobe('photoshop',p,{io,exec:f.exec,dataDirectory:directory}),chooseMacAdobe('illustrator',a,{io,exec:f.exec,dataDirectory:directory})]);const saved=JSON.parse(await fs.readFile(path.join(directory,'adobe-engines.json'),'utf8'));assert.deepEqual(saved,{photoshop:p,illustrator:a});const r=await discoverMacAdobe({...f,io:{...f.io,readFile:fs.readFile},dataDirectory:directory});assert.deepEqual(r.engines.map(v=>v.selected.path),[p,a]);}finally{await fs.rm(directory,{recursive:true,force:true});}
});
