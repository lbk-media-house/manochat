import { normalize } from '@/lib/matching/normalize';

const BASE_WORDS = [
  'pela', 'pelo', 'pelas', 'pelos', 'dela', 'dele', 'delas', 'deles',
  'essa', 'esse', 'essas', 'esses', 'isso', 'isto', 'aqui', 'onde', 'como',
  'quando', 'porque', 'mesmo', 'mesma', 'tudo', 'todo', 'toda', 'todos', 'todas',
  'cada', 'outro', 'outra', 'muito', 'muita', 'mais', 'menos', 'ainda', 'sempre',
  'nunca', 'agora', 'hoje', 'ontem', 'amanha', 'depois', 'antes', 'entao',
  'tambem', 'apenas', 'quase', 'talvez', 'sobre', 'entre', 'contra', 'desde',
  'nada', 'ninguem', 'algo', 'alguem', 'sera', 'seria', 'assim', 'ate',
  'tive', 'teve', 'temos', 'tenho', 'tinha', 'vive', 'viver', 'vivo', 'vivi',
  'fazer', 'faco', 'feito', 'fiz', 'era', 'foi', 'fui', 'esta', 'estou', 'estava',
  'vamos', 'quer', 'quero', 'queria', 'pode', 'posso', 'podia', 'deve', 'devo',
  'sabe', 'sabia', 'vejo', 'visto', 'fica', 'ficou', 'ficar', 'acho', 'achei',
  'achar', 'gosto', 'gostei', 'amei', 'adorei', 'curti', 'falo', 'falou', 'falar',
  'disse', 'dizer', 'olha', 'olhar', 'usar', 'usei', 'criar', 'criei', 'mostra',
  'mostrar', 'aprendi', 'aprender', 'comecei', 'comecar', 'consegue', 'consegui',
  'precisa', 'preciso', 'ajuda', 'ajudar', 'manda', 'mandar', 'envia', 'enviar',
  'tenta', 'tentar', 'deixa', 'deixar', 'passei', 'passar', 'coloca', 'colocar',
  'trabalho', 'trabalhar', 'entendi', 'entender', 'pensei', 'pensar',
  'gente', 'genio', 'genial', 'hype', 'hiper', 'super', 'mega', 'tempo', 'coisa',
  'coisas', 'jeito', 'forma', 'ideia', 'ideias', 'video', 'videos', 'foto', 'fotos',
  'post', 'posts', 'conta', 'canal', 'curso', 'cursos', 'aula', 'aulas', 'design',
  'arte', 'projeto', 'projetos', 'empresa', 'mercado', 'cliente', 'clientes',
  'pessoa', 'pessoas', 'galera', 'cara', 'mano', 'amigo', 'ferramenta', 'site',
  'sites', 'link', 'links', 'apps', 'telas', 'nome', 'tipo', 'parte', 'mundo',
  'vida', 'anos', 'meses', 'dias', 'hora', 'horas', 'vezes', 'caso', 'casos',
  'ponto', 'pontos', 'nota', 'notas', 'notes', 'note', 'live', 'lives',
  'bola', 'cola', 'mola', 'sola', 'gola', 'torre', 'corte', 'morre', 'correr',
  'corra', 'cores', 'teia', 'vela', 'sela', 'visa', 'asia', 'filme', 'musica',
  'banda', 'festa', 'legal', 'massa', 'bacana', 'incrivel', 'otimo', 'otima',
  'melhor', 'pior', 'obrigado', 'obrigada', 'parabens', 'valeu', 'show'
];

export const COMMON_WORDS: ReadonlySet<string> = new Set(BASE_WORDS.map(w => normalize(w)));

export function isCommonWord(token: string): boolean {
  const n = normalize(token);
  if (!n) return false;
  return COMMON_WORDS.has(n);
}
