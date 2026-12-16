# 0003. Instalação de teste com lista de visitantes

Decisão aceita.

Uma instalação que recebe webhooks reais pode dividir a conta profissional com outras automações. A origem de uma DM é identificada pelo ID do remetente na integração. O apelido pode faltar ou mudar. O modo de teste usa uma lista de IDs como texto para preservar a precisão. Um convite aleatório de uso único permite descobrir um ID sem registrar todas as mensagens de desconhecidos. O banco armazena somente o resumo SHA-256 do código e seu vencimento. A inclusão do ID depende do administrador.

O projeto Compose, o volume e as chaves são próprios. A migração 0009 preserva a lista nula nas instalações comuns. O cadastro de teste recebe uma lista vazia e exige autorização explícita para DMs. O instalador rejeita a troca de modo sobre a mesma conta. A fila recebe apenas IDs de eventos elegíveis. O webhook serializa o consumo do convite com a edição da lista e confirma os eventos antes de enfileirar.

A migração 0010 guarda o início da autorização. Eventos da lista precisam de uma notificação assinada posterior a essa data. Na ausência dessa informação, salve novamente a lista antes de testar. Em teste, cada evento registra a revisão da lista. O worker confere a revisão, o destino e o remetente antes de processar e imediatamente antes da DM. Durante a chamada à Meta, mantém um bloqueio compartilhado da conta e bloqueios exclusivos da regra e do evento. Uma alteração pode aguardar a conclusão dessa chamada. A troca de lista encerra os pedidos pendentes e retidos, inclusive se o ID voltar à lista. Essa escolha privilegia o isolamento em um ambiente de baixo volume.

O filtro local não decide o roteamento da Meta nem o que outros apps fazem. O [procedimento de teste](../testes.md) exige conferir esses limites antes de conectar.
