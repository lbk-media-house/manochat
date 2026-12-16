import { describe, it, expect, afterEach, vi } from 'vitest';
import { encrypt, decrypt } from '@/lib/crypto';
import { matchKeyword, type MatchKind } from '@/lib/matching/match';
import { decide } from '@/lib/intent/gate';
import { isCommonWord } from '@/lib/intent/lexicon';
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
  it.each(['gente','GENTE','palavra',''])('léxico %s',term=>expect(isCommonWord(term)).toBe(term.toLowerCase()==='gente'));
  const base:IntentSignals={channel:'dm', kind:'exact', distance:0, matchedToken:'guia',candidate:'guia',coverage:1,tokenCount:1,
    matchedTokenIsCommonWord:false,keywordIsCommonWord:false,alreadyReceivedThisLink:false,humanThreadActive:false};
  for(const channel of ['dm','comment','story_reply','mention'] as Channel[]){
    for(const kind of ['exact','concat','plural','fuzzy','phrase'] as MatchKind[]){
      it(channel+' com '+kind+' respeita o pedido e a deduplicação',()=>{
        const signal={...base,channel,kind};
        expect(decide(signal).action).toBe('send');
        expect(decide({...signal,alreadyReceivedThisLink:true}).action).toBe('hold');
        expect(decide({...signal,coverage:0.3,tokenCount:11}).action).toBe('gray');
        expect(decide({...signal,coverage:0.749,humanThreadActive:true}).action).toBe(channel==='comment'?'send':'hold');
        expect(decide({...signal,coverage:0.75,humanThreadActive:true}).action).toBe('send');
        expect(decide({...signal,matchedTokenIsCommonWord:true}).action).toBe(kind==='fuzzy'?'hold':'send');
      });
    }
  }
  it('dez palavras é o limite de comentário curto',()=>{
    expect(decide({...base,channel:'comment',coverage:0.1,tokenCount:10}).action).toBe('send');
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
    expect((await sendDmToUser('dummy','abc','synthetic')).messageId).toBeTruthy();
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
