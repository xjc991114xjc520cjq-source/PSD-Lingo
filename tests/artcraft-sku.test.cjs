'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {rewrite,proposal,spansFor}=require('../services/artcraft/sku.cjs');
test('Craft character correspondence never splits a supplementary Unicode character',()=>{
 const original='Price 😀 1000Hz',target='Price 😀 8000Hz',spans=spansFor(original,target);
 assert.equal(spans.map(s=>s.text).join(''),target);for(const s of spans)assert(!/[\uDC00-\uDFFF]/.test(original[s.sourceStart]));
 const styles=require('../services/artcraft/text-runs.cjs').mapRuns('photocraft',original,target,[{start:0,end:[...original].length,style:{size_pt:24}}],spans);assert.equal(styles.map(s=>s.text).join(''),target);
});
test('Craft SKU replacement keeps literal scope and maps interior changed spans using the Adobe character contract',()=>{
 const rule={rules:[{needle:'11.11',target:'11.20'},{needle:'Old',target:'New'}]},original='Old price 11.11 and 11.11!',target='New price 11.20 and 11.20!';assert.equal(rewrite(original,rule),target);
 const spans=spansFor(original,target),map=vm.runInNewContext(require('../text-style-map.cjs').styleMapNative+'\ncharacterMap')(original,target);assert.equal(spans.map(s=>s.text).join(''),target);assert.deepEqual(spans.flatMap(s=>Array(s.text.length).fill(s.sourceStart)),Array.from(map));assert.deepEqual(spansFor('Remove',''),[]);
});
test('Craft SKU variants remain separate proposals and exact matches are never silently broadened',()=>{
 const rule={needle:'双十一狂欢季',target:'双十一开门红'};assert.equal(proposal('双11狂欢季立减',rule).exact,'双11狂欢季立减');assert.equal(proposal('双11狂欢季立减',rule).target,'双11开门红立减');assert.equal(proposal('双11狂欢季立减',rule).related.length,1);assert.equal(proposal('双11狂欢季立减',{...rule,detectVariants:false}).related.length,0);
 assert.throws(()=>rewrite('abc',{rules:[{needle:'ab',target:'x'},{needle:'bc',target:'y'}]}),/交叉/);
});
