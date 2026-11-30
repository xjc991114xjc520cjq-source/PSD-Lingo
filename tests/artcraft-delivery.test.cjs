'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {deliverySelection}=require('../services/artcraft/delivery.cjs');
test('逐板交付以实际边界和ID对应重名画板，并拒绝漏覆盖修改对象的合同',()=>{
 const metadata={artboards:[{id:11,name:'Same',box:[0,0,160,100]},{id:22,name:'Same',box:[210,30,120,80]}],layers:[{id:1,boardId:11},{id:2,boardId:22}]},file={jobs:[{layerId:1},{layerId:2}]};
 assert.deepEqual(deliverySelection(file,metadata).map(b=>b.boardId),[11,22]);
 assert.deepEqual(deliverySelection(file,metadata).map(b=>b.name),['Same','Same']);
 assert.deepEqual(deliverySelection(file,metadata).map(b=>b.boardKey),['id:11','id:22']);
 const requested=[{name:'Right',crop:[210,30,120,80]},{name:'Left',crop:[0,0,160,100]}];
 assert.deepEqual(deliverySelection({...file,deliveryBoards:requested},metadata).map(b=>b.boardId),[22,11]);
 assert.throws(()=>deliverySelection({...file,deliveryBoards:requested.slice(0,1)},metadata),/未覆盖/);
 assert.throws(()=>deliverySelection({...file,deliveryBoards:[{...requested[0],boardId:11}]},metadata),/身份/);
 assert.throws(()=>deliverySelection({...file,deliveryBoards:[{name:'Whole',crop:[0,0,330,110]}]},metadata),/唯一完整画板/);
 assert.throws(()=>deliverySelection({...file,deliveryBoards:[requested[0],{...requested[0],name:'Duplicate'}]},metadata),/重复/);
 assert.deepEqual(deliverySelection({...file,jobs:[{layerId:2}],deliveryBoards:[requested[0]]},metadata).map(b=>b.boardId),[22]);
});
test('平面交付只接受明确的合层和JPG压缩提示，颜色/ICC/未知丢失仍拒绝',()=>{
 const {assertRasterWarnings}=require('../services/artcraft/raster-warnings.cjs');
 assert.doesNotThrow(()=>assertRasterWarnings(['2 layer(s) flattened; layers, masks and blend modes are not kept','lossy compression'],'jpg'));
 assert.doesNotThrow(()=>assertRasterWarnings(['transparency composited over white for Jpeg'],'jpg'));
 assert.throws(()=>assertRasterWarnings(['transparency composited over white for Jpeg'],'png'),/格式差异/);
 assert.throws(()=>assertRasterWarnings(['transparency composited over black for Jpeg'],'jpg'),/格式差异/);
 for(const warning of ['ICC profile not supported; it will be dropped','CMYK will be converted to RGB (not colour-managed)','unknown warning','lossy compression'])assert.throws(()=>assertRasterWarnings([warning],'png'),/格式差异/);
 assert.throws(()=>assertRasterWarnings(['native text lost'],'jpg'),/格式差异/);
});

test('无原生画板的canvas身份可交付，文字对象ID不能冒充画板ID',()=>{
 const metadata={artboards:[{name:'整个画布',boardKey:'canvas',box:[0,0,600,400]}],layers:[{id:1,boardKey:'canvas'}]};
 const selected=deliverySelection({jobs:[{layerId:1}]},metadata);assert.equal(selected[0].boardKey,'canvas');assert.equal(selected[0].boardId,undefined);
 assert.throws(()=>deliverySelection({jobs:[{layerId:1}]},{artboards:[{id:1,name:'Board',box:[0,0,600,400]}],layers:[{id:1}]}),/未覆盖/);
 assert.throws(()=>deliverySelection({jobs:[{layerId:1}],deliveryBoards:[{name:'Board',boardKey:'id:1',crop:[0,0,600,400]}]},metadata),/身份/);
});
