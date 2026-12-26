# 0014. Equipe e papéis

Decisão aceita.

Mais de uma pessoa pode usar o painel, cada uma com o próprio e-mail, senha e segundo fator.

**Dois papéis bastam.** A colaboração cuida de regras, eventos, conversas e moderação e vê as métricas. A administração faz tudo isso e também cuida das contas, dos ajustes de envio, das chaves de leitura e da equipe. Os dois papéis alcançam todas as contas da instalação. Separar pessoas por conta fica de fora até alguém precisar.

**O convite é um link.** O ManoChat não envia e-mail, então quem administra copia o link e manda pelo canal que preferir. Ele vale por sete dias, serve uma vez e carrega o e-mail e o papel. O banco guarda só o resumo SHA-256. Quem abrir o link primeiro cria a senha, por isso ele deve ir direto para a pessoa.

**O papel é lido no banco a cada pedido.** O cookie de acesso dura 30 dias e guarda apenas quem é a pessoa. Remover alguém ou mudar o papel vale no pedido seguinte, sem esperar o cookie vencer.

**O que a pessoa criou sai com ela.** Um convite ou uma chave de leitura guardados devolveriam o acesso retirado. Por isso, os dois deixam de valer quando quem os criou sai da equipe ou da administração. Uma integração que use essa chave precisa de outra, criada por quem ficou. A tela de chaves mostra quem criou cada uma.

**Ninguém altera o próprio acesso.** Assim sempre sobra uma pessoa administrando, mesmo que duas se removam ao mesmo tempo.

**Senha esquecida se resolve com outro convite.** Remova o acesso da pessoa e convide de novo. Isso também cobre quem perdeu o segundo fator. O histórico não muda, porque as regras e os envios não pertencem a uma pessoa.
