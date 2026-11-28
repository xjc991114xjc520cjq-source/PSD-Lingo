'use strict';
const union=boxes=>{if(!boxes.length||boxes.some(b=>!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[2]<=0||b[3]<=0))throw Error('价格阅读组缺少实际内容范围');const x=Math.min(...boxes.map(b=>b[0])),y=Math.min(...boxes.map(b=>b[1]));return [x,y,Math.max(...boxes.map(b=>b[0]+b[2]))-x,Math.max(...boxes.map(b=>b[1]+b[3]))-y];};
function prepare(metadata,action){
 const at=path=>{let list=metadata.raw.layers,node;for(const index of path){node=list?.[index];list=node?.children;}if(!node)throw Error('价格重排对象路径失效');return node.id;};
 return {...action,items:action.items.map(i=>({...i,ids:i.paths.map(at)})),separators:action.separators.map(s=>({...s,id:at(s.path)}))};
}
function propose(action,bounds){
 const axis=action.axis==='vertical'?1:0,size=axis+2,env=action.envelope,items=action.items.map(i=>({...i,box:union(i.ids.map(id=>bounds.get(id)))})).sort((a,b)=>a.box[axis]-b.box[axis]),moves=[];
 if(!items.length)return {moves,items,axis,size};
 const gap=(env[size]-items.reduce((s,i)=>s+i.box[size],0))/(items.length+1);if(!Number.isFinite(gap)||gap<0)throw Error('剩余价格阅读组超出原容器，不能压缩或拉伸字形');
 for(const s of action.separators){const left=items.findIndex(i=>i.field===s.leftField),right=items.findIndex(i=>i.field===s.rightField),b=bounds.get(s.id);if(left<0||right!==left+1||!b||b[size]>=gap)throw Error('有效运算符关系或间距不能安全重排');}
 let at=env[axis]+gap;for(const i of items){const delta=at-i.box[axis];for(const id of i.ids)moves.push({id,dx:axis===0?delta:0,dy:axis===1?delta:0});i.final=[...i.box];i.final[axis]+=delta;at+=i.box[size]+gap;}
 for(const s of action.separators){const l=items.find(i=>i.field===s.leftField).final,r=items.find(i=>i.field===s.rightField).final,b=bounds.get(s.id),cross=axis===0?1:0,da=(l[axis]+l[size]+r[axis])/2-b[axis]-b[size]/2,dc=(l[cross]+l[cross+2]/2+r[cross]+r[cross+2]/2)/2-b[cross]-b[cross+2]/2;moves.push({id:s.id,dx:axis===0?da:dc,dy:axis===1?da:dc});}
 return {moves,items,axis,size};
}
async function apply(doc,action){
 const measure=async()=>new Map((await doc.session.execute('layer.list',{flat:true})).layers.map(n=>[n.id,n.bounds]));
 const proposed=propose(action,await measure());
 for(const m of proposed.moves)if(m.dx||m.dy)doc.addWarnings(await doc.session.execute('edit.transform',{layer:m.id,matrix:[1,0,0,1,m.dx,m.dy]}));
 const actual=await measure();for(const i of proposed.items){const b=union(i.ids.map(id=>actual.get(id)));if(b.some((v,k)=>Math.abs(v-i.final[k])>1.01)||b[proposed.axis]<action.envelope[proposed.axis]-.5||b[proposed.axis]+b[proposed.size]>action.envelope[proposed.axis]+action.envelope[proposed.size]+.5)throw Error('价格重排实际范围不符或越出阅读容器');}
}
module.exports={prepare,propose,apply};
