'use strict';
const {scaled,fmt}=require('./pro-math');
const {date}=require('./pro-orders');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(v){if(!UUID.test(v||''))throw Error('Invalid ID');return v;}
function text(f,k,max){const s=(f.get(k)||'').trim();if(s.length>max)throw Error('Invalid text');return s;}
function parseStock(f){
 const kind=f.get('kind'),op={id:id(f.get('id')),kind,notes:text(f,'notes',500)};
 if(f.get('confirm')!=='yes'||!['receipt','exit','loss','adjustment','production'].includes(kind))throw Error('Confirmation required');
 if(kind==='production'){const b=f.get('batches');if(!/^[1-9][0-9]{0,3}$/.test(b||'')||Number(b)>1000)throw Error('Invalid batches');return {...op,recipe_id:id(f.get('recipe_id')),batches:Number(b)};}
 const q=scaled(text(f,'quantity',20),3);if(q>100000000000n||q===0n&&kind!=='adjustment')throw Error('Invalid quantity');
 op.quantity=fmt(q,3);
 if(kind==='receipt'){const expires_on=f.get('expires_on')||null;return {...op,ingredient_id:id(f.get('ingredient_id')),lot_code:text(f,'lot_code',100),expires_on:expires_on?date(expires_on):null};}
 return {...op,lot_id:id(f.get('lot_id'))};
}
function availableStock(ingredients,lots,today){
 date(today);if(!Array.isArray(lots)||lots.length>5000)throw Error('Incomplete lot data');
 const totals=new Map(ingredients.map(i=>[i.id,{physical:0n,expired:0n}]));
 for(const l of lots){const t=totals.get(l.ingredient_id);if(!t)throw Error('Unknown ingredient');const q=scaled(l.remaining,3);t.physical+=q;if(l.expires_on&&date(l.expires_on)<today)t.expired+=q;}
 return ingredients.map(i=>{const t=totals.get(i.id);if(t.physical!==scaled(i.stock_qty,3))throw Error('Stock snapshot mismatch');const usable=t.physical-t.expired;return {...i,physical_stock_qty:fmt(t.physical,3),stock_qty:fmt(usable,3),expired_stock_qty:fmt(t.expired,3),low_stock:scaled(i.min_stock_qty??0,3)>usable};});
}
module.exports={parseStock,availableStock};
