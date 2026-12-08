'use strict';
function scaled(value,places){const s=String(value??'').replace(',','.');if(!/^\d+(\.\d+)?$/.test(s))throw Error('Invalid decimal');const [a,b='']=s.split('.');if(b.length>places)throw Error('Excess precision');return BigInt(a)*10n**BigInt(places)+BigInt(b.padEnd(places,'0')||'0');}
function fmt(n,places){const scale=10n**BigInt(places);return places?String(n/scale)+'.'+String(n%scale).padStart(places,'0'):String(n);}
function ceil(a,b){if(b<=0n||a<0n)throw Error('Invalid division');return (a+b-1n)/b;}
function calculate(ingredients,recipes,lines){
 const ins=new Map(ingredients.map(i=>[i.id,i])),byRecipe=new Map(),required=new Map(),incomplete=[],costs=[],unpriced=[];
 for(const line of lines){if(!byRecipe.has(line.recipe_id))byRecipe.set(line.recipe_id,[]);byRecipe.get(line.recipe_id).push(line);}
 for(const r of recipes){
  const items=byRecipe.get(r.id)||[],yieldQty=scaled(r.yield_qty,0),planned=scaled(r.planned_qty,0),batches=ceil(planned,yieldQty);
  let total=scaled(r.overhead,4),valid=items.length>0,priced=true;
  const needs=new Map();
  for(const l of items){const i=ins.get(l.ingredient_id);if(!i){valid=false;break;}const qty=scaled(l.qty,3);if(i.price_known===false)priced=false;else total+=ceil(qty*scaled(i.pack_price,4),scaled(i.pack_qty,3));needs.set(i.id,(needs.get(i.id)||0n)+qty*batches);}
  if(!valid){costs.push({id:r.id,batch:null,unit:null,price:null,batches:String(batches)});if(planned>0n)incomplete.push(r.name);continue;}
  const denominator=10000n-scaled(r.margin,2)-scaled(r.fee,2);
  costs.push({id:r.id,batch:priced?fmt(total,4):null,unit:priced?fmt(ceil(total,yieldQty),4):null,price:priced?fmt(ceil(total*100n,yieldQty*denominator),2):null,batches:String(batches)});
  if(batches>0n)for(const [id,qty] of needs)required.set(id,(required.get(id)||0n)+qty);
 }
 let total4=0n;const shopping=[];
 for(const i of ingredients){if(!required.has(i.id))continue;const qty=required.get(i.id),stock=scaled(i.stock_qty,3),missing=qty>stock?qty-stock:0n,packs=ceil(missing,scaled(i.pack_qty,3)),cost=packs*scaled(i.pack_price,4),known=i.price_known!==false||packs===0n;if(known)total4+=cost;else unpriced.push(i.name);shopping.push({id:i.id,name:i.name,unit:i.unit,required:fmt(qty,3),stock:fmt(stock,3),missing:fmt(missing,3),packs:String(packs),cost:known?fmt(ceil(cost,100n),2):null});}
 return {costs,shopping,incomplete,unpriced,total:fmt(ceil(total4,100n),2)};
}
module.exports={calculate,scaled,fmt};
