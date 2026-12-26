# Usar o painel

## Teste uma regra

1. Na demonstração, abra **Palavras-chave** e crie uma regra com o termo `caderno` e a mensagem `Aqui está seu caderno de exemplo.`.
2. Selecione **Todos os posts**, deixe o comentário público vazio e desative a correspondência aproximada para começar. Salve a regra ativa.
3. Em **Visão geral**, simule um comentário com `caderno`. Atualize **Eventos**. O envio é simulado. Cada simulação representa um visitante diferente.
4. Com a configuração inicial, simule `já recebi o caderno`. A mensagem fica para revisão. Repita com uma frase sem a palavra. O resultado deve ser `no_match`.

## Quando enviar a DM

Em **Configurações**, escolha **Quando enviar a DM** e salve. Cada palavra-chave começa em **Padrão da conta**. Ao criar ou editar uma regra, você pode fazer uma escolha diferente só para ela. Volte a **Padrão da conta** para acompanhar mudanças futuras. A nova escolha vale a partir da próxima leitura da regra pelo worker.

| Escolha | Comportamento |
| --- | --- |
| **Somente o termo** | Padrão inicial. Envia quando o texto inteiro corresponde ao termo ou a uma variação cadastrada. Outras correspondências aguardam revisão. |
| **Termo e pedidos por IA** | Envia o termo isolado. Para uma mensagem com mais contexto, consulta o classificador da instalação. Só envia com confirmação de pedido. Sem provedor, na demonstração ou em caso de falha, esses casos aguardam revisão. |
| **Revisão manual** | Toda correspondência aguarda liberação em **Eventos**, inclusive o termo isolado. |
| **Qualquer ocorrência** | Envia quando há correspondência, inclusive em críticas, recusas ou erros de digitação aceitos pela regra. Use com cuidado. Dispensa o filtro de conversa e a consulta de intenção. |

Nos comentários, as regras da publicação têm prioridade sobre as gerais. Dentro de cada grupo, o texto inteiro tem preferência. Depois vêm as palavras ou frases completas, a junção das palavras, o plural e a aproximação por distância de edição. Entre duas correspondências literais parciais, vence a mais longa. Em caso de empate, vale a regra mais antiga. Evite repetir variações em regras diferentes.

A comparação ignora caixa, acentos latinos e pontuação. Se a única diferença for um símbolo, como em `agenda 👎` para o termo `agenda`, os dois primeiros modos aguardam revisão sem consultar a IA. Você pode cadastrar uma variação que inclua o símbolo desejado. Uma variação pode ser uma frase. Se o termo for `agenda`, cadastre `quero a agenda` como variação para aceitar esse pedido sem IA. Evite cadastrar expressões de recusa como variações. Os modos **Somente o termo** e **Termo e pedidos por IA** retêm aproximações por distância de edição e pedidos já atendidos pela mesma regra. Em conversas humanas recentes, uma mensagem privada com contexto também fica para revisão.

**Expressões para revisão** vale para todas as regras da conta. Cadastre até 50 expressões, uma por linha, com no máximo 120 caracteres cada. Use expressões do seu público, como `não quero` ou `already received`. O sistema compara sequências contíguas de palavras inteiras, sem usar expressões regulares. Uma correspondência impede a DM automática mesmo em **Qualquer ocorrência**. A análise de intenção é dispensada. Essas expressões não alteram a moderação de comentários, que é independente.

Em **Eventos**, confira o motivo antes de usar **Enviar mesmo assim**. A liberação manual autoriza o envio mesmo quando uma expressão reteve a mensagem. A autorização vale só para a regra original. Se ela tiver sido excluída, desativada ou deixar de corresponder, o evento termina em `no_match`. Verifique o texto atual da DM e o comentário público configurado. O intervalo entre envios continua valendo.

## Botões e links

Uma regra pode ter até três botões abaixo da mensagem, cada um com um texto de até 20 caracteres e um link `http` ou `https`. A Meta aceita 640 caracteres na mensagem com botões. O ManoChat também limita esse texto a 700 bytes, para que os links caibam se a Meta recusar os botões. Sem botões, o limite é de 1.000 bytes, cerca de 1.000 caracteres. Em bytes, cada letra acentuada conta como dois e um emoji como quatro ou mais. Uma regra antiga acima do limite precisa ser encurtada na próxima edição.

Cada botão enviado recebe um endereço próprio na sua instalação, que registra o clique e abre o destino. Em **Palavras-chave**, a coluna **Cliques** mostra quantas mensagens com botões tiveram ao menos um clique e a proporção sobre as enviadas. Ao editar a regra, você vê o número de cada botão. Vários cliques na mesma mensagem contam uma pessoa. Se ela encaminhar o link, os cliques de quem recebeu entram na mesma conta. Robôs de prévia conhecidos ficam de fora.

Ao mudar o destino de um botão no painel, quem já recebeu a mensagem também passa a abrir o novo endereço. Retirar o botão ou excluir a regra não quebra os links enviados. Links escritos no texto da mensagem funcionam normalmente, sem contagem.

Se a Meta recusar os botões em um envio, o ManoChat manda a mesma mensagem em texto, com os links no final.

Escreva `{username}` na mensagem ou no comentário público para incluir o nome de usuário de quem vai receber. Se a Meta não informar o nome, o ManoChat retira o marcador e a pontuação que o acompanha.

## Importar regras de uma planilha

Em **Palavras-chave > Importar planilha**, envie um arquivo CSV ou cole as células, com os títulos das colunas na primeira linha. A tela oferece um modelo para baixar.

| Coluna | Conteúdo |
| --- | --- |
| `palavra` | Obrigatória. Palavra principal da regra |
| `mensagem` | Obrigatória. Texto da DM, que aceita `{username}` |
| `variações` | Outras formas do pedido, separadas por vírgula |
| `resposta` | Comentário público |
| `publicação` | Link de um post da conta. Vazio, a regra vale em todos |
| `botão 1` e `link 1` | Texto e endereço de cada botão, até o `3` |

O arquivo pode usar ponto e vírgula, vírgula ou tabulação. A importação cria até 200 regras de uma vez, todas pausadas e com a escolha **Padrão da conta**. Se uma linha tiver problema ou repetir uma regra que já existe, nenhuma é criada, e a tela mostra o que corrigir em cada linha. O convite, o pedido para seguir e a segunda mensagem se configuram depois, em cada regra.

## Visão geral e diagnóstico

A **Visão geral** acompanha o caminho das mensagens nas últimas 24 horas ou em 7, 30 e 90 dias: quantas chegaram, quantas tinham uma palavra sua, quantas receberam resposta e quantas tiveram clique. O clique considera só as respostas com botões. Quem recebeu um convite entra em respostas depois do toque. **Retidos** mostra o que ainda aguarda revisão e quantos pedidos você liberou.

Ao lado do título, um aviso informa se está **Tudo funcionando** ou se algo **Precisa de atenção**. Ele abre o **Diagnóstico**, que confere o processamento, a fila, os envios e o acesso de cada conta, com a causa e a data. A mesma página lista as falhas de envio dos últimos 7 dias.

## Resultados de uma regra

Em **Palavras-chave**, abra a palavra para ver os resultados dos últimos 7, 30 ou 90 dias.

* **Pedidos** são as mensagens em que a regra foi reconhecida. **Respostas enviadas** e **Com clique** mostram quantas avançaram. O clique conta no dia em que o pedido chegou e a proporção considera só as mensagens com botões.
* **Botões** compara os links da regra. Um botão retirado continua na lista enquanto houver envios dele no período.
* **Origem dos pedidos** mostra as publicações, as mensagens diretas e as respostas a stories.
* **Baixar CSV** exporta uma linha por dia, em colunas que o Excel em português abre direto.

Os números vêm dos eventos guardados. Se a instalação [apaga eventos antigos](operacao.md#escolha-o-que-expira), um período maior que esse prazo aparece incompleto.

### Link público

**Criar link público** gera um endereço para mostrar os resultados a quem não entra no painel, como um cliente. A página traz a palavra da regra, o nome da conta, os números, as publicações e os botões com o domínio de destino, inclusive os já retirados. A legenda de uma publicação apagada no Instagram pode continuar visível. Mensagens recebidas, nomes de quem escreveu e o texto da resposta ficam de fora. Os números podem levar um minuto para atualizar.

Qualquer pessoa com o endereço consegue abrir. **Desativar link** fecha a página na hora, e um novo link recebe outro endereço.

## Antes e depois da mensagem

Cada regra aceita três etapas opcionais. Todas começam desligadas.

* **Pedir um toque antes de enviar.** Quem comenta recebe um convite com botão, e a mensagem chega depois do toque. Vale para comentários.
* **Pedir para seguir a conta.** Quem ainda não segue recebe o pedido com um botão. Quem já segue recebe a mensagem direto. Quando o Instagram não informa se a pessoa segue, o que é comum antes da primeira conversa, ela recebe o pedido e o toque libera a mensagem. O pedido incentiva, mas não garante que a pessoa siga.
* **Enviar uma segunda mensagem.** Vai uma única vez, depois da espera escolhida, de até 1.380 minutos (23 horas). Só alcança quem tocou em um botão ou escreveu para a conta, porque a Meta recusa uma segunda mensagem a quem apenas comentou. Se a regra for desativada durante a espera, nada é enviado.

Responder só com o texto do botão ou só com um termo da regra vale como toque. Com algo a mais na mensagem, ela passa pelo filtro de intenção e pelas expressões que exigem revisão. Em **Eventos**, quem recebeu o botão aparece como **Aguardando toque**. Na demonstração, use **Simular toque** para continuar. Na homologação, as etapas ficam de fora e só a mensagem principal é enviada.

Contas conectadas antes destas etapas precisam [assinar os toques](operacao.md#atualizar-para-as-etapas-da-mensagem). Até lá, só quem escreve consegue continuar.

As [políticas da Meta](https://developers.facebook.com/devpolicy/) proíbem programas de compra, venda ou troca de seguidores. Avalie a sua campanha antes de condicionar uma entrega a seguir a conta.

## Com uma conta conectada

Uma regra geral pode alcançar comentários em várias publicações e mensagens diretas. Para uma campanha específica, selecione **Uma publicação**, cole o endereço da publicação ou do reel, clique em **Conferir** e revise a legenda. O worker atualiza a lista na inicialização e a cada seis horas. Para antecipar, use `bash manage.sh media` no servidor.

Se a publicação ainda não saiu, escolha **Próxima publicação** e salve. A regra fica presa ao primeiro post ou reel publicado depois disso. O ManoChat confere a cada minuto e responde também a quem comentou nesse intervalo. Se a regra for alterada durante a espera, só valem as publicações feitas depois da alteração.

Uma regra de publicação também responde aos comentários feitos no anúncio criado a partir dela. A resposta pública fica no anúncio em que a pessoa comentou.

## Conversas

**Conversas** mostra as mensagens diretas da conta escolhida no topo, das mais recentes às mais antigas. Abra uma delas para ler as últimas 20 mensagens e responder. A Meta aceita a resposta por aqui até 24 horas depois da última mensagem da pessoa. Passado esse prazo, continue pelo Instagram. Uma resposta sua conta como conversa humana para o [filtro de intenção](#quando-enviar-a-dm).

Fotos, áudios e outros conteúdos sem texto aparecem indicados e precisam ser abertos no Instagram. A tela não se atualiza sozinha e não guarda as mensagens. Para funcionar, a conta precisa da permissão de mensagens descrita no [guia da Meta](meta.md). Se outro aplicativo controla as conversas da conta, a Meta pode recusar a resposta. Veja a [decisão sobre as conversas](adr/0013-conversas-no-painel.md).

## Comentários que a Meta não avisou

A Meta envia um aviso a cada comentário, mas alguns não chegam. Com a busca ligada, a cada dez minutos o ManoChat lê os comentários das publicações com regra ativa e registra os que faltaram. Uma regra para todos os posts cobre as dez publicações mais recentes, e cada conta lê até 25 publicações por rodada. Os comentários encontrados passam pelas mesmas regras, revisão e limites dos demais.

A busca considera as últimas 24 horas e deixa de fora comentários ocultos, os que sua conta já respondeu no Instagram e os anteriores à regra ou à conexão da conta. O **Diagnóstico** mostra quantos foram encontrados.

A busca vem ligada em instalações novas. Em uma instalação existente, ela começa desligada e o **Diagnóstico** avisa. Para ligar, defina `MANOCHAT_RECOVER_COMMENTS=on` no arquivo do ambiente e execute o instalador novamente. Mantenha `off` se você desativou os comentários na Meta.

Comece com um termo exclusivo, uma conta de teste autorizada e uma mensagem privada curta. Uma resposta pública configurada é um comentário visível na publicação após o envio privado. Confira também o padrão em **Configurações**. Deixe os dois campos vazios se quiser só a mensagem privada.

Respeite os limites da Meta. Um envio marcado como concluído indica a resposta da API ou do simulador, sem confirmação de leitura.

Em **Configurações**, ajuste o intervalo por usuário, a janela de conversa e o segundo fator. Guarde os códigos de recuperação em local protegido. A interface exibe horários de São Paulo.

Em **Moderação**, selecione as publicações que deseja acompanhar. A classificação automática requer [IA opcional](integracoes.md). A ocultação modifica a publicação real. Revise o histórico para desfazer uma ação quando necessário.

## Acompanhar as métricas

**Métricas** reúne os números do Instagram e as DMs enviadas nos últimos 7, 30 ou 90 dias. Clique no título de uma coluna para ordenar as publicações por aquele número. Na demonstração, os dados são fictícios. Na [homologação](testes.md), a tela fica desativada.

| Número | O que significa |
| --- | --- |
| **Seguidores** | Total lido pelo ManoChat a cada dia. A variação compara o primeiro e o último dia registrados no período. |
| **Novos** | Pessoas que começaram a seguir em cada dia, segundo a Meta. Não desconta quem deixou de seguir, por isso difere da variação. A Meta não informa esse número para contas com menos de 100 seguidores. |
| **Visualizações, alcance, curtidas, comentários, salvos e compartilhamentos** | Acumulado de cada publicação desde a postagem. O período escolhe quais publicações entram na lista. |
| **Interações** | Soma de curtidas, comentários, salvos e compartilhamentos. |
| **DMs** | Envios concluídos a partir de comentários daquela publicação. Se a instalação [apaga eventos antigos](operacao.md#escolha-o-que-expira), os envios apagados saem da contagem. |

Um traço indica que a Meta não informou o número. Isso acontece com curtidas ocultas, publicações anteriores à conta profissional e tokens sem a [permissão de métricas](meta.md#2-crie-o-app). O painel não soma o alcance das publicações, porque a mesma pessoa pode ter visto várias.

O worker lê os números na inicialização e a cada seis horas. Publicações dos últimos 30 dias são relidas em cada ciclo. As mais antigas, uma vez por semana. Cada ciclo lê até 200 publicações por conta: as 150 mais recentes e 50 entre as que esperam há mais tempo. Se a Meta falhar várias vezes seguidas, a leitura para e continua no próximo ciclo. Para antecipar, use `bash manage.sh media` no servidor. A Meta pode levar até 48 horas para atualizar.

O histórico de seguidores começa quando o ManoChat passa a ler a conta. No login unificado, a Meta também informa o total dos dias recentes.

## Com várias contas

Com mais de uma conta conectada, a **Visão geral**, as **Métricas**, as **Palavras-chave**, os **Eventos** e a **Moderação** mostram um seletor abaixo do menu. **Todas as contas** reúne os números e acrescenta uma coluna com o nome de cada uma. Ao escolher uma conta, essas telas mostram apenas os dados dela.

Cada palavra-chave pertence a uma conta e não muda de dono depois de salva. Para usar a mesma palavra em duas contas, crie uma regra em cada. Em **Configurações**, clique no nome da conta na lista para ver o acesso e ajustar o comportamento dela. O segundo fator protege o acesso ao painel inteiro.

Comentários e mensagens de uma conta conectada não acionam as regras das outras. Isso evita que duas contas respondam uma à outra em uma publicação em colaboração. Esses eventos aparecem como `self_ignored`. Para testar uma regra, use uma conta que não esteja conectada.

**Desconectar localmente** interrompe os envios da conta escolhida e preserva o histórico e as regras. As outras continuam funcionando. Para conectar uma nova, siga o [guia da Meta](meta.md#8-inclua-outras-contas).

## Trabalhar em equipe

Em **Configurações > Equipe**, informe o e-mail da pessoa, escolha o acesso e copie o link do convite. O ManoChat não envia e-mail. Mande o link só para essa pessoa, porque quem abrir primeiro cria a senha. Ele vale por sete dias e serve uma vez.

| Acesso | O que alcança |
| --- | --- |
| Colaboração | Regras, eventos, conversas, moderação e métricas de todas as contas |
| Administração | Tudo isso, mais as contas conectadas, os ajustes de envio, as chaves de leitura e a equipe |

Remover alguém encerra o acesso no pedido seguinte. Os convites abertos e as chaves de leitura que essa pessoa criou também deixam de valer, e o mesmo acontece com quem passa da administração para a colaboração. Antes, troque as chaves que alguma integração ainda usa. Os [links públicos](#link-público) de resultados continuam abertos até você encerrar cada um. Quem esqueceu a senha ou perdeu o segundo fator precisa de um novo convite. Remova o acesso e convide outra vez. Ninguém altera o próprio acesso, então mantenha duas pessoas na administração quando puder. Veja a [decisão sobre a equipe](adr/0014-equipe-e-papeis.md).

## Conferir uma instalação restaurada

Antes de permitir envios, confira as regras e o comentário padrão em **Configurações**. Um padrão salvo em uma instalação antiga pode passar a ser publicado em cada comentário elegível sem resposta própria. A resposta da palavra-chave tem prioridade. Para preservar o envio apenas por mensagem privada, limpe o padrão e as respostas públicas das regras correspondentes. Revise também as [instruções de intenção e moderação](integracoes.md#personalizar-as-instruções-da-ia) antes de reconectar a conta.
