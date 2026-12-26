# 0013. Conversas no painel

Decisão aceita.

A tela **Conversas** lê as mensagens diretas da conta e permite responder sem sair do painel.

**Nada é gravado.** Cada visita consulta a [API de conversas da Meta](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api) e descarta o resultado. As mensagens recebidas pelos avisos da Meta continuam em **Eventos**, com os mesmos [prazos de retenção](../operacao.md#dados-e-retenção), e esta tela não acrescenta outra cópia. Em troca, a tela depende da Meta e mostra só as 20 mensagens mais recentes de cada conversa, que é o que ela detalha.

**A tela não se atualiza sozinha.** A Meta [limita a API de conversas](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview/rate-limiting) a duas chamadas por segundo por conta. Uma tela aberta em vários navegadores dividiria esse limite. O botão **Atualizar** faz uma consulta por clique.

**O destinatário e o prazo saem da Meta.** Ao enviar, o servidor lê a conversa outra vez para saber quem é a pessoa e se ela escreveu nas últimas 24 horas. O navegador informa somente a conta, a conversa e o texto. A etiqueta de atendimento humano, que estende o prazo para sete dias, fica de fora.

**Um envio sem confirmação não se repete.** Se a Meta não responder, a tela pede para conferir a conversa antes de tentar de novo.

**O login unificado precisa de confirmação.** A documentação da Meta descreve a consulta com o ID da Página do Facebook. O ManoChat usa o ID da conta do Instagram, como já faz no envio de mensagens. Confira a tela com uma conta própria antes de contar com ela nesse login.
