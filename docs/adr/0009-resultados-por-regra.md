# 0009. Resultados por regra e relatório público

Decisão aceita.

Cada regra tem uma página de resultados e um relatório opcional que abre sem login.

**Os eventos são a única fonte.** Pedidos, envios e cliques saem dos mesmos eventos, no mesmo recorte. Assim, um clique nunca aparece em um período sem o envio correspondente. O custo é que a limpeza de eventos antigos também encurta o histórico desta página. O total de envios da regra, em **Palavras-chave**, não depende dela.

**O relatório começa fechado.** O endereço `/reports/<código>` usa um identificador aleatório, separado do identificador da regra. Desativar apaga o código, e reativar cria outro. A página pede para não ser indexada e não informa o endereço aos sites que ela aponta.

**O relatório usa o mesmo componente do painel.** Esse componente recebe somente contagens, publicações e botões. Mensagens, pessoas e o texto da resposta não chegam a ele.

**Visitas ao relatório reaproveitam a leitura por um minuto.** Quem tem o endereço não consegue repetir as consultas ao banco a cada visita. A checagem do código não passa por essa memória, então a desativação vale na hora.
