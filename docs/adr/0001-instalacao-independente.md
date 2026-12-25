# 0001. Uma conta por instalação

Decisão aceita. O limite de uma conta foi substituído pela decisão [0005](0005-varias-contas.md).

O painel Next.js, o worker em Node.js e o PostgreSQL são executados com Docker Compose. O banco também guarda a fila pg-boss. Um serviço de preparação aplica as migrações e confere a identidade antes da inicialização. O painel registra a entrada e o worker interpreta a regra, verifica duplicidade e tenta o envio.

O ambiente de demonstração tem base própria, desliga o webhook e simula os envios. O ambiente conectado exige credenciais do operador. Para outra conta, use uma instalação independente. O acesso à IA é opcional. A interface usa o estilo Base Nova do shadcn/ui, Geist local, raio de 0,25 rem e uma paleta mantida no CSS do projeto.

Cada administrador responde pela hospedagem, pelos dados, pela autorização na Meta, pelas atualizações e pelas cópias de segurança. A primeira versão usa um único worker e uma única instância web. A limitação de chamadas em memória e o processamento concorrente precisam de revisão antes de multiplicar instâncias.
