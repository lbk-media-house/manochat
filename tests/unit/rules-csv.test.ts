import { expect, it } from 'vitest';
import { example, MAX_RULES, readRules } from '@/lib/rules-csv';

const read = (text: string) => { const { rules, problems } = readRules(text); return { rules: rules.map(item => item.rule), problems }; };

it('o modelo oferecido na tela é uma planilha válida', () => {
  const { rules, problems } = read('\uFEFF' + example);
  expect(problems).toEqual([]);
  expect(rules).toMatchObject([
    { primaryTerm: 'guia', variations: ['quero o guia', 'manda o guia'], dmMessage: 'Oi, {username}! Aqui está o guia.', replyText: 'Enviei por mensagem!', postUrl: null, isActive: false, buttons: [{ title: 'Abrir o guia', url: 'https://example.org/guia' }] },
    { primaryTerm: 'agenda', variations: [], replyText: null, isActive: false, buttons: [] }
  ]);
});

it.each([
  ['vírgula', 'palavra,mensagem\nguia,"Um, dois; e ""três"""'],
  ['células coladas', 'Palavra\tMensagem\nguia\tUm, dois; e "três"'],
  ['fim de linha do Windows', 'PALAVRA;mensagem;;\r\nguia;"Um, dois; e ""três""";;\r\n;;;\r\n']
])('lê planilha com %s', (_, text) => {
  expect(read(text)).toMatchObject({ problems: [], rules: [{ primaryTerm: 'guia', dmMessage: 'Um, dois; e "três"' }] });
});

it('mantém as quebras de linha dentro das aspas e conta as linhas como a planilha', () => {
  const { rules, problems } = read('palavra;mensagem\nguia;"Primeira\nSegunda"\n\n;Sem palavra');
  expect(rules[0].dmMessage).toBe('Primeira\nSegunda');
  expect(problems).toEqual([{ row: 4, text: expect.stringContaining('palavra') }]);
});

it.each([
  ['', /colunas palavra e mensagem/],
  ['palavra;texto\nguia;Oi', /colunas palavra e mensagem/],
  ['palavra;mensagem;senha\nguia;Oi;x', /não conheço a coluna "senha"/],
  ['palavra;mensagem;Mensagem\nguia;Oi;x', /repetida/],
  ['palavra;mensagem\nguia;"Oi', /aspas/],
  ['palavra;mensagem\n;\n', /não há regras/],
  ['palavra;mensagem\n' + 'guia;Oi\n'.repeat(MAX_RULES + 1), /até 200 regras/],
  ['palavra;mensagem\nguia;Oi;sobra', /mais células/],
  ['palavra;mensagem\nguia;' + 'a'.repeat(1001), /limite da Meta/],
  ['palavra;mensagem;botao_1;link_1\nguia;Oi;Abrir;', /botão/],
  ['palavra;mensagem;botão 1;link 1\nguia;Oi;Abrir;javascript:alert(1)', /botão/],
  ['palavra;mensagem;publicação\nguia;Oi;meu post', /link completo/]
])('recusa %j', (text, reason) => {
  const { rules, problems } = readRules(text);
  expect(rules).toEqual([]);
  expect(problems).toHaveLength(1);
  expect(problems[0].text).toMatch(reason);
});
