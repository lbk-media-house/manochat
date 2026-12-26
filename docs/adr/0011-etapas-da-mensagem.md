# 0011. Convite, pedido para seguir e segunda mensagem

Decisão aceita.

Uma regra pode enviar um convite com botão antes da mensagem, pedir que a pessoa siga a conta e mandar uma segunda mensagem depois. As três etapas começam desligadas, e uma regra sem elas responde como antes.

**O evento guarda a espera.** Depois do convite ou do pedido, o evento fica em `awaiting_tap`. O toque devolve o mesmo evento à fila, e o envio seguinte continua dele. Assim, a contagem de pedidos, a trava contra repetição e os cliques continuam ligados a um único registro.

**O botão carrega o identificador do evento.** O toque só vale se vier da pessoa que recebeu o botão, na conta que o enviou, em um aviso assinado pela Meta. Cada botão vale uma vez, e o do convite não responde ao pedido para seguir. Depois de uma falha ou de uma pausa pedida pela Meta, um novo toque tenta outra vez, porque ele prova que o botão chegou e que a pessoa ainda quer a mensagem.

**Escrever vale como tocar.** Uma mensagem que repete só o texto do botão ou só um termo da regra também libera a etapa. Isso atende quem usa um aplicativo sem botões e a conta que ainda não assinou `messaging_postbacks`. Com qualquer palavra a mais, a mensagem segue o caminho normal, com o filtro de intenção e as expressões que exigem revisão. Ela pode ser uma recusa ou uma reclamação. A resposta fica registrada como `step_answered` e não conta como outro pedido.

**Convite não é entrega.** Quem recebeu só o convite ou o pedido para seguir ainda não conta como atendido. Se comentar em outra publicação, recebe um novo convite.

**A dúvida favorece quem pediu.** A Meta só informa se alguém segue a conta depois do [consentimento](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api/user-profile), que ela define como enviar uma mensagem ou tocar em um quebra-gelo ou no menu persistente. A documentação não cita botões. Sem essa informação, a pessoa recebe o pedido uma vez, e o toque nele libera a mensagem. O pedido incentiva a seguir, mas não garante. Quem toca logo depois de seguir ganha 15 segundos antes de uma nova conferência, para o Instagram atualizar o dado.

**A segunda mensagem depende de uma conversa aberta.** Depois de uma resposta privada a comentário, a Meta só aceita outra mensagem se a pessoa interagir. Por isso ela vai apenas para quem tocou em um botão ou escreveu. A espera máxima é de 23 horas, dentro das 24 que a Meta permite. O envio é reservado antes da chamada à Meta e não é repetido.
