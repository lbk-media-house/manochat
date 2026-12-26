import {afterEach, it, expect, vi} from 'vitest';
import {parseEvents} from '@/lib/meta/parser';
import {identify,graphRequest,subscribeAccount} from '@/lib/ig/connection';
import {extractShortcode} from '@/lib/ig/shortcode';
import {parseMediaPage} from '@/lib/ig/media-sync';
import {beforeEach} from 'vitest';
beforeEach(()=>{vi.stubEnv('MANOCHAT_MODE','live');});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
const wrap=(entry:object)=>({object:'instagram',entry:[{id:'1',...entry}]});
it.each(['p','reel','reels','tv'])('associa mídia por %s',kind=>{
  const permalink='https://www.instagram.com/'+kind+'/DemoPost001/?test';
  expect(extractShortcode(permalink)).toBe('DemoPost001');
  expect(parseMediaPage({data:[null,{id:'11',permalink,timestamp:'inválido'}]}).items).toMatchObject([{shortcode:'DemoPost001',postedAt:null}]);
});
it.each(['','x','https://example.org','##','a b'])('descarta link inválido %s',s=>expect(extractShortcode(s)).toBeNull());
it.each([null,{},[],{object:'x',entry:[]},wrap({changes:[{field:'comments',value:null}]})])('ignora evento inválido %j',body=>expect(parseEvents(body)).toEqual([]));
it('lê comentários e ignora campos desconhecidos',()=>{
 const event=parseEvents(wrap({changes:[{field:'other',value:{}},{field:'comments',value:{id:'2',from:{id:'3'},text:'guia',media:{id:'4'},parent_id:'5',unused:'extra'}}]}));
 expect(event).toHaveLength(1); expect(event[0]).toMatchObject({eventType:'comment',metaObjectId:'4',fromIgUserId:'3',rawPayload:{value:{parent_id:'5'}}});
 expect(JSON.stringify(event)).not.toContain('extra');
});
it('associa o comentário de um anúncio à publicação impulsionada',()=>{
 const event=parseEvents(wrap({changes:[{field:'comments',value:{id:'2',from:{id:'3'},text:'guia',media:{id:'40',ad_id:'9',original_media_id:'4'}}}]}));
 expect(event[0].metaObjectId).toBe('4');
});
it.each([['dm',{}],['mention',{attachments:[{type:'story_mention'}]}],['story_reply',{reply_to:{story:{id:'2'}}}] ] as const)('lê %s',(eventType,extra)=>{
 const event=parseEvents(wrap({messaging:[{sender:{id:'2'},recipient:{id:'1'},message:{mid:'3',text:'guia',...extra}}]}));
 expect(event[0]).toMatchObject({eventType,metaEventId:'3',rawText:'guia'});
});
it('valida o titular antes da troca',async()=>{
 const request=vi.fn(async()=>Response.json({user_id:'100',username:'conta_exemplo'}));vi.stubGlobal('fetch',request);
 expect((await identify('synthetic','100')).username).toBe('conta_exemplo');
 await expect(identify('synthetic','200')).rejects.toThrow();
 await expect(graphRequest('https://example.invalid/page','synthetic')).rejects.toThrow();
 expect(request).toHaveBeenCalledTimes(2);
});
it.each([{}, {user_id:'123'}, {user_id:'x',username:'teste'}])('descarta identidade incompleta %j',async body=>{
 vi.stubGlobal('fetch',async()=>Response.json(body));await expect(identify('synthetic')).rejects.toThrow();
});

it('confere o formato envelopado e assina os dois campos na conta correta', async()=>{
  const request=vi.fn().mockResolvedValueOnce(Response.json({data:[{user_id:'100',username:'conta_exemplo'}]}))
    .mockResolvedValueOnce(Response.json({success:true}));
  vi.stubGlobal('fetch',request);
  const result=await identify('synthetic');
  await subscribeAccount(result.user_id,'synthetic');
  const [url,init]=request.mock.calls[1];
  expect(url.origin+url.pathname).toBe('https://graph.instagram.com/v27.0/100/subscribed_apps');
  expect(url.searchParams.get('subscribed_fields')).toBe('comments,messages,messaging_postbacks');
  expect(init.method).toBe('POST');
  expect(init.redirect).toBe('error');
});
it('recusa inscrição e leitura em demonstração',async()=>{
  const request=vi.fn();
  vi.stubGlobal('fetch',request);vi.stubEnv('MANOCHAT_MODE','demo');
  await expect(identify('synthetic')).rejects.toThrow();
  await expect(subscribeAccount('100','synthetic')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('assina só mensagens em teste por padrão e exige escolha explícita para comentários', async () => {
  vi.stubEnv('MANOCHAT_MODE', 'test');
  const request = vi.fn(async () => Response.json({ success: true }));
  vi.stubGlobal('fetch', request);
  await subscribeAccount('101', 'synthetic');
  await subscribeAccount('101', 'synthetic', true);
  expect(vi.mocked(fetch).mock.calls.map(([url]) => new URL(url.toString()).searchParams.get('subscribed_fields')))
    .toEqual(['messages', 'comments,messages,messaging_postbacks']);
});

it('bloqueia ações públicas e renovação na homologação, mesmo com renovação automática configurada', async () => {
  vi.stubEnv('MANOCHAT_MODE', 'test');
  vi.stubEnv('MANOCHAT_TOKEN_REFRESH', 'auto');
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  const { setCommentHidden, postCommentOnMedia } = await import('@/lib/meta/client');
  const { refreshAccessToken } = await import('@/lib/ig/connection');
  await expect(setCommentHidden('101', true, 'synthetic')).rejects.toThrow();
  await expect(setCommentHidden('101', false, 'synthetic')).rejects.toThrow();
  await expect(postCommentOnMedia('101', 'guia', 'synthetic')).rejects.toThrow();
  await expect(refreshAccessToken('synthetic')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
