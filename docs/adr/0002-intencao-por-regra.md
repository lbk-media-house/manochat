# 0002. Escolha de envio por conta e por regra

Decisão aceita.

A mesma palavra pode ser um pedido ou parte de uma conversa. O tamanho do comentário e a proporção ocupada pelo termo não demonstram que a pessoa quer uma DM. Uma lista fixa de palavras comuns em um idioma também não protege contas que usam outros idiomas.

A conta define um modo de envio. Cada regra pode herdar esse modo ou substituí-lo. Uma lista opcional de expressões da conta exige revisão antes de qualquer envio automático, inclusive quando a regra autoriza qualquer ocorrência. O administrador pode liberar um evento retido. A moderação continua sendo uma operação separada.

O padrão conservador exige que o texto normalizado inteiro corresponda ao termo ou a uma variação cadastrada. A classificação de intenção por IA depende de escolha explícita. As instruções de sistema personalizadas continuam no ambiente privado do worker. A API de cadastro de palavras preserva os modos escolhidos no painel.

O worker consulta as regras ativas da conta e da publicação a cada evento. Isso substitui o cache local de um minuto, que poderia manter uma regra permissiva após uma edição no painel. O custo é uma leitura por evento elegível. Eventos que já começaram a usar uma regra podem concluir com a configuração lida.
