# Usar o painel

## Teste uma regra

1. Na demonstração, abra **Palavras-chave** e crie uma regra com o termo `caderno` e a mensagem `Aqui está seu caderno de exemplo.`.
2. Selecione **Todos os posts**, deixe o comentário público vazio e desative a correspondência aproximada para começar. Salve a regra ativa.
3. Em **Visão geral**, simule um comentário com `caderno`. Atualize **Eventos**. O envio é simulado. Cada simulação representa um visitante diferente.
4. Repita com uma frase sem a palavra. Compare os resultados e filtre pelo termo na página de eventos.

## Com uma conta conectada

Uma regra geral pode alcançar comentários em várias publicações e mensagens diretas. Para uma campanha específica, selecione **Uma publicação**, cole o endereço da publicação ou do reel, clique em **Conferir** e revise a legenda. O worker atualiza a lista na inicialização e a cada seis horas. Para antecipar, use `bash manage.sh media` no servidor.

Comece com um termo exclusivo, uma conta de teste autorizada e uma mensagem privada curta. Uma resposta pública configurada é um comentário visível na publicação após o envio privado. Confira também o padrão em **Configurações**. Deixe os dois campos vazios se quiser só a mensagem privada.

O filtro de intenção usa o texto, o histórico recente e o canal. Uma conversa humana ou um pedido repetido pode ficar retido. Em **Eventos**, revise o motivo antes de liberar. A liberação manual pode enviar outra mensagem real. Respeite os limites da Meta. Um envio marcado como concluído indica a resposta da API ou do simulador, sem confirmação de leitura.

Em **Configurações**, ajuste o intervalo por usuário, a janela de conversa e o segundo fator. Guarde os códigos de recuperação em local protegido. A interface exibe horários de São Paulo.

Em **Moderação**, selecione as publicações que deseja acompanhar. A classificação automática requer [IA opcional](integracoes.md). A ocultação modifica a publicação real. Revise o histórico para desfazer uma ação quando necessário.

## Conferir uma instalação restaurada

Antes de permitir envios, confira as regras e o comentário padrão em **Configurações**. Um padrão salvo em uma instalação antiga pode passar a ser publicado em cada comentário elegível sem resposta própria. A resposta da palavra-chave tem prioridade. Para preservar o envio apenas por mensagem privada, limpe o padrão e as respostas públicas das regras correspondentes. Revise também as [instruções de intenção e moderação](integracoes.md#personalizar-as-instruções-da-ia) antes de reconectar a conta.
