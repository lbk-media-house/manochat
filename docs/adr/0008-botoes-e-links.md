# 0008. Botões e links com contagem de cliques

Decisão aceita.

Uma regra pode levar até três botões com link, no [modelo de botões da Meta](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api/button-template). O painel informa quantas pessoas clicaram.

**Cada botão de cada mensagem tem um endereço próprio.** O endereço `/r/<código>` usa um identificador aleatório (UUID v4), criado antes do envio. Ele aponta para um destino cadastrado e não aceita outro pelo endereço, o que impede o uso da instalação para redirecionar a páginas de terceiros. A rota é pública, responde sem cache e não envia a origem ao destino.

**Contar pessoas dispensa identificar o aparelho.** Como o código é da mensagem, o clique já indica o destinatário. O ManoChat guarda só a quantidade. Não guarda data, IP, navegador nem página de origem. Enquanto o evento existir, quem tem acesso ao banco consegue relacionar o clique à pessoa que recebeu a mensagem. Depois que o evento expira, a contagem continua sem nada que a ligue à pessoa. A data ficou de fora por isso: ela permitiria cruzar o clique com o registro de envios, que tem prazo próprio.

**O link enviado sobrevive à regra.** Retirar um botão, excluir a regra ou apagar eventos antigos não quebra uma mensagem que já está na caixa de entrada de alguém. Isso vale também para um envio sem confirmação da Meta, que pode ter chegado. O link só deixa de funcionar com a exclusão da conta no banco ou a mudança do domínio da instalação.

**A recusa dos botões não perde a mensagem.** A documentação da Meta descreve o modelo para conversas e não o menciona na resposta privada a comentários. Se a Meta recusar o modelo, o ManoChat envia o mesmo conteúdo em texto. Outros erros não geram segundo envio, porque a mensagem pode ter chegado. Para que os links caibam no limite de 1.000 bytes do texto simples, a mensagem com botões vai até 700 bytes.
