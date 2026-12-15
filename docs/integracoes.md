# Integrações opcionais

As duas integrações vêm desativadas. Para habilitar uma delas, edite `.env.live` em um editor privado, salve e execute `bash install.sh live`. O arquivo [de exemplo](../.env.example) lista os campos sem valores secretos.

## Cadastrar palavras por HTTP

Gere um valor aleatório independente de pelo menos 32 bytes para `MANOCHAT_API_TOKEN` e armazene-o no servidor e no cofre do cliente. Envie para `POST /api/keywords` por HTTPS com o cabeçalho `Authorization` no esquema Bearer e `Content-Type` igual a `application/json`. Use a credencial apenas em aplicações de servidor.

Exemplo de corpo que deixa a regra inativa para revisão no painel.

```json
{
  "primaryTerm": "caderno",
  "variations": ["meu caderno"],
  "dmMessage": "Aqui está o material solicitado.",
  "isActive": false,
  "fuzzyEnabled": false,
  "seExistir": "recusar"
}
```

Informe `primaryTerm` e `dmMessage`. Sem `postUrl` ou `mediaId`, o termo é global. Para uma publicação conhecida, escolha só um desses dois campos. `replyText` define o comentário público. Os padrões de `isActive` e `fuzzyEnabled` são verdadeiros.

A chave de uma regra combina conta, termo e publicação. Por padrão a mesma chave atualiza a regra inteira. Com `seExistir` igual a `recusar`, uma repetição idêntica retorna 200 e uma alteração conflitante retorna 409. A criação retorna 201. A resposta de sucesso inclui `id`, `primaryTerm` e `created`.

O limite é 8 KiB e 30 chamadas por minuto por IP e processo. Retornos possíveis incluem 400 para conteúdo inválido, 401 para credencial incorreta, 413 para corpo grande, 429 por excesso de chamadas e 503 quando a API está desativada. Para desativar, remova a variável e execute o instalador novamente.

## Classificar intenção e moderar comentários

Um provedor compatível com Chat Completions pode classificar pedidos ambíguos e moderar comentários nas publicações selecionadas. Defina as três variáveis juntas.

| Campo | Conteúdo |
| --- | --- |
| `LLM_BASE_URL` | Origem HTTPS confiável, sem barra final. O worker acrescenta `/v1/chat/completions`. |
| `LLM_MODEL` | Nome do modelo aceito pelo provedor |
| `LLM_API_KEY` | Credencial de acesso ao provedor |

Antes de ativar, confira custos, privacidade e retenção do provedor. O texto recebido pode sair do seu servidor, junto com a palavra e o canal ou parte da legenda e o contexto do comentário. Se o serviço faltar, falhar ou devolver resposta inconclusiva, um pedido ambíguo fica retido e um comentário é mantido. O modo demo não consulta o provedor.
