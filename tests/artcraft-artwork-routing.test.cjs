'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const main=fs.readFileSync(require.resolve('../main.cjs'),'utf8'),start=main.indexOf("ipcMain.handle('inspect-artwork',"),end=main.indexOf('\nconst fontCatalog=',start);
function fixture(backend='artcraft'){
 const calls=[],context={psBusy:false,batchBusy:false,imported:new Map([['source.ai','source-hash']]),importedMetadata:new Map([['source.ai',{metadata:{backend}}]]),safeOperation:(_name,fn)=>fn,ipcMain:{handle:(_name,fn)=>context.handler=fn},craft:()=>({inspectArtwork:async(...args)=>{calls.push(['craft',...args]);assert.equal(context.psBusy,true);if(context.fail)throw Error('native failure');return {images:['before','after']};}}),illustrator:{isIllustrator:p=>p?.endsWith('.ai'),inspectArtwork:async(...args)=>{calls.push(['adobe',...args]);return {images:['adobe-before','adobe-after']};}},hashFile:async()=>context.sourceHash||'source-hash',actualMetadata:async()=>({artworkObjects:[{objectId:'g:1'}]}),path:require('node:path'),app:{getPath:()=>'/fixture'},Date};
 vm.runInNewContext(main.slice(start,end),context);return {context,calls,run:r=>context.handler(r)};
}
test('production artwork IPC routes imported Craft documents and always releases native busy ownership',async()=>{
 const f=fixture(),request={path:'source.ai',fingerprint:'source-hash',objectId:'g:1'};
 assert.equal((await f.run(request)).images.length,2);assert.equal(f.calls[0][0],'craft');assert.equal(f.calls[0][1],request.path);assert.equal(f.calls[0][2],request);assert.equal(f.context.psBusy,false);
 f.context.fail=true;await assert.rejects(f.run(request),/native failure/);assert.equal(f.context.psBusy,false);
 f.context.batchBusy=true;await assert.rejects(f.run(request),/正忙/);assert.equal(f.calls.length,2);
});
test('production artwork IPC retains Adobe routing and refuses changed or unimported sources',async()=>{
 const f=fixture('adobe'),request={path:'source.ai',fingerprint:'source-hash',objectId:'g:1'};
 await f.run(request);assert.equal(f.calls[0][0],'adobe');assert.equal(f.context.psBusy,false);
 f.context.sourceHash='changed';await assert.rejects(f.run(request),/已变化/);assert.equal(f.calls.length,1);
 await assert.rejects(f.run({...request,fingerprint:'forged'}),/先导入/);assert.equal(f.calls.length,1);
});
