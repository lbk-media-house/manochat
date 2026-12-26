# 0010. Busca de comentários e próxima publicação

Decisão aceita.

O worker lê os comentários das publicações com regra ativa para encontrar os que o webhook não entregou. Ele também prende uma regra à próxima publicação da conta.

**O webhook continua sendo o caminho principal.** A busca só considera comentários com mais de cinco minutos. O identificador do comentário é único por conta, então um aviso atrasado encontra o registro já feito. A regra que impede repetir a mensagem para a mesma pessoa na mesma publicação continua valendo.

**A busca não responde ao passado.** Ela cobre 24 horas e começa depois da conexão da conta. Cada regra só alcança comentários feitos depois da sua última alteração. Comentários ocultos ou já respondidos pela conta ficam de fora.

**A atualização não liga a busca.** Quem desativou os comentários no app da Meta passaria a respondê-los sem ter escolhido isso. O instalador liga a busca em instalações novas, e as existentes dependem de `MANOCHAT_RECOVER_COMMENTS=on`. O Diagnóstico mostra quando ela está desligada.

**Só entram publicações lidas da própria conta.** Um token do login unificado pode alcançar mais de uma conta. Uma regra criada pela API com o ID de uma publicação ainda não sincronizada responde pelo webhook e entra na busca após a sincronização.

**O volume tem teto.** Cada conta lê até 25 publicações por rodada, com até 500 comentários em cada uma, e registra até 50 comentários novos. Os mais antigos entram primeiro e os demais ficam para a rodada seguinte. Se a Meta recusar por limite, a leitura daquela conta termina e recomeça na próxima rodada.

**A espera ocupa o campo da publicação.** Uma regra em espera guarda `next` no lugar do ID. Nenhuma publicação tem esse ID, então a regra não responde a nada até ser presa. Ao encontrar a publicação, o worker devolve à fila os comentários das últimas 24 horas que chegaram antes. Eles guardam a data original, para que uma regra criada depois não os alcance. Se a Meta recusar a consulta, a próxima tentativa daquela conta espera dez minutos.

**O comentário em anúncio pertence à publicação impulsionada.** O webhook informa os dois identificadores. O ManoChat usa o original para escolher a regra, evitar repetição e contar resultados. A resposta pública continua no anúncio, onde a pessoa comentou.
