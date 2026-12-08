'use strict';
const {scaled,fmt}=require('./pro-math');
const {date}=require('./pro-orders');
const {safeAsset}=require('./marketing');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(v){if(!UUID.test(v||''))throw Error('Invalid ID');return v;}
function val(f,k,max,required=false){const v=(f.get(k)||'').trim();if(v.length>max||required&&!v)throw Error('Invalid '+k);return v;}
function bounded(v,p,min,max){if(String(v??'').length>20)throw Error('Invalid number');const n=scaled(v,p);if(n<min||n>max)throw Error('Invalid range');return n;}
const ceil=(a,b)=>(a+b-1n)/b;
function simulate(batch,yieldQty,q={}){
 if(batch==null)throw Error('Cost unavailable');
 const y=bounded(yieldQty,0,1n,100000n),b=bounded(batch,4,0n,100000000000000000n);
 const extra=bounded(q.extra||'0',2,0n,100000000n),margin=bounded(q.margin||'0',2,0n,9999n),fee=bounded(q.fee||'0',2,0n,9999n),discount=bounded(q.discount||'0',2,0n,10000n),qty=bounded(q.quantity||'1',0,1n,100000n);
 if(margin+fee>=10000n)throw Error('Margin and fee must be below 100%');
 const cost=ceil(b,y*100n)+extra,minimum=ceil(cost*10000n,10000n-fee),target=ceil(cost*10000n,10000n-fee-margin);
 const sale=(v,fallback)=>v==null||v===''?fallback:bounded(v,2,0n,100000000n);
 const retail=sale(q.retail,target),wholesale=sale(q.wholesale,target);
 function result(price,count){const fees=ceil(price*fee,10000n),profit=price-fees-cost;
  return {price:String(price),fee:String(fees),profit:String(profit),totalRevenue:String(price*count),totalProfit:String(profit*count),belowMinimum:profit<0n,belowTarget:profit*10000n<price*margin,margin:price===0n?null:(Number(profit*10000n/price)/100).toFixed(2)};
 }
 return {cost:String(cost),minimum:String(minimum),target:String(target),retail:result(retail,1n),discounted:result(retail*(10000n-discount)/10000n,1n),wholesale:result(wholesale,qty)};
}
function parseScenario(f){
 const q={recipe_id:id(f.get('recipe_id'))};
 for(const [k,p,max,def] of [['extra',2,100000000n,'0'],['margin',2,9999n,'30'],['fee',2,9999n,'0'],['discount',2,10000n,'0'],['quantity',0,100000n,'1'],['retail',2,100000000n,''],['wholesale',2,100000000n,'']]){
  const v=val(f,k,20)||def;if(v===''){q[k]='';continue;}q[k]=fmt(bounded(v,p,k==='quantity'?1n:0n,max),p);
 }
 if(scaled(q.margin,2)+scaled(q.fee,2)>=10000n)throw Error('Invalid margin');
 return q;
}
function parseQuote(f){
 const raw=val(f,'source_url',1000),source_url=safeAsset(raw);if(raw&&!source_url)throw Error('Invalid source');
 return {ingredient_id:id(f.get('ingredient_id')),supplier:val(f,'supplier',120,true),region:val(f,'region',120,true),observed_on:date(f.get('observed_on')),pack_qty:fmt(bounded(val(f,'pack_qty',20,true),3,1n,1000000000n),3),pack_price:fmt(bounded(val(f,'pack_price',20,true),4,0n,10000000000n),4),source_url};
}
function quoteUnit(q){const p=bounded(q.pack_price,4,0n,10000000000n),n=bounded(q.pack_qty,3,1n,1000000000n);return fmt(ceil(p*100000n,n),6);}
module.exports={simulate,parseScenario,parseQuote,quoteUnit};
