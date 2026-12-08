# V1.9 — instalação e homologação da entrega Cakto

Projeto exclusivo: gntgpottpdtyrrytpaon.
Branch main, mesma hospedagem e domínio.

1. Execute database/cakto-live-delivery-v1.sql no Supabase da Bia. As seis verificações no final devem ser true. Não execute o script novamente se já instalado.
2. Na Hostinger, mantenha CAKTO_LIVE_ENABLED=false. Faça redeploy. /admin/vendas deve mostrar a fila comercial vazia. O endpoint /webhooks/cakto/live deve responder 503 a POST enquanto desativado; /webhooks/cakto continua exclusivamente homologação.
3. Reúna os IDs reais dos produtos Cakto e das ofertas (o identificador do pedido não é o identificador da oferta), os entregáveis do catálogo correspondentes, moeda, preço mínimo efetivamente cobrado em centavos e duração em dias ou permanente. A documentação de detalhe do pedido não garante a presença do ID da oferta; a oferta vem da notificação assinada, e a identidade e situação atual do pedido são reconferidas na API.
4. As regras de produção são separadas dos vínculos preliminares em /admin/vendas. Não há regras inseridas nesta migração. Configure as regras apenas após aprovação comercial explícita.
5. Confirme as credenciais Cakto Client ID / Client Secret com escopo de leitura de pedidos, e a consulta a pedido real em /admin/vendas. Configure webhook separado para purchase_approved, refund, chargeback. Seu segredo distinto vai em CAKTO_LIVE_WEBHOOK_SECRET na Hostinger, não no GitHub. Não use o segredo da API como segredo de webhook. Não compartilhe chaves.
6. Homologue primeiro acesso e recuperação reais (AUTH_RECOVERY_ENABLED=true, modelos de convite e recuperação em português, SMTP já verificado). Confira dois usuários e MFA. Não desative MFA.
7. Após aprovar as regras e confirmar que a fila, a API e o primeiro acesso funcionam, ative CAKTO_LIVE_ENABLED=true para uma compra controlada. Não abra tráfego. Confira fila, pedido, produtos, e-mail, login, Academy e PRO, duplicidade, reembolso e preservação de outro acesso independente. Use o painel Cakto para reenviar eventos com falha; respostas HTTP de erro não são automaticamente retentadas pela Cakto.
8. Falhas externas recebem tentativas locais com atraso; depois de oito tentativas a fila fica em revisão. Reenvie o evento depois de corrigir o motivo. Pré-chargeback e MED exigem revisão, não são classificados automaticamente como chargeback final. Assinaturas e parcelamento inteligente não são entregues automaticamente. Em falha de convite com conta pendente existente, pode ser necessário reenviar o convite ou recuperar a conta.
9. Para desligar, configure CAKTO_LIVE_ENABLED=false e faça redeploy. Isso impede novas operações do worker, mas não apaga compras já efetivadas.

Dados necessários por oferta:
- ID do produto Cakto.
- ID da oferta Cakto e link do checkout.
- Slugs dos entregáveis.
- Moeda e piso do valor pago (em centavos).
- Duração em dias ou permanente.
- Confirmação de pagamento único.

A fila não guarda CPF, telefone, endereço, dados de pagamento, e-mail ou corpo bruto do webhook. O e-mail do comprador é usado para localizar/convidar uma conta Auth.

Referências oficiais consultadas:
https://docs.cakto.com.br/conceitos/webhooks
https://docs.cakto.com.br/api-reference/orders/retrieve
https://docs.cakto.com.br/authentication

Estado: código e migração publicados; SQL ainda não executado pelo agente, verificação parcial com mocks, não homologado em produção. Nenhuma venda ativada. Nenhuma regra comercial aprovada automaticamente.
