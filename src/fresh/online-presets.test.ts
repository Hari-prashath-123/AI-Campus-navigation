import { afterEach, expect, it, vi } from 'vitest';
import { downloadOnlineModel, downloadOnlineSkin, searchOnlineModels, searchOnlineSkins } from './online-presets';

afterEach(() => vi.unstubAllGlobals());

it('searches model names and returns preview URLs without unrelated tag matches', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok:true, json:async () => ({ tree_01:{ name:'Tree', tags:['garden'] }, bench_01:{ name:'Bench', tags:['garden'] } }) })));
  const results = await searchOnlineModels('tree');
  expect(results).toHaveLength(1);
  expect(results[0]).toMatchObject({ id:'tree_01', name:'Tree', preview:'https://cdn.polyhaven.com/asset_img/thumbs/tree_01.png' });
});

it('searches texture names and downloads only provider-hosted skin images', async () => {
  const fetchMock = vi.fn(async (url: string) => url.includes('/assets?') ? { ok:true, json:async () => ({ brick_wall:{ name:'Brick wall' }, wood:{ name:'Wood' } }) } : url.includes('/files/') ? { ok:true, json:async () => ({ Diffuse:{ '1k':{ jpg:{ url:'https://dl.polyhaven.org/a.jpg', size:100 } } } }) } : { ok:true, blob:async () => new Blob(['image'], { type:'image/jpeg' }) });
  vi.stubGlobal('fetch', fetchMock);
  expect((await searchOnlineSkins('brick')).map(p => p.id)).toEqual(['brick_wall']);
  expect((await downloadOnlineSkin('brick_wall')).type).toBe('image/jpeg');
});

it('rejects invalid IDs and models with unsupported or oversized downloads', async () => {
  await expect(downloadOnlineModel('../unsafe')).rejects.toThrow('Invalid model identifier');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok:true, json:async () => ({ gltf:{ '1k':{ gltf:{ url:'https://dl.polyhaven.org/test', size:12000001 } } } }) })));
  await expect(downloadOnlineModel('tree')).rejects.toThrow('too large');
});
