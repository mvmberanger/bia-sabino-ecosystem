'use strict';
const {scaled}=require('./pro-math');
const {date}=require('./pro-orders');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(v){if(!UUID.test(v||''))throw Error('Invalid ID');return v;}
function val(f,k,max,required=false){const v=(f.get(k)||'').trim();if(v.length>max||required&&!v)throw Error('Invalid '+k);return v;}
function amount(f){const n=scaled(val(f,'amount',20,true),2);if(n<1n||n>5000000000000n)throw Error('Invalid amount');return Number(n);}
function parseBill(f){return {id:id(f.get('id')),kind:'bill_create',title:val(f,'title',160,true),amount_minor:amount(f),day:date(f.get('day'))};}
function parseTask(f){return {title:val(f,'title',160,true),day:date(f.get('day')),notes:val(f,'notes',500),done:f.get('done')==='yes'};}
function parseCash(f){
 if(f.get('confirm')!=='yes')throw Error('Confirmation required');
 const kind=f.get('kind'),op={id:id(f.get('id')),kind};
 if(kind==='bill_create')return parseBill(f);
 if(kind==='bill_cancel')return op;
 if(!['receipt','refund','income','expense','bill_payment'].includes(kind))throw Error('Invalid kind');
 op.day=date(f.get('day'));
 if(kind==='bill_payment')return {...op,bill_id:id(f.get('bill_id'))};
 op.amount_minor=amount(f);
 if(['receipt','refund'].includes(kind))return {...op,order_id:id(f.get('order_id'))};
 return {...op,title:val(f,'title',160,true)};
}
function minor(v){const s=String(v);if(!/^\d{1,16}$/.test(s))throw Error('Invalid cents');return BigInt(s);}
function summary(orders,cash,bills,from,to){
 date(from);date(to);if(from>to)throw Error('Invalid period');
 let inflow=0n,outflow=0n,receivable=0n,payable=0n,canceledReceived=0n;
 for(const e of cash){if(date(e.day)<from||e.day>to)continue;const n=minor(e.amount_minor);if(['receipt','income'].includes(e.kind))inflow+=n;else if(['refund','expense','bill_payment'].includes(e.kind))outflow+=n;else throw Error('Invalid cash kind');}
 for(const o of orders){const paid=minor(o.received_minor),total=minor(o.total_minor);if(paid>total)throw Error('Invalid order balance');if(['confirmed','production','ready','delivered'].includes(o.status))receivable+=total-paid;else if(o.status==='canceled')canceledReceived+=paid;}
 for(const b of bills)if(b.status==='open')payable+=minor(b.amount_minor);
 return {inflow:String(inflow),outflow:String(outflow),net:String(inflow-outflow),receivable:String(receivable),payable:String(payable),canceledReceived:String(canceledReceived)};
}
function agenda(orders,tasks,from,to){
 date(from);date(to);if(from>to)throw Error('Invalid period');
 const rows=[...orders.filter(o=>['confirmed','production','ready','delivered'].includes(o.status)).map(o=>({...o,kind:'order',day:o.due_date})),...tasks.map(t=>({...t,kind:'task'}))];
 return rows.filter(r=>date(r.day)>=from&&r.day<=to).sort((a,b)=>a.day.localeCompare(b.day)||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
}
function period(q={},today){date(today);const from=q.from||today.slice(0,8)+'01',to=q.to||today;date(from);date(to);if(from>to)throw Error('Invalid period');return {from,to,today};}
module.exports={parseCash,parseBill,parseTask,summary,agenda,period};
