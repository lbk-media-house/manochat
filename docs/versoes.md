# Versões do ManoChat

Consulte [Releases](https://github.com/lbk-media-house/manochat/releases) para conferir o que mudou, quem contribuiu e quais cuidados tomar antes de atualizar. Enquanto não houver uma versão estável, trate o código da branch `main` como uma versão de desenvolvimento. Anote o commit instalado com `git rev-parse HEAD`.

## Para quem instala

Leia as notas antes de trocar de versão. Confira especialmente os requisitos de banco, a configuração de retenção e as permissões da Meta. Siga o [guia de backup, atualização e recuperação](operacao.md#backup-atualização-e-recuperação). Teste a recuperação em uma base isolada e evite que duas instalações enviem respostas pela mesma conta.

## Para quem mantém o projeto

1. Aplique a etiqueta adequada a cada pull request. O GitHub usa [as categorias do projeto](../.github/release.yml) para agrupar novidades, correções, documentação, dependências e outras mudanças.
2. Escolha um commit da `main` com `gate` aprovado. Confira instalação limpa, atualização e restauração com dados fictícios. Para mudanças na integração, verifique o comportamento com uma conta de teste autorizada antes de declarar a versão estável.
3. Confira se a versão em `package.json` corresponde à versão que será anunciada. Use o formato `vMAIOR.MENOR.CORREÇÃO` para a tag. Reserve a versão maior para quebras de compatibilidade, a menor para novos recursos compatíveis e a correção para ajustes compatíveis.
4. Em **Releases**, crie um rascunho para o commit escolhido. Use **Generate release notes** para incluir automaticamente os pull requests incorporados e seus autores. Revise o texto e acrescente as instruções de atualização e de retorno à versão anterior. Mantenha dados de instalações fora das notas.
5. Confira o commit e a tag antes de publicar. Se a versão for experimental, marque **Set as a pre-release**. Depois da publicação, verifique o código distribuído e os links das notas. Para corrigir uma versão publicada, prepare outra tag.

Publicar uma versão no GitHub não inicia uma atualização nos servidores de quem usa o ManoChat.
