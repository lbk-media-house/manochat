import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { graphRequest, identify, refreshAccessToken, subscribeAccount, tokenRefreshEnabled } from '@/lib/ig/connection';
import { sendDmToCommenter, sendDmToUser, postCommentOnMedia, setCommentHidden } from '@/lib/meta/client';

const id = '9007199254740993';
const owner = { id, username: 'exemplo' };
const root = 'https://graph.facebook.com/v27.0/';
const request = vi.fn();

beforeEach(() => {
  vi.stubEnv('MANOCHAT_MODE', 'test');
  vi.stubEnv('MANOCHAT_IG_LOGIN', 'unified');
  vi.stubGlobal('fetch', request.mockReset());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('identifica uma conta atribuída e inscreve somente mensagens com o ID do Instagram', async () => {
  request.mockResolvedValueOnce(Response.json({data:[owner],paging:{cursors:{after:'cursor'}}}))
    .mockResolvedValueOnce(Response.json({success:true}));
  expect(await identify('synthetic', id)).toEqual({ user_id:id, username:'exemplo' });
  await subscribeAccount(id,'synthetic');
  const [[lookup, get], [subscription, post]] = request.mock.calls;
  expect(lookup.origin + lookup.pathname).toBe(root + 'me/assigned_instagram_accounts');
  expect(lookup.searchParams.get('fields')).toBe('id,username');
  expect(subscription.href).toBe(root + id + '/subscribed_apps?subscribed_fields=messages');
  expect(post.method).toBe('POST');
  for (const init of [get,post]) {
    expect(init.headers.Authorization).toBe('Bearer synthetic');
    expect(init.redirect).toBe('error');
  }
});

it.each([
  {data:[]}, {data:[owner,owner]}, {data:[owner],paging:{next:'https://example.invalid'}},
  {data:[owner],paging:{previous:'https://example.invalid'}}, {data:[owner],error:{code:190}},
  {data:[{...owner,id:42}]}, {data:[{...owner,id:'../me'}]}, {data:[{...owner,id:'0'}]},
  {data:[{...owner,id:'100'}]}, {data:[{...owner,username:''}]}, {user_id:id,username:'exemplo'}
])('recusa conta ambígua, divergente ou resposta inválida sem tentar outro login, caso %#', async body => {
  request.mockResolvedValueOnce(Response.json(body));
  await expect(identify('synthetic',id)).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});

it('usa o ID do proprietário no caminho e o destino no corpo de cada DM', async () => {
  request.mockImplementation(async () => Response.json({message_id:'resposta'}));
  await sendDmToUser('42','guia','synthetic',id);
  await sendDmToCommenter('43','guia','synthetic',id);
  for (const [i, recipient] of [{id:'42'},{comment_id:'43'}].entries()) {
    const [url,init] = request.mock.calls[i];
    expect(String(url)).toBe(root + id + '/messages');
    expect(JSON.parse(init.body)).toEqual({recipient,message:{text:'guia'}});
    expect(init.headers.Authorization).toBe('Bearer synthetic');
  }
});

it('recusa ação pública em teste, conta inválida e paginação para outra origem', async () => {
  await expect(sendDmToUser('42','guia','synthetic','../me')).rejects.toThrow();
  await expect(postCommentOnMedia('40','guia','synthetic')).rejects.toThrow();
  await expect(setCommentHidden('41',true,'synthetic')).rejects.toThrow();
  await expect(graphRequest('https://graph.instagram.com/v27.0/me','synthetic')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('não tenta renovar token do sistema nem mesmo com auto no ambiente real', async () => {
  vi.stubEnv('MANOCHAT_MODE','live');
  vi.stubEnv('MANOCHAT_TOKEN_REFRESH','auto');
  expect(tokenRefreshEnabled()).toBe(false);
  await expect(refreshAccessToken('synthetic')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('mantém o envio anterior e recusa modo desconhecido sem tentar adivinhar o host', async () => {
  vi.stubEnv('MANOCHAT_IG_LOGIN',undefined);
  request.mockResolvedValueOnce(Response.json({message_id:'resposta'}));
  await sendDmToUser('42','guia','synthetic',id);
  expect(String(request.mock.calls[0][0])).toBe('https://graph.instagram.com/v27.0/me/messages');
  vi.stubEnv('MANOCHAT_IG_LOGIN','outro');
  await expect(identify('synthetic')).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});

it.each([{}, {message_id: ''}, {message_id: 123}, {message_id: '  '}, {success: true}])(
  'recusa uma DM sem identificação da mensagem na resposta de sucesso, caso %#', async body => {
    request.mockImplementation(async () => Response.json(body));
    await expect(sendDmToUser('42','guia','synthetic',id)).rejects.toThrow();
    await expect(sendDmToCommenter('43','guia','synthetic',id)).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(2);
  }
);
