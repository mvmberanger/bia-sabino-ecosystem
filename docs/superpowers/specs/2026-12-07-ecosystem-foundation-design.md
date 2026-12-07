# Bia Sabino — Fundação do ecossistema V1
Data: 2026-12-07. Especificação arquitetural para revisão; não é implementação.

## Estado verificado
O main contém a página coming soon, Node.js >=20 sem dependências externas, server.js com rotas estáticas GET/HEAD e CSP restritiva, e npm test (node --test). README confirma ausência de autenticação, checkout, banco e área de membros. .gitignore exclui .env e variantes (exceto .env.example). A integração Supabase conectada à conversa não tem permissão sobre o novo projeto. Não aplicar migrations remotamente até validar o destino.
Projeto alvo exclusivo: gntgpottpdtyrrytpaon. Repositório mvmberanger/bia-sabino-ecosystem. Domínio pretendido biasabino.mvbglobal.site. Não vincular GitHub diretamente ao Supabase, não modificar outros projetos, preservar main e página atual até homologação.

## Objetivos e escopo
Uma aplicação Node.js na Hostinger, com Academy, Confeitaria PRO e ADMIN centralizado; um Supabase exclusivo para Auth, PostgreSQL e Storage. Interface responsiva mobile-first, identidade Bia Sabino (marfim/cacau/dourado, contraste acessível), menu lateral desktop e navegação móvel. Referência funcional Massucar, sem copiar ativos ou código. Preparar pt-BR, es e en sem bloquear lançamento brasileiro. Implementar em fases, sem prometer módulos indisponíveis.

## Fase 1: fundação
Preservar / e assets atuais; criar rotas de homologação independentes para login, área do aluno e admin. Evoluir o servidor de forma incremental, com dependências fixadas e lockfile, configuração validada e CSP ajustada de forma mínima para os recursos efetivamente usados. Usar Supabase Auth com sessão validada no servidor em ações protegidas; acesso por e-mail autenticado, não apenas digitação de endereço. ADMIN com autorização independente do perfil editável pelo aluno. Publicar .env.example sem valores secretos: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY (somente backend, quando necessária), PORT. Sem log de tokens ou chaves. Usar a identidade do usuário autenticado para consultas ordinárias; chave privilegiada só em operações internas autorizadas.

## Dados e permissões
Separar catálogo de venda (ofertas/produtos/planos) de produtos físicos das confeitarias. Entidades propostas:
- profiles (id vinculado a auth.users, idioma, preferências);
- workspaces, workspace_members (negócio e papéis owner/member);
- catalog_products, offers, entitlements, purchases, payment_events (id externo único e idempotência);
- courses, modules, lessons, lesson_progress, course_materials;
- recipe_templates e recipe_template_items (fichas oficiais versionadas e rendimentos);
- workspace_recipes, workspace_recipe_items, ingredients, ingredient_prices, bakery_products e product_variants;
- stock_lots, stock_movements, customers, orders, order_items, production_plans;
- shopping_lists e shopping_list_items; ledger_entries e digital_catalogs em fases posteriores.
UUID, timestamps, constraints, chaves estrangeiras e índices de ownership. Toda informação privada de confeitaria vinculada ao workspace; integridade referencial impede relacionar objetos de empresas diferentes. Catálogo oficial gerenciado pelo ADMIN, receitas personalizadas separadas. Entitlements conferidos no backend e no acesso aos dados, não somente ocultando botões.
RLS em tabelas expostas, grants mínimos explícitos para roles, políticas SELECT/INSERT/UPDATE/DELETE com associação válida e WITH CHECK. ADMIN não derivado de user_metadata. Storage privado para materiais de curso, com acesso condicionado a entitlement e URLs assinadas quando necessário. Testar dois usuários de empresas distintas, usuário sem compra, usuário PRO e administrador. Nunca executar SQL em Crayon Harbor ou CalisForce.

## Fase 2: Academy e comercial
Login, dashboard de aluno, cursos e aulas em vídeo, receitas e materiais, progresso, ADMIN para publicar conteúdos, gerenciar produtos e permissões. Vídeos externos incorporados não garantem impossibilidade de cópia; evitar promessa de proteção absoluta. Checkout Cakto a integrar após confirmação do esquema de autenticação, eventos e IDs reais. Webhook validado no servidor, processamento transacional idempotente, acesso só após confirmação válida, tratamento de reembolso e cancelamento. Produtos e ofertas configuráveis, sem preços hardcoded nos vídeos. Acesso ao curso já comprado nunca bloqueado por upsell.

## Fase 3: Confeitaria PRO MVP
1. Ingredientes e embalagens: unidade base, quantidade e custo da embalagem de compra, preço unitário preciso, estoque por lote/validade, entradas e ajustes auditáveis.
2. Receitas e produtos: fichas com rendimento efetivo, ingredientes, variações de peso/sabor e embalagens. Templates da Bia podem ser copiados e adaptados sem alterar o original.
3. Precificação: custo de ingredientes por quantidade efetivamente consumida, mão de obra, energia, embalagem, perdas e taxas. Usar DECIMAL/NUMERIC, não float para dinheiro. Preço sugerido = custo total por unidade / (1 - margem desejada - taxas proporcionais), desde que denominador positivo; taxas fixas incluídas no custo. Distinguir margem de markup. Moeda e localidade explícitas. Preço manual tem precedência; referências pesquisadas são opcionais, datadas, com fonte, unidade e região; não inventar valores ou garantir margem.
4. Encomendas e compras: cliente, itens, variantes, quantidades, status e prazo. Consolidar necessidade a partir da ficha versionada e rendimento; descontar estoque utilizável e disponível (não vencido/não reservado), arredondar apenas quantidade de compra quando necessário. Evitar baixa dupla: reserva e consumo distintos, transacionais e idempotentes. Lista editável/checável, sem baixa automática só por gerar uma lista.
5. Agenda de produção e entregas básica; dashboard com próximos pedidos, alertas de estoque e atalhos.

## Fase 4: expansão
Cardápio público opt-in, catálogo de imagens licenciadas, marketing Instagram/WhatsApp, financeiro e relatórios, orçamentos PDF, SaaS/assinaturas, equipe. Nenhuma cobrança recorrente sem consentimento e condições explícitas. Preços regionais por país/estado/cidade e moedas; conversões de unidade por dimensão, sem converter volume para massa sem densidade específica. Internacionalização de textos e formatos independente do banco. Ads PRO separado. 

## Sequência de entrega e aceitação
A. Revisão desta especificação. B. Plano técnico e migrations versionadas, validadas em ambiente de teste. C. Configurar variáveis na Hostinger apenas para Bia; executar migrations no projeto alvo por SQL Editor/CLI com confirmação de referência, sem vinculação GitHub. D. Testar autenticação e isolamento, acesso por plano, cálculos, idempotência e ausência de segredos no repositório. E. Homologar interface desktop/mobile e preservar página atual. F. Publicar somente após validação.
Prioridade sazonal: Academy + compras/precificação/estoque/encomendas MVP antes de funcionalidades avançadas. A disponibilidade dos módulos anunciados precisa corresponder à oferta real. Fichas técnicas, direitos de uso de imagens, conteúdo de aulas e termos de acesso dependem dos materiais efetivos e definição comercial. Preço e duração do acesso PRO permanecem decisões comerciais, não bloqueiam o desenho da fundação.
