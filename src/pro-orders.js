'use strict';
const {scaled}=require('./pro-math');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statuses={quote:'Orçamento',confirmed:'Confirmada',production:'Em produção',ready:'Pronta',delivered:'Entregue',canceled:'Cancelada'};
function id(v){if(!UUID.test(v||''))throw Error('Invalid ID');return v;}
function field(f,k,max,required=false){const v=(f.get(k)||'').trim();if(v.length>max||required&&!v)throw Error('Invalid '+k);return v;}
function int(v,min,max){if(typeof v!=='string'||!/^\d{1,9}$/.test(v)||Number(v)<min||Number(v)>max)throw Error('Invalid integer');return Number(v);}
function cents(v,max){if(typeof v!=='string'||v.length>16)throw Error('Invalid amount');const n=scaled(v,2);if(n>BigInt(max))throw Error('Invalid amount');return Number(n);}
function date(v){if(typeof v!=='string'||!/^(20\d\d|2100)-\d\d-\d\d$/.test(v))throw Error('Invalid date');const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw Error('Invalid date');return v;}
function parseCustomer(f){const phone=field(f,'phone',40);if(phone&&!/^[+0-9(). -]{3,40}$/.test(phone))throw Error('Invalid phone');return {name:field(f,'name',160,true),phone,notes:field(f,'notes',1000),active:f.get('active')!=='no'};}
function parseOrder(f){
 const order_id=id(f.get('id')),customer_id=id(f.get('customer_id')),version=int(f.get('version'),0,999999999),due_date=date(f.get('due_date')),status=f.get('status'),notes=field(f,'notes',1000);
 if(!Object.hasOwn(statuses,status)||version===0&&['delivered','canceled'].includes(status))throw Error('Invalid status');
 const ids=f.getAll('recipe_id'),qty=f.getAll('quantity'),prices=f.getAll('unit_price');
 if(ids.length!==qty.length||ids.length!==prices.length||ids.length>50)throw Error('Invalid lines');
 const items=[],seen=new Set();let total=0n;
 for(let n=0;n<ids.length;n++){if(!ids[n]){if(qty[n]||prices[n])throw Error('Select recipe');continue;}
  const recipe_id=id(ids[n]);if(seen.has(recipe_id))throw Error('Duplicate recipe');seen.add(recipe_id);
  const quantity=int(qty[n],1,100000),unit_price_minor=cents(prices[n],100000000);
  total+=BigInt(quantity)*BigInt(unit_price_minor);items.push({recipe_id,quantity,unit_price_minor});
 }
 const received_minor=cents(f.get('received')||'0',5000000000000);if(!items.length||total>5000000000000n||BigInt(received_minor)>total)throw Error('Invalid total');
 return {id:order_id,customer_id,version,due_date,status,notes,received_minor,items};
}
function orderDemand(recipes,orders,items,until=''){
 if(until)date(until);
 const eligible=new Set(orders.filter(o=>['confirmed','production'].includes(o.status)&&(!until||date(o.due_date)<=until)).map(o=>o.id));
 const known=new Set(recipes.map(r=>r.id)),qty=new Map(),seenOrders=new Set();
 for(const i of items){if(!eligible.has(i.order_id))continue;if(!known.has(i.recipe_id))throw Error('Order recipe missing');seenOrders.add(i.order_id);const n=int(String(i.quantity),1,100000);qty.set(i.recipe_id,(qty.get(i.recipe_id)||0n)+BigInt(n));}
 if(seenOrders.size!==eligible.size)throw Error('Order lines unavailable');
 return {recipes:recipes.map(r=>({...r,planned_qty:String(qty.get(r.id)||0n)})),orderCount:eligible.size};
}
module.exports={parseCustomer,parseOrder,orderDemand,date,statuses};
