# Especial de Natal — carga de conteúdo para lançamento

## Regra de publicação
Os títulos abaixo são uma proposta de organização, não uma lista de aulas já gravadas. Manter em rascunho até conferir o material da Bia. Não inventar ingredientes, gramagens, rendimento, tempo, validade, temperatura ou instruções. Receitas disponíveis no material oficial da Bia são a fonte de verdade.

| Módulo proposto | Aula/conteúdo | Material necessário |
|---|---|---|
| 01 — Comece por aqui | Boas-vindas e como usar o curso | Vídeo de apresentação |
| 02 — Panetones e chocotones | Panetone tradicional; chocotone | Aulas efetivamente gravadas, ingredientes, preparo e rendimento |
| 03 — Chocotones trufados | Recheios, montagem e finalização por sabor gravado | Aulas, receitas de cada recheio, rendimento e peso final |
| 04 — Brownietone | Massa, montagem e finalização conforme gravações | Aulas, ficha técnica e peso/rendimento |
| 05 — Bolo Nuvem | Versões efetivamente gravadas | Aulas, receita e rendimento |
| 06 — Sobremesas e presentes | Apenas receitas adicionais confirmadas | Aulas, ingredientes, modo de preparo e embalagem |
| 07 — Confeitaria PRO | Orientação de precificação e lista de compras | Demonstração real da ferramenta, se gravada |

Módulo 07 somente para quem possui confeitaria-pro. Os demais para especial-de-natal. Não publicar conteúdo prometido que ainda não esteja pronto.

## Entrada de materiais
Enviar vídeos, áudios, transcrições, fotos de caderno ou receitas já digitadas, em qualquer ordem; links YouTube após upload. A organização pode ser feita em lotes, sem exigir do operador preencher planilha ou reescrever o conteúdo.

Para cada aula, registrar: título, módulo/ordem, arquivo fonte, link YouTube (não listado), receita associada, status de revisão e publicação. 
Para cada receita/variação: nome, peso final, rendimento em unidades da receita completa, ingredientes com quantidade e unidade, embalagem por receita, etapas de preparo, temperatura/tempo/validade somente quando informados, observações e alergênicos conforme ingredientes. Manter dúvida marcada para confirmação da Bia.
Para o PRO: converter kg→g e L→ml, manter unidade quando aplicável, não converter g em ml sem densidade conhecida. Custos por embalagem e região preenchidos por cliente; não inventar preços. Não confundir quantidade usada por receita e tamanho do pacote de compra. Não copiar estoque ou custos privados para outro cliente. Fichas de referência oficiais ainda precisam de um mecanismo explícito de disponibilização/copiar para workspace; não confundir cadastro manual com catálogo global.

## Upload e cadastro
No YouTube Studio, enviar vídeos ao canal da Bia como Não listado, habilitar incorporação, revisar áudio, imagem e restrições, copiar link. Não usar Privado para o player atual. Vídeo não listado não é DRM; pessoas com link podem assistir/compartilhar. Não prometer bloqueio absoluto.
No ADMIN /admin/academy, escolher produto correto, módulo e ordem, título, descrição com ingredientes/preparo e link. Publicar apenas após assistir como aluno. O campo descrição suporta 4000 caracteres; textos mais longos precisam ser divididos ou de suporte a material complementar, não truncados.
Para carga em lote: após receber fontes, produzir registros revisados para SQL transacional ou cadastro, inicialmente publicados=false. Não substituir aulas existentes sem autorização.

## Aceite comercial único
1. Conferir /admin/vendas: três regras de acesso, produtos reais corretos, 6700/12700 centavos BRL, vitalício; oferta real confirmada e pagamento único. Confirmar credenciais e consulta API.
2. Testar convite e código real com aluno, login e recuperação. Verificar AUTH_RECOVERY_ENABLED=true.
3. Cakto webhook live separado, secret exclusivo. Manter SALES_CHECKOUT_ENABLED=false e liberar CAKTO_LIVE_ENABLED=true somente para compra controlada pelo proprietário.
4. Comprar pelos links reais com conta de teste não administrativa; verificar fila delivered, e-mail, login, produtos e vídeos/PRO. Conferir reembolso e preservação de compra/acesso independente. Repetir para ambos os planos. Não considerar evento fictício um pagamento real.
5. Corrigir falhas de rede/reentrega e estados de reembolso antes de abrir tráfego. Depois de teste, manter entrega e página públicas bloqueadas se houver pendências.
6. Conferir todas as aulas publicadas e fichas reais, VSL e termos de oferta, suporte, política de privacidade e checkout antes de habilitar SALES_CHECKOUT_ENABLED. Sem novas funcionalidades paralelas.
