# Bia Sabino — e-mails transacionais / preparação de primeiro acesso

Projeto exclusivo: gntgpottpdtyrrytpaon. Domínio: https://biasabino.mvbglobal.site.

## Configuração
1. No Resend, utilize um domínio previamente verificado que pertença à operação. O subdomínio biasabino.mvbglobal.site está verificado; use academy@biasabino.mvbglobal.site.
2. Crie uma chave exclusiva com permissão de envio para o domínio (quando disponível). Não copie credenciais para GitHub, chat, SQL ou HTML.
3. No Supabase, Authentication > SMTP Settings: habilite SMTP personalizado, defina remetente Bia Sabino Academy, endereço autorizado, smtp.resend.com, porta 465 (TLS), usuário resend e a chave exclusiva como senha. Consulte as configurações exibidas no Resend antes de salvar.
4. Authentication > URL Configuration: Site URL https://biasabino.mvbglobal.site. Não autorize curingas ou domínios desconhecidos. Ative AUTH_RECOVERY_ENABLED=true apenas para homologar os novos modelos, com tráfego e vendas desligados.
5. Mantenha confirmação de e-mail ativa. Não desative MFA administrativo. Não habilite cadastro público como solução para onboarding de compras.

## Identidade dos e-mails
Remetente: Bia Sabino Academy
Assunto de boas-vindas: Seu acesso à Bia Sabino Academy
Texto de boas-vindas (para o fluxo de convite a ser implementado):
Olá! Seja bem-vinda à Bia Sabino Academy. Sua conta foi preparada para que você possa acessar os produtos liberados para você. Siga as instruções de primeiro acesso enviadas pelo nosso sistema. Caso não reconheça este cadastro, ignore a mensagem.

Assunto de recuperação: Solicitação de recuperação de acesso | Bia Sabino Academy
Texto introdutório:
Recebemos uma solicitação de recuperação de acesso à Bia Sabino Academy. Utilize apenas as instruções oficiais enviadas pelo nosso sistema. Se você não solicitou a recuperação, ignore esta mensagem. Nunca compartilhe sua senha ou seus códigos de segurança.

Os textos acima são propostas de identidade, não templates de autenticação completos. Não substitua os modelos funcionais do Supabase até a rota de primeiro acesso e recuperação estar pronta. A documentação oficial descreve as variáveis de template suportadas: https://supabase.com/docs/guides/auth/auth-email-templates.

## Critérios de aceite
- Enviar e receber uma mensagem real em uma conta de aluno que não pertence à equipe do Supabase.
- Confirmar domínio e remetente corretos; sem senhas temporárias compartilhadas.
- Validar expiração, uso único, reenvio, proteção contra enumeração, login normal e MFA.
- Confirmar que compra teste não cria conta, não envia mensagem e não libera produto.
- Não abrir checkout enquanto compra real, entrega, revogação e recuperação não forem homologadas.

Referências:
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/auth/auth-email-templates
- https://resend.com/docs/send-with-smtp

Estado: configuração manual e modelos textuais preparados; nenhum SMTP configurado por este agente, nenhum e-mail enviado e nenhuma recuperação ativada.

## V1.7B — instalação dos modelos de convite e recuperação
No Supabase > Authentication > Email Templates, selecione Invite user e copie o HTML completo de docs/email-templates/invite.html. Assunto: Bem-vinda à Bia Sabino Academy — crie sua senha.
Selecione Reset password e copie o HTML completo de docs/email-templates/recovery.html. Assunto: Recupere seu acesso à Bia Sabino Academy.
Preserve {{ .Token }} e {{ .SiteURL }}. Desabilite rastreamento de cliques nos e-mails de autenticação. Na Hostinger, configure AUTH_RECOVERY_ENABLED=true e redeploy main. Teste /primeiro-acesso e /recuperar com conta de aluno. Convites antigos não contêm código; envie novo convite a uma conta de teste ainda não cadastrada ou teste recuperação de conta existente. A rota não registra sessão automaticamente nem altera a recuperação administrativa. O prazo e número de dígitos do OTP devem corresponder à configuração Auth (seis dígitos). A limitação local de tentativas é por instância e complementa, mas não substitui, limites do Supabase. Nenhuma compra é processada automaticamente.
