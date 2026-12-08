'use strict';
const {clearCookie,validOrigin}=require('./auth');
const {adminPaths,renderAdmin}=require('./admin-dashboard');
const {adminBody,studentPage}=require('./academy-views');
const {renderPro}=require('./pro-views');
const {proTab,actionTab,appShell,shellCSS}=require('./app-shell');
const {officialAdmin}=require('./official-recipes-views');
const {salesBody}=require('./cakto-reconcile-views');
const {marketingAdmin,marketingPage}=require('./marketing-views');
const {renderCatalogEditor}=require('./catalog-export');
const {renderFinance}=require('./pro-finance-views');
const {renderPricing}=require('./pro-pricing-views');
const {referenceAdmin}=require('./pro-price-reference-views');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const routes=new Set(['/login','/aluno','/admin','/mfa','/mfa/enroll','/mfa/verify','/logout','/academy','/pro','/pro/marketing','/pro/cardapio','/pro/financeiro','/pro/agenda','/pro/precificacao','/primeiro-acesso','/recuperar','/nova-senha']);
const style='*{box-sizing:border-box}body{margin:0;background:#f8f2e9;color:#39251f;font:16px/1.5 system-ui;min-height:100vh;display:grid;place-items:center;padding:24px}main{width:min(100%,460px);background:#fffdf9;border:1px solid #e7d5bf;border-radius:22px;padding:32px;box-shadow:0 15px 55px #4a2b1610}h1{font:32px Georgia;margin:18px 0}small{letter-spacing:3px;color:#8b6330}label{display:block;margin-top:14px;font-weight:600}input,select,button{font:inherit;width:100%;padding:13px;border:1px solid #cfbaa2;border-radius:9px;margin-top:6px}button{background:#432b21;color:#fff;border:0;font-weight:700;cursor:pointer;margin-top:18px}a{color:#73501e}code{overflow-wrap:anywhere}nav{margin:18px 0}';
function page(res,status,title,body){res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | Bia Sabino</title><style>'+style+'</style><main><small>BIA SABINO · ACADEMY</small><h1>'+esc(title)+'</h1>'+body+'</main></html>');}
function redirect(res,to,cookie){res.writeHead(303,{Location:to,'Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})});res.end();}
function login(res,status=200,msg='',enabled=false){page(res,status,'Bem-vinda à sua cozinha',esc(msg)+'<p>Entre com o e-mail e a senha da sua conta.</p><form method="post" action="/login"><label>E-mail<input type="email" name="email" autocomplete="username" required maxlength="254"></label><label>Senha<input type="password" name="password" autocomplete="current-password" required maxlength="1024"></label><button>Entrar</button></form>'+(enabled?'<nav><a href="/primeiro-acesso">Primeiro acesso</a> · <a href="/recuperar">Esqueci minha senha</a></nav>':'')+'<nav><a href="/">Voltar ao início</a></nav>');}
const logout='<form method="post" action="/logout"><button>Sair</button></form>';
function verifyForm(id){return '<form method="post" action="/mfa/verify"><input type="hidden" name="factor" value="'+esc(id)+'"><label>Código de 6 dígitos<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><button>Confirmar código</button></form>';}
async function form(req,max=8192){if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']||''))throw Error('invalid form');let total=0;const chunks=[];for await(const chunk of req){total+=chunk.length;if(total>max)throw Error('form too large');chunks.push(chunk);}return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));}
function createAuthRoutes({origin,auth,sessions,adminRead,adminAccess,academy,pro,reconciliation,recovery}){return async(req,res,path)=>{if(!routes.has(path)&&!adminPaths.has(path))return false;try{
 if(!auth||!origin||!sessions){page(res,503,'Acesso em preparação','A integração ainda não está configurada.');return true;}
 if(!['GET','POST'].includes(req.method)){page(res,405,'Método não permitido','');return true;}
 if(req.method==='POST'&&!validOrigin(req.headers.origin,origin)){page(res,403,'Acesso negado','Origem da solicitação inválida.');return true;}
 if(path==='/login'){if(req.method==='GET'){login(res,200,'',!!recovery?.enabled);return true;}try{const f=await form(req);const pair=await auth.login(f.get('email'),f.get('password'));const current=await sessions.start(pair);if(!current)throw Error('invalid session');redirect(res,current.identity.admin?'/admin':'/aluno',current.cookie);}catch{login(res,401,'Não foi possível entrar. Confira seus dados ou tente novamente.',!!recovery?.enabled);}return true;}
 if(['/primeiro-acesso','/recuperar','/nova-senha'].includes(path)){
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(!recovery?.enabled){page(res,503,'Primeiro acesso em preparação','<p>O fluxo de acesso por e-mail ainda está em homologação.</p><a href="/login">Voltar</a>');return true;}
  const client=req.socket.remoteAddress||'local',emailField='<label>E-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label>';
  const nav='<nav><a href="/login">Voltar ao login</a> · <a href="/recuperar">Solicitar novo código</a></nav>';
  if(path==='/recuperar'){
   if(req.method==='POST'){try{const f=await form(req);await recovery.send(f.get('email'),client);}catch{}page(res,200,'Confira seu e-mail','<p>Se existir uma conta elegível, você receberá um código de recuperação. Confira também o spam.</p><a href="/nova-senha">Já tenho meu código</a>'+nav);return true;}
   page(res,200,'Recuperar acesso','<p>Informe o e-mail cadastrado na Academy.</p><form method="post" action="/recuperar">'+emailField+'<button>Solicitar código</button></form>'+nav);return true;
  }
  const first=path==='/primeiro-acesso',title=first?'Crie sua primeira senha':'Crie uma nova senha';
  let message='',status=200;
  if(req.method==='POST'){try{const f=await form(req);await recovery.reset(first?'invite':'recovery',f.get('email'),f.get('code'),f.get('password'),f.get('confirm_password'),client);page(res,200,'Senha definida','<p>Agora entre com seu e-mail e sua nova senha.</p><a href="/login">Entrar na Academy</a>');return true;}catch{message='<p role="alert">Não foi possível concluir. Confira o código e a senha ou solicite um novo código. Administradores devem usar o processo administrativo de recuperação.</p>';status=400;}}
  page(res,status,title,message+'<p>Utilize o código recebido no e-mail da Bia Sabino Academy.</p><form method="post" action="'+path+'">'+emailField+'<label>Código de 6 dígitos<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></label><label>Nova senha (mínimo 12 caracteres)<input type="password" name="password" minlength="12" maxlength="72" required autocomplete="new-password"></label><label>Repita a senha<input type="password" name="confirm_password" minlength="12" maxlength="72" required autocomplete="new-password"></label><button>Definir senha</button></form>'+nav);return true;
 }
 if(path==='/logout'&&req.method==='POST'){try{await sessions.end(req.headers.cookie);}catch{}redirect(res,'/login',clearCookie());return true;}
 const current=await sessions.resume(req.headers.cookie);if(!current){redirect(res,'/login',clearCookie());return true;}
 if(current.cookie)res.setHeader('Set-Cookie',current.cookie);const s=current.identity;const token=current.state.access;
 if(path==='/aluno'&&req.method==='GET'){const products=await auth.activeProducts(token);const labels={'especial-de-natal':'Especial de Natal','confeitaria-pro':'Confeitaria PRO','ads-pro':'ADS PRO'};if(typeof auth.catalog==='function'){try{for(const p of await auth.catalog(token))labels[p.slug]=p.name;}catch{}}const active=products;let history='<p>Consulta de compras indisponível.</p>';try{const orders=await auth.myOrders(token);history=orders.length?'<ul>'+orders.map(o=>'<li><strong>'+esc(o.products.join(', ')||'Pedido '+o.order_id)+'</strong> · '+esc(({paid:'Pago',refunded:'Reembolsado',chargedback:'Contestado'})[o.status])+' · '+esc(new Intl.NumberFormat('pt-BR',{style:'currency',currency:o.currency}).format(Number(o.amount_minor)/100))+'</li>').join('')+'</ul>':'<p>Nenhuma compra Cakto registrada até o momento.</p>';}catch{}const studentBody='<div class="eyebrow">Sua área de aprendizado</div><h1>Bem-vindo à Bia Sabino</h1><p>Seus produtos e ferramentas em um só lugar.</p><div class="atelier-hero"><section><small>Academy · Especial de Natal</small><h2>Aprenda no seu ritmo</h2><p>Explore as aulas disponíveis para os seus acessos.</p><a class="button" href="/academy">Abrir Academy</a></section><img src="/assets/bia.webp" alt="Bia Sabino"></div><section class="panel"><h2>Meus acessos</h2>'+(active.length?'<div class="atelier-grid">'+active.map(k=>'<article class="card"><h3>'+esc(Object.hasOwn(labels,k)?labels[k]:k)+'</h3><p>Acesso ativo</p>'+(k==='confeitaria-pro'?'<a class="button" href="/pro">Abrir ateliê</a>':'<a class="button" href="/academy">Ver aulas</a>')+'</article>').join('')+'</div>':'<p>Nenhum produto ativo no momento.</p>')+'</section><section class="panel"><h2>Minhas compras</h2>'+history+'</section>'+(s.admin?'<p><a class="button" href="/admin">Painel administrativo</a></p>':'');
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'});
 res.end('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meus acessos | Bia Sabino</title><style>*{box-sizing:border-box}body{margin:0}.panel,.card{padding:20px;margin:14px 0;border:1px solid #ded8cc}.button,button{display:inline-block;text-decoration:none;padding:10px 15px;font:inherit;cursor:pointer}'+shellCSS+'</style></head><body>'+appShell('/aluno','Meus acessos',studentBody,{mode:active.includes('confeitaria-pro')?'studentPro':'academy'})+'</body></html>');return true;}
 if(path==='/pro/financeiro'||path==='/pro/agenda'){
  if(s.admin&&!s.adminReady){redirect(res,'/mfa');return true;}
  if(!(await auth.activeProducts(token)).includes('confeitaria-pro')){page(res,403,'Acesso restrito','<p>Agenda e financeiro são exclusivos do Confeitaria PRO.</p><a href="/aluno">Meus produtos</a>');return true;}
  const mode=path==='/pro/agenda'?'agenda':'financeiro';let data=null,message='',status=200;
  try{const w=await pro.workspace(token);
   if(req.method==='POST'){try{const f=await form(req,65536);if(f.get('action')!==(mode==='agenda'?'task':'cash'))throw Error('Invalid action');await pro.financeSave(token,w,f);redirect(res,path+'?saved=1');return true;}catch{message='Não foi possível confirmar a alteração. Confira a data, o saldo, a conta ou a encomenda antes de repetir.';status=400;}}
   const params=new URL(req.url,'http://localhost').searchParams;data=await pro.financeLoad(token,w,{from:(params.get('from')||'').slice(0,10),to:(params.get('to')||'').slice(0,10)},mode);
   if(!message&&params.get('saved')==='1')message='Registro confirmado.';
  }catch{status=503;message=message||'Não foi possível carregar os registros.';}
  renderFinance(res,data,mode,message,status);return true;
 }
 if(path==='/pro/precificacao'){
  if(s.admin&&!s.adminReady){redirect(res,'/mfa');return true;}
  if(!(await auth.activeProducts(token)).includes('confeitaria-pro')){page(res,403,'Acesso restrito','<p>Precificação avançada é exclusiva do Confeitaria PRO.</p><a href="/aluno">Meus produtos</a>');return true;}
  let data=null,message='',status=200;
  try{const w=await pro.workspace(token);
   if(req.method==='POST'){try{await pro.pricingSave(token,w,await form(req,65536));redirect(res,'/pro/precificacao?saved=1');return true;}catch{message='Não foi possível registrar a cotação. Confira campos, data e confirmação.';status=400;}}
   const q=new URL(req.url,'http://localhost').searchParams;data=await pro.pricingLoad(token,w,q);
   if(!message&&q.get('saved')==='1')message='Registro confirmado.';
  }catch{status=503;message=message||'Não foi possível carregar os custos.';}
  renderPricing(res,data,message,status);return true;
 }
 if(path==='/pro/cardapio'){
  if(s.admin&&!s.adminReady){redirect(res,'/mfa');return true;}
  if(!(await auth.activeProducts(token)).includes('confeitaria-pro')){page(res,403,'Acesso restrito','<p>O editor de cardápios é exclusivo do Confeitaria PRO.</p><a href="/aluno">Meus produtos</a>');return true;}
  if(req.method!=='GET'){page(res,405,'Método não permitido','');return true;}
  renderCatalogEditor(res);return true;
 }
 if(path==='/pro/marketing'){
  if(s.admin&&!s.adminReady){redirect(res,'/mfa');return true;}
  if(!(await auth.activeProducts(token)).includes('confeitaria-pro')){page(res,403,'Acesso restrito','<p>Marketing PRO é exclusivo do plano Confeitaria PRO.</p><a href="/aluno">Meus produtos</a>');return true;}
  if(req.method!=='GET'){page(res,405,'Método não permitido','');return true;}
  const params=new URL(req.url,'http://localhost').searchParams,q={};for(const k of ['format','objective','occasion','id'])q[k]=(params.get(k)||'').slice(0,120);
  let rows=null;try{rows=await pro.marketingList(token);}catch{}
  marketingPage(res,rows,q,rows===null?503:200);return true;
 }
 if(path==='/pro'){
  if(s.admin&&!s.adminReady){redirect(res,'/mfa');return true;}
  const active=await auth.activeProducts(token);
  if(!active.includes('confeitaria-pro')){renderPro(res,null,'Seu acesso ao Confeitaria PRO não está ativo.',403);return true;}
  let data=null,message='',status=200,tab=proTab(new URL(req.url,'http://localhost').searchParams.get('tab'));
  try{const w=await pro.workspace(token);
   if(req.method==='POST'){try{const f=await form(req,65536);tab=actionTab(f.get('action'));await pro.mutate(token,w,f);redirect(res,'/pro?tab='+tab+'&saved=1');return true;}catch{message='Não foi possível confirmar a alteração. Confira os campos e os vínculos da ficha antes de repetir.';status=400;}}
   const q=new URL(req.url,'http://localhost').searchParams;data=await pro.load(token,w,{source:q.get('source')==='orders'?'orders':'manual',until:(q.get('until')||'').slice(0,10)});
   if(!message&&new URL(req.url,'http://localhost').searchParams.get('saved')==='1')message='Dados atualizados.';
  }catch{message=message||'Não foi possível carregar o Confeitaria PRO. Verifique a instalação do SQL e o acesso.';status=503;}
  renderPro(res,data,message,status,tab);return true;
 }
 if(path==='/academy'){
  if(s.admin&&!s.adminReady){redirect(res,'/mfa');return true;}
  let rows=null,completed=[],message='';
  try{if(req.method==='POST'){const f=await form(req);await academy.complete(token,f);message='Aula marcada como concluída.';}rows=await academy.list(token);completed=await academy.progress(token);}catch{message=message||'Não foi possível confirmar a operação. Verifique seu acesso e tente novamente.';}
  let official=[];try{official=await pro.officialList(token);}catch{}
  studentPage(res,rows,completed,message,new URL(req.url,'http://localhost').searchParams.get('lesson')||'',official);return true;
 }
 if(!s.admin){page(res,403,'Acesso restrito','Esta área é exclusiva da administração.'+logout);return true;}
 if(['/admin/academy','/admin/catalogo','/admin/alunos/novo'].includes(path)){
  if(!s.adminReady){redirect(res,'/mfa');return true;}
  let data={},message='';
  try{
   if(req.method==='POST'){const f=await form(req);
    if(path==='/admin/academy'){await academy.saveLesson(token,f);message='Aula salva.';}
    else if(path==='/admin/catalogo'){await academy.saveProduct(token,f);message='Produto salvo.';}
    else{await academy.createStudent(token,f);message='Conta criada. Libere os produtos em Permissões. Nenhum e-mail foi enviado.';}
   }
   if(path==='/admin/academy'){data.products=await academy.products(token);data.lessons=await academy.list(token,true);}
   if(path==='/admin/catalogo')data.products=await academy.products(token);
  }catch{message=message?message+' Não foi possível atualizar a lista.':'Não foi possível confirmar a operação. Verifique os campos, a sessão e a instalação do SQL antes de repetir.';}
  renderAdmin(res,path,null,null,1,adminBody(path,data,message));return true;
 }
 if(path==='/admin/precos-referencia'){
  if(!s.adminReady){redirect(res,'/mfa');return true;}
  let rows=null,message='';
  try{if(req.method==='POST'){await pro.saveReference(token,await form(req,65536));redirect(res,'/admin/precos-referencia?saved=1');return true;}if(new URL(req.url,'http://localhost').searchParams.get('saved')==='1')message='Referência salva.';}catch{message='Não foi possível salvar. Confira a data, os dados e a existência de referência com o mesmo nome, tipo e unidade.';}
  try{rows=await pro.referenceList(token,true);}catch{message=message||'Não foi possível carregar referências.';}
  renderAdmin(res,path,null,null,1,referenceAdmin(rows,message));return true;
 }
 if(path==='/admin/marketing'){
  if(!s.adminReady){redirect(res,'/mfa');return true;}
  let rows=null,message='';
  try{if(req.method==='POST'){await pro.saveMaterial(token,await form(req,65536));redirect(res,'/admin/marketing?saved=1');return true;}if(new URL(req.url,'http://localhost').searchParams.get('saved')==='1')message='Material salvo.';}catch{message='Não foi possível salvar. Confira os campos e o link do material.';}
  try{rows=await pro.marketingList(token,true);}catch{message=message||'Não foi possível carregar a biblioteca.';}
  renderAdmin(res,path,null,null,1,marketingAdmin(rows,message));return true;
 }
 if(path==='/admin/receitas'){
  if(!s.adminReady){redirect(res,'/mfa');return true;}
  let data={},message='';
  try{if(req.method==='POST'){await pro.saveOfficial(token,await form(req,65536));redirect(res,'/admin/receitas?saved=1');return true;}if(new URL(req.url,'http://localhost').searchParams.get('saved')==='1')message='Receita salva.';}catch{message='Não foi possível salvar. Confira o formato dos ingredientes, rendimento e sessão.';}
  try{data.rows=await pro.officialList(token,true);data.lessons=await academy.list(token,true);}catch{message=message||'Não foi possível carregar o catálogo.';}
  renderAdmin(res,path,null,null,1,officialAdmin(data,message));return true;
 }
 if(path==='/admin/vendas'){
  if(!s.adminReady){redirect(res,'/mfa');return true;}
  let data={ready:!!reconciliation?.ready},message='';
  try{if(req.method==='POST'){const f=await form(req);if(f.get('inspect_offers')==='yes'){data.offers=await reconciliation.inspectOffers(token);message='Consulta de ofertas concluída. Nenhuma regra de entrega foi alterada.';}else if(f.has('mapping_action')){await reconciliation.save(token,f);message='Vínculo atualizado. Nenhum acesso foi alterado.';}else{data.order=await reconciliation.lookup(token,f.get('order_id'));message='Consulta concluída. Nenhuma entrega foi executada.';}}
  }catch{message='Não foi possível confirmar a operação. Verifique a sessão, os identificadores e as credenciais antes de repetir.';}
  try{data.mappings=await reconciliation.mappings(token);data.products=await academy.products(token);}catch{message=message||'Não foi possível carregar os vínculos.';}
  try{data.jobs=await adminRead.liveJobs(token);}catch{}
  try{data.liveRules=await adminRead.liveRules(token);}catch{}
  renderAdmin(res,path,null,null,1,salesBody(data,message));return true;
 }
 if(path==='/admin/permissoes'){
  if(!s.adminReady){redirect(res,'/mfa');return true;}
  if(req.method==='GET'){renderAdmin(res,path,null);return true;}
  let snapshot=null,purchases=null,message='';
  try{
   const f=await form(req);const id=f.get('user_id');
   if(f.has('action')){const result=await adminAccess.change(token,f);message=result==='changed'?'Permissão atualizada e registrada na auditoria.':'Nenhuma alteração necessária.';}
   snapshot=await adminAccess.snapshot(token,id);
   if(f.get('purchase_record')==='yes'&&!f.has('action')){await academy.recordPurchase(token,f);message='Compra manual registrada. A liberação de acesso é independente.';}
   try{purchases=await academy.purchases(token,id);}catch{}
  }catch{message=message?message+' Não foi possível recarregar a consulta.':'Não foi possível confirmar a operação. Verifique a conta, a sessão, a validade informada e a instalação do SQL; consulte novamente antes de repetir.';}
  renderAdmin(res,path,null,{snapshot,message,purchases});return true;
 }
 if(adminPaths.has(path)&&req.method==='GET'){if(!s.adminReady){redirect(res,'/mfa');return true;}if(path==='/admin/alunos'||path==='/admin/auditoria'||path==='/admin/integracoes'){let detail=null;const raw=new URL(req.url,'http://localhost').searchParams.get('page')||'1';const n=/^[1-9][0-9]{0,4}$/.test(raw)&&Number(raw)<=10000?Number(raw):1;try{detail=path==='/admin/alunos'?await adminRead.accounts(token,n):path==='/admin/auditoria'?await adminRead.audit(token):await adminRead.caktoEvents(token);}catch{}renderAdmin(res,path,null,detail,n);return true;}let products=null;try{products=await auth.catalog(token);}catch{}renderAdmin(res,path,products);return true;}
 if(path==='/mfa'&&req.method==='GET'){if(s.adminReady){redirect(res,'/admin');return true;}page(res,200,'Proteja seu acesso',s.factors.length?'<p>Informe o código do seu aplicativo autenticador.</p>'+s.factors.map(f=>verifyForm(f.id)).join(''):'<p>Configure um aplicativo autenticador TOTP antes de acessar o ADMIN.</p><form method="post" action="/mfa/enroll"><button>Configurar autenticação em dois fatores</button></form>');return true;}
 if(path==='/mfa/enroll'&&req.method==='POST'&&!s.factors.length){const f=await auth.enroll(token);if(!f.id||!f.totp?.secret)throw Error('factor unavailable');page(res,200,'Configure o autenticador','<p>Adicione uma conta baseada em tempo (TOTP) e digite esta chave no seu aplicativo autenticador. Não compartilhe a chave.</p><code>'+esc(f.totp.secret)+'</code>'+verifyForm(f.id));return true;}
 if(path==='/mfa/verify'&&req.method==='POST'){const f=await form(req);const pair=await auth.verify(token,f.get('factor'),f.get('code'));const upgraded=await sessions.upgrade(current,pair);if(!upgraded)throw Error('MFA not verified');redirect(res,'/admin',upgraded.cookie);return true;}
 page(res,405,'Método não permitido','');return true;
 }catch{page(res,503,'Não foi possível continuar','<p>Confira a configuração ou tente novamente.</p><a href="/login">Voltar ao login</a>');return true;}};}
module.exports={createAuthRoutes,routes};
