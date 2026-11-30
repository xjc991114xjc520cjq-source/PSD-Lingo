'use strict';
const fs=require('node:fs/promises'),assert=require('node:assert/strict'),JSZip=require('jszip');
function createPriceScenario(mode){
 if(!['auto','manual'].includes(mode))throw Error('Unknown price UI scenario');
 return {
  mode,fields:[{key:'sale',column:'D'},{key:'final',column:'E'}],
  async prepare({workflow,template,book}){
   const doc=await workflow.document('vectorcraft',template);try{
    const metadata=await doc.open(template),root=metadata.raw.layers.flatMap(n=>n.children||[]).find(n=>n.name==='Footer');assert(root);
    for(const [text,x]of [['-',100],['$30',120],['=',180],['$79',205]]){const n=await doc.session.execute('text.create',{x,y:45,text,font:'Arial',size:20,color:'#112233'});await doc.session.execute('layer.move',{ids:[n.id],target:root.id,place:'inside'});}
    const output=doc.directory+'/price-fixture.ai';await doc.save(output);await fs.copyFile(output,template);
   }finally{doc.close();}
   const zip=await JSZip.loadAsync(await fs.readFile(book)),sheet='xl/worksheets/sheet1.xml',xml=await zip.file(sheet).async('string');let count=0;
   zip.file(sheet,xml.replace(/(<c r="C(\d+)"><v>(\d+)<\/v><\/c>)/g,(_,cell,row,price)=>{count++;return cell+'<c r="D'+row+'" t="inlineStr"><is><t>/</t></is></c><c r="E'+row+'"><v>'+(Number(price)-30)+'</v></c>';}));assert.equal(count,2);await fs.writeFile(book,await zip.generateAsync({type:'nodebuffer'}));
  },
  configure({args,scan,records}){
   const object=text=>{const o=scan.templateObjects.find(o=>o.original===text);assert(o,text);return o;},regular=object('$99'),sale=object('$30'),final=object('$79'),minus=object('-'),equals=object('=');
   args.templateFields=[{field:'price',objectIds:[regular.id]},{field:'sale',objectIds:[sale.id]},{field:'final',objectIds:[final.id]}];
   args.priceGroups=[{containerId:args.templateRootId,items:[{field:'price',objectIds:[regular.id]},{field:'sale',objectIds:[sale.id]},{field:'final',objectIds:[final.id]}],separators:[{objectId:minus.id,leftField:'price',rightField:'sale'},{objectId:equals.id,leftField:'price',rightField:'final'}]}];
   for(const b of args.boards){const r=records.find(r=>r.context.boardId===b.boardId&&r.context.field==='final');assert(r);b.changes.push({objectId:final.id,original:'$79',recordId:r.id,prefix:'$',anchor:'left'});}
   if(mode==='manual')args.layout=[{objectId:regular.id,x:65,y:20,anchorX:.5,anchorY:0},{objectId:equals.id,x:155,y:20,anchorX:.5,anchorY:0},{objectId:final.id,x:245,y:20,anchorX:.5,anchorY:0}];
  },
  verify({actual,plan,delivered,nativeImage}){
   for(const board of actual.metadata.artboards){
    const request=plan.productTemplate.requests.find(r=>r.boardId===board.id),rows=actual.metadata.layers.filter(l=>l.boardId===board.id);assert.deepEqual(rows.map(l=>l.original).sort(),['$'+([159,259][board.id-1]-30),'$'+[159,259][board.id-1],'='].sort());assert.equal(request.actions.filter(a=>a.mode==='remove').length,2);assert.equal(request.actions.filter(a=>a.mode==='price-reflow').length,mode==='auto'?1:0);
    const prices=rows.filter(l=>l.original!=='=').sort((a,b)=>a.box[0]-b.box[0]),equals=rows.find(l=>l.original==='=');
    if(mode==='auto'){const env=request.actions.find(a=>a.mode==='price-reflow').envelope,x=env[0]+board.box[0],gaps=[prices[0].box[0]-x,prices[1].box[0]-prices[0].box[0]-prices[0].box[2],x+env[2]-prices[1].box[0]-prices[1].box[2]];assert(Math.max(...gaps)-Math.min(...gaps)<1e-6);assert(Math.abs(equals.box[0]+equals.box[2]/2-(prices[0].box[0]+prices[0].box[2]+prices[1].box[0])/2)<1e-6);}
    else for(const [l,x]of [[prices[0],65],[equals,155],[prices[1],245]]){assert(Math.abs(l.box[0]+l.box[2]/2-board.box[0]-x)<1e-6);assert(Math.abs(l.box[1]-190)<1e-6);}
    const receipt=delivered.results[0].delivery.boards.find(b=>b.sourceBoardId===board.id),image=nativeImage.createFromPath(receipt.image||receipt.path),bm=image.toBitmap();assert.equal(image.getSize().width,300);
    for(const l of rows){let dark=0;const x=l.box[0]-board.box[0],y=l.box[1]-board.box[1];for(let yy=Math.max(0,Math.floor(y)-1);yy<Math.min(250,Math.ceil(y+l.box[3])+1);yy++)for(let xx=Math.max(0,Math.floor(x)-1);xx<Math.min(300,Math.ceil(x+l.box[2])+1);xx++){const p=(yy*300+xx)*4;if(bm[p]<110&&bm[p+1]<110&&bm[p+2]<110)dark++;}assert(dark>1,'real final price UI glyph '+l.original);}
   }
  }
 };
}
module.exports={createPriceScenario};
