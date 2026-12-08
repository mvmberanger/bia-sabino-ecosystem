'use strict';
const {randomUUID}=require('node:crypto');
const {statuses}=require('./pro-orders');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(n)/100);
const decimal=n=>(Number(n)/100).toFixed(2);
const hid=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
const input=(label,name,value='',type='text',attrs='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
const options=(rows,selected)=>rows.map(([id,label])=>'<option value="'+esc(id)+'"'+(id===selected?' selected':'')+'>'+esc(label)+'</option>').join('');
function customerForm(c={}){return '<form method="post" action="/pro">'+hid('action','customer')+hid('id',c.id||'')+'<div class="grid">'+input('Nome','name',c.name,'text','maxlength="160" required')+input('Telefone / WhatsApp','phone',c.phone,'tel','maxlength="40"')+'</div><label>Observações<textarea name="notes" maxlength="1000">'+esc(c.notes)+'</textarea></label><label>Cadastro<select name="active">'+options([['yes','Ativo'],['no','Arquivado']],c.active===false?'no':'yes')+'</select></label><button>Salvar cliente</button></form>';}
function orderForm(customers,recipes,items=[],o={}){
 const customerOptions=customers.filter(c=>c.active||c.id===o.customer_id).map(c=>[c.id,c.name+(c.active?'':' (arquivado)')]);
 if(!customerOptions.length||!recipes.length)return '<p>Cadastre pelo menos um cliente ativo e uma ficha técnica antes de registrar a encomenda.</p>';
 const rows=Array.from({length:Math.min(50,Math.max(8,items.length+4))},(_,n)=>{
  const line=items[n]||{};
  return '<div class="grid card"><label>Produto '+(n+1)+'<select name="recipe_id"><option value="">Não incluir</option>'+options(recipes.map(r=>[r.id,r.name]),line.recipe_id)+'</select></label>'+input('Quantidade','quantity',line.quantity??'','number','min="1" max="100000" step="1"')+input('Preço de venda por unidade (R$)','unit_price',line.unit_price_minor==null?'':decimal(line.unit_price_minor),'text','inputmode="decimal" maxlength="16"')+'</div>';
 }).join('');
 const states=Object.entries(statuses).filter(([k])=>o.id||!['delivered','canceled'].includes(k));
 return '<form method="post" action="/pro">'+hid('action','save-order')+hid('id',o.id||randomUUID())+hid('version',o.version||0)+'<div class="grid"><label>Cliente<select name="customer_id" required><option value="">Selecione</option>'+options(customerOptions,o.customer_id)+'</select></label>'+input('Entrega','due_date',o.due_date,'date','required min="2000-01-01" max="2100-12-31"')+'<label>Status<select name="status">'+options(states,o.status||'quote')+'</select></label>'+input('Valor recebido (R$)','received',decimal(o.received_minor||0),'text','readonly')+'</div><label>Observações e personalização<textarea name="notes" maxlength="1000">'+esc(o.notes)+'</textarea></label><p>Preencha produto, quantidade e preço de venda em cada linha usada. Deixe as demais vazias. O preço é registrado no pedido, sem alterar a ficha técnica.</p>'+rows+'<p>Entregue e Cancelada encerram o pedido e bloqueiam novas alterações. Registre sinais, saldos e estornos em <a href="/pro/financeiro">Caixa e financeiro</a>. Salvar a encomenda não movimenta caixa ou estoque.</p><button>Salvar encomenda</button></form>';
}
function commercePanels(commerce,recipes,tab='all'){
 if(!commerce)return '<section class="panel" id="encomendas"><h2>Clientes e encomendas</h2><p>Módulo indisponível. Verifique a instalação do SQL V2.1.</p></section>';
 const {customers,orders,items}=commerce,byCustomer=new Map(customers.map(c=>[c.id,c.name])),byOrder=new Map();
 for(const i of items){if(!byOrder.has(i.order_id))byOrder.set(i.order_id,[]);byOrder.get(i.order_id).push(i);}
 const open=orders.filter(o=>['confirmed','production','ready'].includes(o.status));
 const html='<section class="panel" id="clientes"><h2>Clientes</h2><details><summary>+ Novo cliente</summary>'+customerForm()+'</details>'+(customers.length?customers.map(c=>'<details><summary>'+esc(c.name)+' · '+(c.active?'Ativo':'Arquivado')+'</summary>'+customerForm(c)+'</details>').join(''):'<p>Nenhum cliente cadastrado.</p>')+'</section><section class="panel" id="encomendas"><h2>Encomendas</h2><div class="stats"><div>Em andamento<strong>'+open.length+'</strong></div><div>Valor em andamento<strong>'+money(open.reduce((n,o)=>n+Number(o.total_minor),0))+'</strong></div><div>Saldo a receber (em andamento)<strong>'+money(open.reduce((n,o)=>n+Number(o.total_minor)-Number(o.received_minor),0))+'</strong></div></div><p>Use a lista de compras por encomendas para consolidar pedidos confirmados ou em produção. Orçamentos e pedidos prontos, entregues ou cancelados ficam fora do cálculo.</p><details><summary>+ Nova encomenda</summary>'+orderForm(customers,recipes)+'</details>'+(orders.length?orders.map(o=>{
 const ls=byOrder.get(o.id)||[],closed=['delivered','canceled'].includes(o.status);
 return '<details><summary>'+esc(o.due_date)+' · '+esc(byCustomer.get(o.customer_id)||'Cliente')+' · '+esc(statuses[o.status]||o.status)+' · '+money(o.total_minor)+'</summary><ul>'+ls.map(i=>'<li>'+esc(i.recipe_name)+' × '+esc(i.quantity)+' · '+money(i.unit_price_minor)+' / un.</li>').join('')+'</ul><p>Recebido: '+money(o.received_minor)+' · Saldo: '+money(Number(o.total_minor)-Number(o.received_minor))+'</p>'+(closed?'<p>Pedido encerrado. Recebimentos e estornos elegíveis podem ser registrados no <a href="/pro/financeiro">financeiro</a>.</p>':orderForm(customers,recipes,ls,o))+'</details>';
 }).join(''):'<p>Nenhuma encomenda cadastrada.</p>')+'</section>';
 const marker='<section class="panel" id="encomendas">',at=html.indexOf(marker);return tab==='clientes'?html.slice(0,at):tab==='encomendas'?html.slice(at):html;
}
function planningPanel(data){
 const p=data.planning||{},isOrder=p.source==='orders';
 return '<form method="get" action="/pro"><input type="hidden" name="tab" value="compras"><div class="grid"><label>Origem da lista<select name="source">'+options([['manual','Planejamento manual'],['orders','Encomendas confirmadas / em produção']],isOrder?'orders':'manual')+'</select></label>'+input('Considerar entregas até (opcional)','until',p.until,'date')+'</div><button>Atualizar lista</button></form>'+(isOrder?(data.planningError?'<p class="warning">Não foi possível calcular as encomendas. Confira o período e a instalação do módulo. Nenhum planejamento manual foi usado como substituto.</p>':'<p><strong>'+esc(data.orderCount)+' encomenda(s) consideradas.</strong> Demanda manual excluída. Para produção iniciada, a lista representa a receita completa, não o saldo de produção.</p>'):'<p>Origem: quantidades definidas manualmente nas fichas técnicas.</p>');
}
module.exports={commercePanels,planningPanel,orderForm,customerForm};
