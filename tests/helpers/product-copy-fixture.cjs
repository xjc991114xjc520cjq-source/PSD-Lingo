const {hash}=require('../../core.cjs');
const {mappingRecords,productCopyPlan}=require('../../sku-product-copy.cjs');
function fixture(format='PSD',source='source.psd'){
 const boards=[{id:2,name:'Product',box:[0,0,300,300],nativePath:[0]},{id:5,name:'Skip',box:[310,0,300,300],nativePath:[1]}];
 const mapping={id:'f025c64b-d7bf-4456-880c-412db89e9ae4',source:{path:source,boards},approved:{approvalDigest:'approved',boards:[{boardId:2,boardName:'Product',action:'use',fields:[{key:'price',cell:'C2',state:'value',role:'price',value:'199',digest:hash('199')}]},{boardId:5,boardName:'Skip',action:'skip',fields:[]}]}};
 mapping.workbook={sha256:'synthetic-book'};
 const records=mappingRecords(mapping),l={id:'sku:stable',boardId:2,boardNames:['Product'],boardBox:boards[0].box,name:'Price',original:'$99',nativePath:[0,0],box:[20,220,100,40],font:'ArialMT',size:30,minSize:15,color:'#000000',alignment:'left',issues:[],supported:true,visible:true};
 const metadata={format,width:610,height:300,bitsPerChannel:8,colorMode:3,artboards:boards,layers:[l],containers:[],productCopyScanId:'old-scan'};
 const file={name:'source.'+format.toLowerCase(),path:source,format,fingerprint:'unchanged',...structuredClone(metadata)};
 const args={regions:{2:[0,.6,1,.4]},boards:[{boardId:2,copyRegion:[0,.6,1,.4],changes:[{layerId:l.id,original:l.original,recordIds:[records[0].id],prefix:'$',anchor:'right',reason:'approved price'}],omissions:[]}]};
 file.artboardPlan=productCopyPlan(file,mapping,args,records);
 const ordinary={...structuredClone(metadata),artboards:boards.map(b=>({...b,id:b.id+3})),layers:[{...l,id:4,boardId:5}]};delete ordinary.productCopyScanId;
 return {mapping,records,file,args,metadata,ordinary};
}
function duplicateFixture(format='PSD',source='source.psd'){
 const f=fixture(format,source);
 for(const b of f.mapping.source.boards)b.name='Same';
 f.mapping.approved.boards=f.mapping.source.boards.map(b=>({...structuredClone(f.mapping.approved.boards[0]),boardId:b.id,boardName:b.name,allowReuse:true}));
 f.records=mappingRecords(f.mapping);
 f.metadata.artboards=structuredClone(f.mapping.source.boards);
 f.metadata.layers=f.metadata.artboards.map((b,i)=>({...structuredClone(f.metadata.layers[0]),id:i?'sku:other':'sku:stable',boardId:b.id,boardNames:[b.name],boardBox:b.box,nativePath:[i,0],box:[b.box[0]+20,220,100,40]}));
 f.args.boards=f.metadata.layers.map((l,i)=>({boardId:l.boardId,copyRegion:[0,.6,1,.4],changes:[{layerId:l.id,original:l.original,recordIds:[f.records[i].id],prefix:'$',anchor:'right',reason:'approved price'}],omissions:[]}));
 f.args.regions={2:[0,.6,1,.4],5:[0,.6,1,.4]};
 Object.assign(f.file,structuredClone(f.metadata));f.file.artboardPlan=productCopyPlan(f.file,f.mapping,f.args,f.records);
 f.ordinary={...structuredClone(f.metadata),artboards:f.metadata.artboards.map(b=>({...b,id:b.id+3})),layers:f.metadata.layers.map((l,i)=>({...l,id:4+i*3,boardId:l.boardId+3}))};delete f.ordinary.productCopyScanId;
 return f;
}
module.exports={fixture,duplicateFixture};
