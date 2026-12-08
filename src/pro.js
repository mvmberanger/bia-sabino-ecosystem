'use strict';
const {scaled,fmt,calculate}=require('./pro-math');
const {parseRecipe}=require('./official-recipes');
const {parseOrder,parseCustomer,orderDemand}=require('./pro-orders');
const {parseStock,availableStock}=require('./pro-stock');
const {parseMaterial}=require('./marketing');
const {parseCash,parseTask,summary,agenda,period}=require('./pro-finance');
const {parseScenario,parseQuote,simulate}=require('./pro-pricing');
const {parseReference}=require('./pro-price-reference');
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(v){if(!UUID.test(v||''))throw Error('Invalid ID');return v;}
function text(f,k,max,required=true){const v=(f.get(k)||'').trim();if((required&&!v)||v.length>max)throw Error('Invalid '+k);return v;}
function number(f,k,p,min,max){const v=scaled(text(f,k,20),p);if(v<scaled(min,p)||v>scaled(max,p))throw Error('Invalid '+k);return fmt(v,p);}
function select(f,k,opts){const v=f.get(k);if(!opts.includes(v))throw Error('Invalid '+k);return v;}
function createPro(config,fetcher=fetch){
 if(config.url!==TARGET||!/^sb_publishable_[\w-]+$/.test(config.key||''))throw Error('Invalid config');
 async function request(token,path,method='GET',data,prefer){if(typeof token!=='string'||!token)throw Error('Missing session');const headers={apikey:config.key,Authorization:'Bearer '+token,Accept:'application/json'};if(data!==undefined)headers['Content-Type']='application/json';if(prefer)headers.Prefer=prefer;const r=await fetcher(config.url+'/rest/v1/'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('PRO request denied or unavailable');if(r.status===204)return null;return r.json();}
 async function marketingList(token,admin=false){if(admin&&await request(token,'rpc/admin_session_is_current','POST',{})!==true)throw Error('Admin session denied');const rows=await request(token,'marketing_materials?select=id,title,format,objective,occasion,headline,body,asset_url,published&order=occasion.asc,title.asc,id.asc&limit=500'+(admin?'':'&published=eq.true'));if(!Array.isArray(rows)||rows.length>=500)throw Error('Marketing library unavailable');return rows;}
 async function saveMaterial(token,f){if(await request(token,'rpc/admin_session_is_current','POST',{})!==true)throw Error('Admin session denied');const data=parseMaterial(f),id=f.get('id')||'';const rows=await request(token,'marketing_materials'+(id?'?id=eq.'+uuid(id):''),id?'PATCH':'POST',data,'return=representation');if(!Array.isArray(rows)||rows.length!==1)throw Error('Material not saved');return uuid(rows[0].id);}
 async function financeLoad(token,w,q,mode){
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const p=period(mode==='agenda'?{from:q.from||today.slice(0,8)+'01',to:q.to||today.slice(0,8)+String(new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),0)).getUTCDate()).padStart(2,'0')}:q,today);
  const [customers,orders,bills,cash,tasks]=await Promise.all([list(token,'pro_customers',w,'name.asc,id.asc'),list(token,'pro_orders',w,'due_date.asc,id.asc'),list(token,'pro_finance_bills',w,'day.asc,id.asc'),list(token,'pro_cash_entries',w,'day.desc,id.asc'),list(token,'pro_agenda_tasks',w,'day.asc,id.asc')]);
  return {customers,orders,bills,cash,tasks,period:p,summary:summary(orders,cash,bills,p.from,p.to),agenda:agenda(orders,tasks,p.from,p.to)};
 }
 async function financeSave(token,w,f){
  if(f.get('action')==='cash'){const op=parseCash(f);if(await request(token,'rpc/pro_finance_apply','POST',{p_workspace:uuid(w),p_operation:op})!==op.id)throw Error('Finance operation unconfirmed');return;}
  if(f.get('action')!=='task')throw Error('Invalid finance action');
  const data=parseTask(f),id=f.get('id'),path='pro_agenda_tasks'+(id?'?workspace_id=eq.'+uuid(w)+'&id=eq.'+uuid(id):'');if(!id)data.workspace_id=uuid(w);
  const rows=await request(token,path,id?'PATCH':'POST',data,'return=representation');if(!Array.isArray(rows)||rows.length!==1)throw Error('Task not confirmed');
 }
 async function referenceList(token,admin=false){if(admin&&await request(token,'rpc/admin_session_is_current','POST',{})!==true)throw Error('Admin session denied');const rows=await request(token,'official_price_references?select=*&order=name.asc,id.asc&limit=1000'+(admin?'':'&published=eq.true'));if(!Array.isArray(rows)||rows.length>=1000)throw Error('Reference catalog unavailable');return rows;}
 async function saveReference(token,f){if(await request(token,'rpc/admin_session_is_current','POST',{})!==true)throw Error('Admin session denied');const data=parseReference(f),id=f.get('id')||'';const rows=await request(token,'official_price_references'+(id?'?id=eq.'+uuid(id):''),id?'PATCH':'POST',data,'return=representation');if(!Array.isArray(rows)||rows.length!==1)throw Error('Reference not saved');return uuid(rows[0].id);}
 async function pricingLoad(token,w,q){
  const [settings,ingredients,recipes,lines]=await Promise.all([list(token,'pro_settings',w,'workspace_id.asc'),list(token,'pro_ingredients',w,'name.asc,id.asc'),list(token,'pro_recipes',w,'name.asc,id.asc'),list(token,'pro_recipe_items',w,'recipe_id.asc,ingredient_id.asc')]);
  const calc=calculate(ingredients,recipes,lines);
  let quotes=null,references=null;try{quotes=await list(token,'pro_price_quotes',w,'observed_on.desc,id.asc');}catch{}try{references=await referenceList(token);}catch{}
  const recipe=recipes.find(r=>r.id===q.get('recipe_id'))||(!q.get('recipe_id')?recipes[0]:null);
  let scenario=null,result=null,simulationError='';
  if(recipe){const f=new URLSearchParams(q);f.set('recipe_id',recipe.id);if(!f.has('margin'))f.set('margin',String(recipe.margin));if(!f.has('fee'))f.set('fee',String(recipe.fee));try{scenario=parseScenario(f);const cost=calc.costs.find(c=>c.id===recipe.id);result=simulate(cost?.batch,recipe.yield_qty,scenario);}catch{simulationError='Confira os campos e complete os custos da ficha técnica.';}}
  else if(q.get('recipe_id'))simulationError='Ficha indisponível.';
  return {region:settings[0]?.region||'',ingredients,recipes,costs:calc.costs,recipe,scenario,result,simulationError,quotes,references,estimated:!!recipe&&lines.some(l=>l.recipe_id===recipe.id&&ingredients.some(i=>i.id===l.ingredient_id&&i.reference_note)),today:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())};
 }
 async function pricingSave(token,w,f){
  const action=f.get('action');if(action==='apply-reference'){if(f.get('confirm')!=='yes')throw Error('Confirmation required');const i=uuid(f.get('ingredient_id'));if(await request(token,'rpc/pro_apply_reference','POST',{p_workspace:uuid(w),p_ingredient:i,p_reference:uuid(f.get('reference_id'))})!==i)throw Error('Reference not applied');return;}
  if(action==='apply-quote'){if(f.get('confirm')!=='yes')throw Error('Confirmation required');const q=uuid(f.get('quote_id'));if(await request(token,'rpc/pro_apply_price_quote','POST',{p_workspace:uuid(w),p_quote:q})!==q)throw Error('Quote not applied');return;}
  if(action!=='save-quote')throw Error('Invalid action');const data={workspace_id:uuid(w),...parseQuote(f)};const rows=await request(token,'pro_price_quotes','POST',data,'return=representation');if(!Array.isArray(rows)||rows.length!==1)throw Error('Quote not saved');
 }
 async function workspace(token){return uuid(await request(token,'rpc/pro_ensure_workspace','POST',{}));}
 async function list(token,table,w,sort){const rows=await request(token,table+'?workspace_id=eq.'+uuid(w)+'&order='+sort+'&limit=1000');if(!Array.isArray(rows)||rows.length>=1000)throw Error('Data limit reached');return rows;}
 async function officialList(token,admin=false){if(admin&&await request(token,'rpc/admin_session_is_current','POST',{})!==true)throw Error('Admin session denied');const rows=await request(token,'official_recipes?select=id,name,yield_qty,preparation,lesson_id,items,published&order=name.asc,id.asc&limit=500'+(admin?'':'&published=eq.true'));if(!Array.isArray(rows)||rows.length>=500)throw Error('Recipe library unavailable');return rows;}
 async function saveOfficial(token,f){if(await request(token,'rpc/admin_session_is_current','POST',{})!==true)throw Error('Admin session denied');const data=parseRecipe(f),id=f.get('id')||'';const rows=await request(token,'official_recipes'+(id?'?id=eq.'+uuid(id):''),id?'PATCH':'POST',data,'return=representation');if(!Array.isArray(rows)||rows.length!==1)throw Error('Recipe not saved');return uuid(rows[0].id);}
 async function load(token,w,planning={}){const [settings,ingredients,recipes,lines]=await Promise.all([list(token,'pro_settings',w,'workspace_id.asc'),list(token,'pro_ingredients',w,'name.asc,id.asc'),list(token,'pro_recipes',w,'name.asc,id.asc'),list(token,'pro_recipe_items',w,'recipe_id.asc,ingredient_id.asc')]);let official=null;try{official=await officialList(token);}catch{}let commerce=null;
 try{const [customers,orders,items]=await Promise.all([list(token,'pro_customers',w,'name.asc,id.asc'),list(token,'pro_orders',w,'due_date.asc,id.asc'),list(token,'pro_order_items',w,'order_id.asc,recipe_id.asc')]);commerce={customers,orders,items};}catch{}
 const managed=ingredients.some(i=>Object.hasOwn(i,'min_stock_qty'));let stock=null,stockError=false,usable=ingredients;
 try{const snapshot=await request(token,'rpc/pro_stock_snapshot','POST',{p_workspace:w});if(!snapshot||!Array.isArray(snapshot.operations)||!Array.isArray(snapshot.movements))throw Error('Invalid snapshot');usable=availableStock(ingredients,snapshot.lots,snapshot.today);stock=snapshot;}catch{stockError=managed;}
 const calc=calculate(usable,recipes,lines);let orderCalc=null,orderCount=null,planningError=false;
 if(planning.source==='orders'){try{if(!commerce)throw Error('Orders unavailable');const demand=orderDemand(recipes,commerce.orders,commerce.items,planning.until||'');orderCalc=calculate(usable,demand.recipes,lines);orderCount=demand.orderCount;}catch{planningError=true;}}
 return {region:settings[0]?.region||'',ingredients:usable,recipes,lines,official,calc,commerce,planning,orderCalc,orderCount,planningError,stock,stockError,stockManaged:managed||!!stock};}
 async function mutate(token,w,f){
  uuid(w);const a=f.get('action'),filter='?workspace_id=eq.'+w;let table,data,method='POST',suffix='';
  if(a==='stock'){const op=parseStock(f);if(await request(token,'rpc/pro_stock_apply','POST',{p_workspace:w,p_operation:op})!==op.id)throw Error('Stock operation not confirmed');return;}
  if(a==='save-order'){const {items,...order}=parseOrder(f);const saved=await request(token,'rpc/pro_save_order','POST',{p_workspace:w,p_order:order,p_items:items});if(saved!==order.id)throw Error('Order not confirmed');return;}
  if(a==='customer'){table='pro_customers';data=parseCustomer(f);if(f.get('id')){method='PATCH';suffix=filter+'&id=eq.'+uuid(f.get('id'));}else data.workspace_id=w;}
  else if(a==='import-official'){uuid(await request(token,'rpc/pro_import_official_recipe','POST',{p_recipe:uuid(f.get('recipe_id'))}));return;}
  else if(a==='settings'){table='pro_settings';data={workspace_id:w,region:text(f,'region',120,false)};suffix='?on_conflict=workspace_id';}
  else if(a==='ingredient'){table='pro_ingredients';data={name:text(f,'name',120),kind:select(f,'kind',['ingredient','packaging']),pack_qty:number(f,'pack_qty',3,'0.001','1000000'),pack_price:number(f,'pack_price',4,'0','1000000'),price_known:true,...(f.has('min_stock_qty')?{min_stock_qty:number(f,'min_stock_qty',3,'0','100000000')}:{stock_qty:number(f,'stock_qty',3,'0','100000000')})};if(f.get('id')){method='PATCH';suffix=filter+'&id=eq.'+uuid(f.get('id'));if(f.get('reference_note_present')==='yes')data.reference_note='';}else{data.workspace_id=w;data.unit=select(f,'unit',['g','ml','un']);}}
  else if(a==='recipe'){table='pro_recipes';data={name:text(f,'name',160),yield_qty:number(f,'yield_qty',0,'1','100000'),overhead:number(f,'overhead',4,'0','1000000'),margin:number(f,'margin',2,'0','99.99'),fee:number(f,'fee',2,'0','99.99'),planned_qty:number(f,'planned_qty',0,'0','100000')};if(scaled(data.margin,2)+scaled(data.fee,2)>=10000n)throw Error('Margin plus fee must be below 100%');if(f.get('id')){method='PATCH';suffix=filter+'&id=eq.'+uuid(f.get('id'));}else data.workspace_id=w;}
  else if(a==='line'){table='pro_recipe_items';data={workspace_id:w,recipe_id:uuid(f.get('recipe_id')),ingredient_id:uuid(f.get('ingredient_id')),qty:number(f,'qty',3,'0.001','1000000')};suffix='?on_conflict=workspace_id,recipe_id,ingredient_id';}
  else if(['delete-ingredient','delete-recipe','delete-line'].includes(a)){if(f.get('confirm')!=='yes')throw Error('Confirmation required');method='DELETE';if(a==='delete-line'){table='pro_recipe_items';suffix=filter+'&recipe_id=eq.'+uuid(f.get('recipe_id'))+'&ingredient_id=eq.'+uuid(f.get('ingredient_id'));}else{table=a==='delete-ingredient'?'pro_ingredients':'pro_recipes';suffix=filter+'&id=eq.'+uuid(f.get('id'));}}
  else throw Error('Invalid action');
  const rows=await request(token,table+suffix,method,data,(a==='line'||a==='settings'?'resolution=merge-duplicates,':'')+'return=representation');if(!Array.isArray(rows)||rows.length!==1)throw Error('Change not confirmed');
 }
 return {workspace,load,mutate,officialList,saveOfficial,marketingList,saveMaterial,financeLoad,financeSave,pricingLoad,pricingSave,referenceList,saveReference};
}
module.exports={createPro};
