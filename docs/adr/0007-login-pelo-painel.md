# 0007. Login do Instagram pelo painel

Decisão aceita. Complementa as decisões [0004](0004-login-unificado.md) e [0005](0005-varias-contas.md).

Uma instalação `live` pode incluir e reconectar contas pela autorização da Meta, nos dois tipos de login. O recurso é opcional e depende de um ID público no servidor: `META_LOGIN_CONFIG_ID` no unificado ou `INSTAGRAM_APP_ID` no direto. Sem ele, o painel continua aceitando o token colado. A demonstração e a homologação não oferecem o login.

**O pedido fica preso a quem clicou.** O estado enviado à Meta é aleatório. Uma cópia vai para um cookie cifrado com a `MASTER_KEY`, junto do e-mail da sessão e da conta de origem. Ele dura dez minutos, é enviado somente para a rota de retorno e é apagado quando a volta é aceita. A Meta aceita cada código uma vez. O servidor só consulta a Meta quando o estado, a sessão e o prazo conferem. Isso impede que um link de outra pessoa conecte uma conta indesejada ao painel.

**O token não passa pelo navegador.** O servidor troca o código, confere as contas e grava o token cifrado. Como a escolha das contas acontece na tela da Meta, o painel não pede uma segunda confirmação. Uma conta nova começa sem regras e, portanto, sem envios.

**Uma conta desconectada não volta sozinha.** A autorização da Meta pode incluir contas liberadas antes. Religar uma delas retomaria envios sem um pedido claro. Ela só volta quando o login parte da página dela. Se a conta for desconectada ou receber outro token enquanto o login está aberto, essa mudança prevalece.

**Reconectar uma conta não mexe nas independentes.** As outras só recebem o novo token se dividiam a credencial anterior com ela, como na troca manual. No login direto, uma autorização sem mensagens ou comentários é recusada e o acesso atual continua.

No login direto, o token curto é trocado por um de 60 dias, e a validade informada alimenta a renovação automática. No unificado, o token não é renovado pelo worker.
