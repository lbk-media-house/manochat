import { keywordInput } from '@/lib/api/keyword-input';
import { MAX_BUTTONS } from '@/lib/dm-text';

export const MAX_RULES = 200;
export const MAX_FILE = 300_000;
const numbers = Array.from({ length: MAX_BUTTONS }, (_, i) => i + 1);
const columns = ['palavra', 'variacoes', 'mensagem', 'resposta', 'publicacao', ...numbers.flatMap(n => [`botao ${n}`, `link ${n}`])];

export const example = `palavra;variações;mensagem;resposta;publicação;botão 1;link 1
guia;quero o guia, manda o guia;"Oi, {username}! Aqui está o guia.";Enviei por mensagem!;;Abrir o guia;https://example.org/guia
agenda;;A agenda abre na segunda-feira.;;;;
`;

export type Problem = { row: number; text: string };
const problems: Record<string, string> = {
  primaryTerm: 'preencha a palavra com até 200 caracteres',
  variations: 'use até 50 variações, com até 200 caracteres cada',
  dmMessage: 'a mensagem está vazia ou passa do limite da Meta',
  buttons: 'cada botão precisa de um texto de até 20 caracteres e de um link http ou https',
  replyText: 'a resposta pública passa de 2.000 caracteres',
  postUrl: 'use o link completo da publicação'
};

/** Aceita ponto e vírgula, vírgula ou a tabulação de células coladas de uma planilha. */
function cells(source: string) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const header = text.split('\n', 1)[0];
  const separator = [';', '\t', ','].reduce((best, char) => header.split(char).length > header.split(best).length ? char : best);
  const rows = [['']];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const row = rows[rows.length - 1];
    if (quoted && char === '"' && text[i + 1] === '"') { row[row.length - 1] += '"'; i++; }
    else if (char === '"' && (quoted || !row[row.length - 1])) quoted = !quoted;
    else if (quoted) row[row.length - 1] += char;
    else if (char === separator) row.push('');
    else if (char === '\n') rows.push(['']);
    else row[row.length - 1] += char;
  }
  return { rows, open: quoted };
}

const plain = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s_]+/g, ' ').trim();

/** Lê a planilha inteira e aponta os problemas pelo número da linha nela. */
export function readRules(source: string) {
  const { rows: [first, ...rest], open } = cells(source);
  const fail = (text: string, row = 1) => ({ rules: [], problems: [{ row, text }] });
  if (source.includes('\0')) return fail('o arquivo tem caracteres que não são texto. Salve como CSV UTF-8');
  const header = first.map(plain);
  while (header.length && !header.at(-1)) header.pop();
  const unknown = header.findIndex(name => !columns.includes(name));
  if (!header.includes('palavra') || !header.includes('mensagem')) return fail('a primeira linha precisa ter as colunas palavra e mensagem');
  if (unknown >= 0) return fail(`não conheço a coluna "${first[unknown].trim().slice(0, 40)}"`);
  if (new Set(header).size < header.length) return fail('há uma coluna repetida');
  if (open) return fail('há um texto com aspas abertas que não fecham', rest.length + 1);
  const filled = rest.map((row, i) => ({ row: i + 2, values: row.map(cell => cell.trim()) })).filter(({ values }) => values.some(Boolean));
  if (!filled.length) return fail('não há regras depois da primeira linha');
  if (filled.length > MAX_RULES) return fail(`importe até ${MAX_RULES} regras por vez`);

  const rules: { row: number; rule: ReturnType<typeof keywordInput.parse> }[] = [];
  const found: Problem[] = [];
  for (const { row, values } of filled) {
    if (values.slice(header.length).some(Boolean)) { found.push({ row, text: 'há mais células do que colunas. Um texto com o separador precisa de aspas' }); continue; }
    const cell = (name: string) => values[header.indexOf(name)] || null;
    const parsed = keywordInput.safeParse({
      primaryTerm: cell('palavra') ?? '',
      variations: (cell('variacoes') ?? '').split(/[,;|\n]/),
      dmMessage: cell('mensagem') ?? '',
      replyText: cell('resposta'),
      postUrl: cell('publicacao'),
      buttons: numbers.map(n => ({ title: cell(`botao ${n}`) ?? '', url: cell(`link ${n}`) ?? '' })).filter(({ title, url }) => title || url),
      // Uma planilha pode trazer muitas regras de uma vez. Quem importa revisa e ativa.
      isActive: false
    });
    if (parsed.success) rules.push({ row, rule: parsed.data });
    else for (const field of new Set(parsed.error.issues.map(issue => String(issue.path[0])))) found.push({ row, text: problems[field] ?? 'confira os valores' });
  }
  return { rules, problems: found };
}
