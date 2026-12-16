import { describe, it, expect, afterEach, vi } from 'vitest';
import { encrypt, decrypt } from '@/lib/crypto';
import { matchKeyword, type MatchKind } from '@/lib/matching/match';
import { decide, matchesReviewPhrase, accountIntentMode } from '@/lib/intent/gate';
import type { IntentSignals, Channel } from '@/lib/intent/types';
import { parseVerdict, buildUserPrompt } from '@/lib/llm/classifier';
import { parseModerationVerdict, buildModeratorUserMessage } from '@/lib/llm/moderator';
import { keywordInput } from '@/lib/api/keyword-input';
import { ask } from '@/lib/llm/client';
import { sendDmToUser, setCommentHidden } from '@/lib/meta/client';
import { randomBytes } from 'node:crypto';

afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});

describe('Dados sintéticos',()=>{
  const kw={id:'demo',primaryTerm:'caderno',variations:['guia','folha branca'],fuzzyEnabled:true};
  it.each([
    ['CADERNO!','exact'],['guia','exact'],['ca derno','concat'],['cadernos','plural'],
    ['uma folha branca','phrase'],['cadreno','fuzzy'],['cadern','fuzzy'],
    ['sem palavra',null],['',null],['   ',null],['gui',null],['cadernonegro',null]
  ])('%s', (text,kind)=>{
    const match=matchKeyword(text!,[kw]);
    expect(match?.kind??null).toBe(kind);
    if(match) expect(match.coverage).toBeLessThanOrEqual(1);
  });
  it('desliga a aproximação',()=>expect(matchKeyword('cadernos',[{...kw,fuzzyEnabled:false}])).toBeNull());
  it('não aceita lista vazia',()=>expect(matchKeyword('guia',[])).toBeNull());
  const base: IntentSignals = { channel: 'dm', kind: 'exact', distance: 0, matchedToken: 'guia', candidate: 'guia',
    coverage: 1, tokenCount: 1, wholeMessage: true, symbolMismatch: false, reviewPhrase: false,
    alreadyReceivedThisLink: false, humanThreadActive: false };
  for (const channel of ['dm','comment','story_reply','mention'] as Channel[]) {
    it(channel+' só autoriza o termo isolado por padrão', () => {
      const signal = { ...base, channel };
      expect(decide(signal).action).toBe('send');
      expect(decide({ ...signal, alreadyReceivedThisLink: true }).action).toBe('hold');
      expect(decide(signal, 'review').action).toBe('hold');
      for (const kind of ['exact','concat','plural','fuzzy','phrase'] as MatchKind[]) {
        for (const tokenCount of [2, 10, 11]) {
          const contextual = { ...signal, kind, wholeMessage: false, coverage: 0.99, tokenCount };
          expect(decide(contextual).action).toBe('hold');
          expect(decide(contextual, 'any').action).toBe('send');
          expect(decide(contextual, 'ai').action).toBe(kind === 'fuzzy' ? 'hold' : 'gray');
          expect(decide({ ...contextual, reviewPhrase: true }, 'any').action).toBe('hold');
        }
      }
    });
  }
  it('mantém conversas humanas protegidas sem depender do idioma', () => {
    expect(decide({ ...base, wholeMessage: false, humanThreadActive: true }, 'ai').reason).toBe('conversa_ativa');
  });
  it('reconhece uma variação inteira mesmo se contiver o termo principal', () => {
    const rule = { ...kw, primaryTerm: 'cor', variations: ['quero a cor', 'colour'] };
    expect(matchKeyword('Quero a COR!', [rule])?.wholeMessage).toBe(true);
    expect(matchKeyword('colour?', [rule])?.wholeMessage).toBe(true);
    expect(matchKeyword('a cor', [rule])?.wholeMessage).toBe(false);
    expect(matchKeyword('cadern0', [kw])?.wholeMessage).toBe(false);
  });
  it('escolhe o termo mais específico, inclusive entre regras distintas', () => {
    const broad = { ...kw, primaryTerm: 'guia', variations: [] };
    const precise = { ...kw, id: 'outro', primaryTerm: 'gula', variations: ['guia premium'] };
    for (const text of ['gula', 'guia premium', 'aquele guia premium', 'olha a gula']) {
      expect(matchKeyword(text, [broad, precise])?.keyword).toBe(precise);
    }
    expect(matchKeyword('uma folha brancaazul', [kw])).toBeNull();
    expect(matchKeyword('uma afolha branca', [kw])).toBeNull();
  });
  it('exige os mesmos símbolos para aceitar o termo inteiro', () => {
    const tagged = { ...kw, id: 'outro', primaryTerm: 'guia 📒', variations: [] };
    expect(matchKeyword('guia', [tagged])?.wholeMessage).toBe(false);
    expect(matchKeyword('Guia 📒!', [kw, tagged])?.keyword).toBe(tagged);
    expect(matchKeyword('Guia 📒!', [kw, tagged])?.wholeMessage).toBe(true);
  });
  it('compara sequências de palavras inteiras cadastradas pela conta', () => {
    const phrases = ['não quero', 'stop', 'déjà reçu', 'por favor, cancelar'];
    for (const text of ['NÃO, quero', 'STOP!', 'déjà reçu merci', 'por favor cancelar']) expect(matchesReviewPhrase(text, phrases)).toBe(true);
    for (const text of ['unstoppable', 'não sei se quero', 'stopper', 'quero']) expect(matchesReviewPhrase(text, phrases)).toBe(false);
    expect(matchesReviewPhrase('stop', [])).toBe(false);
  });
  it('respeita a escolha anterior explícita ao migrar', () => {
    expect(accountIntentMode()).toBe('exact');
    expect(accountIntentMode({ intentMode: null, intentGuardEnabled: true })).toBe('exact');
    expect(accountIntentMode({ intentMode: null, intentGuardEnabled: false })).toBe('any');
    expect(accountIntentMode({ intentMode: 'review', intentGuardEnabled: false })).toBe('review');
  });
  it.each(['', 'outro','pedido ou conversa','não ocultar','ocultar ou manter','PEDIDO 0%','OCULTAR?','PE DI DO','O-C-U-L-T-A-R',null])('resposta ambígua %s',s=>{
    expect(parseModerationVerdict(s)).toBe('manter'); expect(parseVerdict(s)).toBe('conversa');
  });
  it('aceita somente decisões isoladas',()=>{
    expect(parseModerationVerdict('**OCULTAR**')).toBe('ocultar');expect(parseVerdict(' PEDIDO!')).toBe('pedido');
    expect(buildUserPrompt({text:'guia',channel:'comment',keyword:'guia'})).toContain('guia');
    expect(buildModeratorUserMessage({text:'teste',caption:'x'.repeat(400),mediaType:null,isReply:true})).not.toContain('x'.repeat(301));
  });
  it('simula sem fazer requisições', async()=>{
    vi.stubEnv('MANOCHAT_MODE','demo');vi.stubEnv('LLM_BASE_URL','https://example.invalid');vi.stubEnv('LLM_API_KEY','synthetic');vi.stubEnv('LLM_MODEL','example');
    const fetchMock=vi.fn();vi.stubGlobal('fetch',fetchMock);
    expect(await ask({system:'',user:'',maxTokens:1})).toBeNull();
    await setCommentHidden('dummy',true,'synthetic');
    expect((await sendDmToUser('dummy','abc','synthetic','demo')).messageId).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('autentica o texto cifrado e rejeita uma chave diferente',()=>{
    vi.stubEnv('MASTER_KEY',randomBytes(32).toString('hex'));
    const plain=randomBytes(48).toString('base64');
    const cipher=encrypt(plain);
    expect(cipher).not.toContain(plain);
    expect(decrypt(cipher)).toBe(plain);
    expect(cipher).not.toBe(encrypt(plain));
    vi.stubEnv('MASTER_KEY',randomBytes(32).toString('hex'));expect(()=>decrypt(cipher)).toThrow();
  });
  it.each(['','x'.repeat(64),'1234','a'.repeat(65)])('recusa chave inválida %s',key=>{
    vi.stubEnv('MASTER_KEY',key); expect(()=>encrypt('teste')).toThrow();
  });
  const valid={primaryTerm:'Guia',dmMessage:'Exemplo'};
  it.each([{primaryTerm:''},{dmMessage:' '},{primaryTerm:'x'.repeat(201)},{postUrl:'invalida'},{mediaId:'123',postUrl:'https://example.org'},
    {isActive:'sim'},{unknown:true},{variations:Array(51).fill('extra')}])('rejeita uma regra inválida %j',fields=>{
      expect(keywordInput.safeParse({...valid,...fields}).success).toBe(false);
  });
  it('normaliza a regra',()=>expect(keywordInput.parse({...valid,variations:['  A ', 'a','']})).toMatchObject({primaryTerm:'guia', variations:['a']}));
});
