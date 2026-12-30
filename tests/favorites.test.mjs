import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from '../.work/node_modules/jsdom/lib/api.js';
import { Site, favoriteOrderURL, feedURL } from '../site.js';
import { setLanguage } from '../i18n.js';

// 合成书目、内存历史与注入的站点响应，全程不访问账号或真实站点。
const { window } = new JSDOM('<dialog id="dialog"></dialog>', { url: 'https://test.invalid/' });
const { document, localStorage, Option, DOMParser } = window;
Object.assign(globalThis, { window, document, localStorage, Option, DOMParser });
const { put, patchBook, record } = await import('../library.js');
const {
  favoriteItems, favoriteDate, favoriteFolder, favoriteTools, mergeFavorites, applyFavoriteOrder,
  folderPicker, extraFolders, extraFavorites, saveExtraFolders,
} = await import('../favorites.js');
test.beforeEach(() => localStorage.clear());

const feed = 'favorites';
const token = '0123456789';
const book = (gid, posted = '') => ({ site: 'eh', gid, token, posted, tags: [], pages: 0 });
const ids = (items) => items.map((b) => b.gid);
const route = (data) => ({
  feed,
  site: 'eh',
  query: 'favnote:"蓝 & 绿"',
  favcat: '0',
  data: { favNames: [], ...data },
});
const sort = (by, asc) => put('favoriteSort.eh', { by, asc });
const controls = (r) => {
  const tools = document.createElement('div');
  favoriteTools(r, tools, {});
  return tools;
};

test('本机分组按站点与账号隔离，不存备注、云端状态和签名图片，不侵入书架、搜索或游标', () => {
  const item = { ...book(8), cover: 'https://example.invalid/cover?secret', title: '海边',
    note: 'private', favName: 'Travel', favcat: 2 };
  saveExtraFolders('12', item, [0, 3]);
  assert.deepEqual(record(item), {});
  assert.deepEqual(extraFolders('12', item), [0, 3]);
  assert.deepEqual(extraFolders('123', item), []);
  assert.deepEqual(extraFolders('12', { ...item, site: 'ex' }), []);
  assert.deepEqual(extraFolders('12', { ...item, token: '0123456780' }), []);
  assert.doesNotMatch(JSON.stringify(localStorage), /secret|private|Travel|favcat/);
  const r = { ...route({ items: [book(1)], next: 'next' }), query: '' };
  assert.deepEqual(ids(extraFavorites('12', r)), [8]);
  assert.deepEqual(ids(r.data.items), [1]);
  assert.equal(r.data.next, 'next');
  assert.deepEqual(extraFavorites('123', r), []);
  assert.deepEqual(extraFavorites('12', { ...r, site: 'ex' }), []);
  assert.deepEqual(extraFavorites('12', { ...r, query: 'tag:landscape' }), []);
  assert.deepEqual(extraFavorites('12', { ...r, favcat: null }), []);
  r.data.items.push(item);
  assert.deepEqual(extraFavorites('12', r), [], '同一页的云端原件优先');
  saveExtraFolders('12', item, []);
  assert.equal(localStorage.length, 0);
});

test('移动云端位置时保留其余勾选，所有分组取消勾选时不能误提交或删除', (t) => {
  const save = document.createElement('button');
  const picker = folderPicker({ favcat: 3, favNames: ['收藏日期'] }, [0, 7], save);
  document.body.append(picker.content);
  t.after(() => picker.content.remove());
  const boxes = picker.content.querySelectorAll('input');
  assert.equal(boxes.length, 10);
  assert.equal(boxes[0].parentElement.title, '收藏日期');
  assert.deepEqual(picker.value(), [3, 0, 7]);
  boxes[3].click();
  assert.deepEqual(picker.value(), [0, 7]);
  boxes[0].click();
  boxes[7].click();
  assert.deepEqual(picker.value(), []);
  assert.ok(save.disabled);
  boxes[9].click();
  assert.deepEqual(picker.value(), [9]);
  assert.ok(!save.disabled);
});

test('切换语言后按当前语言绘制排序和说明，账号自定名称、原始顺序与阅读日期不变', (t) => {
  t.after(() => setLanguage('zh'));
  const r = route({ items: [book(1), book(2)], favoriteOrder: 'posted', next: 'more', pagesLoaded: 2 });
  r.data.favNames = ['收藏日期'];
  patchBook(book(2), { seen: 5 });
  sort('seen', true);
  for (const [language, active, direction, label, note, folder] of [
    ['en', 'Last read', 'Ascending', 'Read ', 'Sorting only the 2 merged pages', 'Folder 1'],
    ['ja', '閲覧日', '昇順', '閲覧 ', '結合した 2 ページのみ並べ替え', 'フォルダー 1'],
    ['zh', '阅读日期', '升序', '阅读 ', '仅对已合并的 2 页排序', '收藏夹 1'],
  ]) {
    setLanguage(language);
    const tools = controls(r);
    assert.equal(tools.querySelector('.active').textContent, active);
    assert.equal(tools.querySelector('.asc').textContent, direction);
    assert.ok(tools.querySelector('.favorite-scope').textContent.includes(note));
    assert.equal(tools.querySelector('option[value=f0]').textContent, '收藏日期');
    assert.equal(tools.querySelector('option[value=f1]').textContent, folder);
    assert.ok(favoriteDate(book(2), record(book(2))).startsWith(label));
    assert.deepEqual(ids(favoriteItems(r)), [2, 1]);
  }
});

test('站点排序读取选择器，收藏卡片只提供发布日期；查询、0 号分组与复合游标跨页保留', async () => {
  const page = `
    <div class="searchnav"><div>
      <select><option selected>Compact</option></select>
      <select><option>Published Time</option><option selected>Favorited Time</option></select>
    </div></div>
    <div class="nosel"><div class="fp"><div>6</div><div>风景</div></div></div>
    <table class="itg glte"><tr><td class="gl1e"><a href="/g/1/${token}/">海</a></td>
      <td class="gl2e"><table><tr><td><div title="language:chinese">中文</div></td></tr></table></td>
      <td class="gl3e"><div id="extra_1">其它字段</div><div id="posted_1">2021-08-02 18:00</div></td>
    </tr></table>
    <a id="unext" href="?next=42-731&amp;inline_set=fs_p">下一页</a>
    <a id="uprev" href="https://exhentai.org/favorites.php?prev=55">上页</a>`;
  const api = new Site('eh', async () => page);
  const r = route({});
  const result = await api.list(r);
  assert.equal(result.favoriteOrder, 'favorited');
  assert.deepEqual(result.favNames, ['风景']);
  assert.equal(result.items[0].posted, '2021-08-02 18:00');
  assert.deepEqual(result.items[0].tags, ['language:chinese']);
  assert.equal(result.items[0].pages, 0);
  assert.deepEqual(Object.fromEntries(new URL(result.next).searchParams), {
    next: '42-731',
    favcat: '0',
    f_search: r.query,
  });
  assert.equal(result.prev, null);
  assert.equal((await api.list({ feed: 'home' })).favoriteOrder, undefined);
  const pub = page.replace('selected>Favorited Time', 'selected>Published Time');
  assert.equal((await new Site('ex', async () => pub).list({ feed })).favoriteOrder, 'posted');
});

test('仅独立切换地址支持站点两种排序，普通查询和翻页不能改站点设置', () => {
  assert.equal(favoriteOrderURL('eh', 'favorited'), 'https://e-hentai.org/favorites.php?inline_set=fs_f');
  assert.equal(favoriteOrderURL('ex', 'posted'), 'https://exhentai.org/favorites.php?inline_set=fs_p');
  assert.throws(() => favoriteOrderURL('ex', 'seen'), /排序/);
  assert.equal(feedURL('eh', { feed, favoriteOrder: 'posted' }).search, '');
  assert.equal(feedURL('eh', { feed, url: '?next=12-34&inline_set=fs_f' }).search, '?next=12-34');
});

test('使用跳转落地页，不再二次查询；保留搜索、清掉本站旧游标，失败不重放或覆盖本机排序', async () => {
  const requests = [];
  let response = 'Favorited Time';
  const service = new Site('eh', async ({ url, referer }) => {
    assert.equal(referer, feedURL('eh', first).href);
    requests.push(new URL(url));
    return `<div class="searchnav"><select><option selected>${response}</option></select></div>
      <table class="itg"></table>`;
  });
  const first = { feed, site: 'eh', favcat: '0', query: 'title:"海"' };
  const stack = [
    { ...first, data: { favoriteOrder: 'posted' }, url: '?next=42-21', scroll: 130 },
    { ...first, site: 'ex', data: {}, url: '?next=4' },
    { feed: 'home', data: {}, url: '?next=1' },
  ];
  await assert.rejects(applyFavoriteOrder(first, 'favorited', service, AbortSignal.abort(), stack), {
    name: 'AbortError',
  });
  assert.equal(requests.length, 0);
  const signal = new AbortController().signal;
  const data = await applyFavoriteOrder(first, 'favorited', service, signal, stack);
  assert.equal(data.favoriteOrder, 'favorited');
  assert.deepEqual(stack, [
    { ...first, scroll: 0 },
    { ...first, site: 'ex', data: {}, url: '?next=4' },
    { feed: 'home', data: {}, url: '?next=1' },
  ]);
  assert.deepEqual(
    requests.map((url) => Object.fromEntries(url.searchParams)),
    [{ inline_set: 'fs_f', f_search: first.query, favcat: '0' }]
  );
  response = 'Published Time';
  sort('seen', true);
  await assert.rejects(applyFavoriteOrder(first, 'favorited', service, signal, stack), /站点没有切换/);
  assert.equal(requests.length, 2);
  assert.equal(controls(route({ ...data, items: [] })).querySelector('.active').textContent, '阅读日期');
});

test('排序下拉框使用默认首项或缩写；不把版式选择器的 p 当成发布日期', async () => {
  const parse = async (markup) =>
    (
      await new Site(
        'eh',
        async () =>
          '<div class="searchnav"><select><option value="p" selected>Minimal+</option></select>' +
          markup +
          '</div><table class="itg"></table>'
      ).list({ feed })
    ).favoriteOrder;
  assert.equal(await parse(''), null);
  assert.equal(
    await parse('<select><option>Favorited Time</option><option>Published Time</option></select>'),
    'favorited'
  );
  assert.equal(
    await parse('<select onchange="inline_set=fs_"><option selected value="f">收藏时间</option></select>'),
    'favorited'
  );
});

test('按收藏日期直接采用云端顺序，升序不改缓存；站点换序后不把发布顺序冒充收藏顺序', () => {
  const r = route({
    favoriteOrder: 'favorited',
    items: [book(7, '2003-02-01'), book(4, '2020-08-01'), book(1)],
  });
  patchBook(r.data.items[1], { shelf: '分组', added: Date.now() });
  assert.deepEqual(ids(favoriteItems(r)), [7, 4, 1]);
  sort('favorited', true);
  assert.deepEqual(ids(favoriteItems(r)), [1, 4, 7]);
  assert.deepEqual(ids(r.data.items), [7, 4, 1]);
  r.data.favoriteOrder = 'posted';
  assert.equal(controls(r).querySelector('.active').textContent, '发布日期');
  r.data.favoriteOrder = null;
  assert.equal(controls(r).querySelector('.active').textContent, '站点顺序');
  assert.deepEqual(ids(favoriteItems(r)), [7, 4, 1]);
});

test('阅读日期只取本机同站阅读记录；升降序都保留未知顺序；已知页数及标签只补缺', () => {
  const items = [book(1), book(2), book(3), book(4), book(5)];
  const r = route({ items, favoriteOrder: 'favorited' });
  patchBook({ ...book(1), site: 'ex' }, { seen: 500 });
  patchBook({ ...book(4), token: 'aaaabbbbcc' }, { seen: 250 });
  sort('seen', false);
  assert.match(controls(r).textContent, /暂无.*阅读记录/);
  assert.deepEqual(ids(favoriteItems(r)), [1, 2, 3, 4, 5]);
  patchBook({ ...book(2), pages: 13, tags: ['language:chinese'] }, { seen: 200 });
  patchBook(book(3), { seen: 300 });
  patchBook({ ...book(5), pages: 35 }, { seen: 300 });
  items[4].pages = 50;
  const result = favoriteItems(r);
  assert.deepEqual(ids(result), [3, 5, 2, 1, 4]);
  assert.equal(result[1].pages, 50);
  assert.equal(result[2].pages, 13);
  assert.deepEqual(result[2].tags, ['language:chinese']);
  assert.equal(items[1].pages, 0);
  assert.match(favoriteDate(items[0], record(items[0])), /暂无阅读记录/);
  assert.match(favoriteDate(items[1], record(items[1])), /^阅读 /);
  sort('seen', true);
  assert.deepEqual(ids(favoriteItems(r)), [2, 3, 5, 1, 4]);
});

test('按发布日期稳定排序，缺日期排后；单页无需合并，分页说明范围', () => {
  const r = route({
    favoriteOrder: 'favorited',
    items: [book(10), book(12, '2023-04-01 07:23'), book(11, '2010-08-17'), book(14, '无')],
  });
  sort('posted', false);
  assert.deepEqual(ids(favoriteItems(r)), [12, 11, 10, 14]);
  sort('posted', true);
  assert.deepEqual(ids(favoriteItems(r)), [11, 12, 10, 14]);
  assert.doesNotMatch(controls(r).textContent, /仅对本页|合并/);
  r.data.prev = 'previous';
  assert.match(controls(r).textContent, /仅对本页/);
  assert.match(controls(r).textContent, /合并排序/);
  assert.equal(controls(r).querySelector('select').value, 'f0');
});

test('从中间向后再向前合并，交界重复项只留一份，再跨页排序', async () => {
  const r = route({ items: [book(3), book(4)], prev: 'before', next: 'after', favoriteOrder: 'favorited' });
  const service = {
    list: async ({ url }) => ({
      items: url === 'after' ? [book(4), book(5)] : [book(1), book(2), book(3)],
      next: null,
      prev: null,
      favoriteOrder: 'favorited',
    }),
  };
  const pages = [];
  const merged = await mergeFavorites(r, service, new AbortController().signal, (m) =>
    pages.push(m.pagesLoaded)
  );
  assert.deepEqual(pages, [2, 3]);
  assert.deepEqual(ids(r.data.items), [3, 4]);
  assert.deepEqual(ids(merged.items), [1, 2, 3, 4, 5]);
  assert.equal(merged.next, null);
  assert.equal(merged.prev, null);
  assert.match(controls(route(merged)).textContent, /合并全部 3 页/);
  assert.doesNotMatch(controls(route(merged)).textContent, /翻页/);
  sort('favorited', true);
  assert.deepEqual(ids(favoriteItems(route(merged))), [5, 4, 3, 2, 1]);
  sort('seen', false);
  patchBook(book(1), { seen: 200 });
  patchBook(book(5), { seen: 400 });
  assert.deepEqual(ids(favoriteItems(route(merged))), [5, 1, 2, 3, 4]);
  assert.match(controls(route(merged)).textContent, /合并全部 3 页/);
});

test('单批至多五页、列表至多二十页；取消、重复游标和站点换序均不改原有列表', async () => {
  const r = route({ items: [book(1)], next: '2', favoriteOrder: 'favorited' });
  const service = {
    list: async ({ url }) => ({ items: [book(+url)], next: String(+url + 1), favoriteOrder: 'favorited' }),
  };
  const controller = new AbortController();
  const merge = (r, api = service, fn = () => {}) => mergeFavorites(r, api, controller.signal, fn);
  const first = await merge(r);
  assert.equal(first.pagesLoaded, 6);
  assert.equal(first.next, '7');
  const last = await merge(route({ ...first, pagesLoaded: 19 }));
  assert.equal(last.pagesLoaded, 20);
  assert.equal(last.next, '8');
  await assert.rejects(
    merge(r, { list: async () => ({ items: [book(2)], next: '2', favoriteOrder: 'favorited' }) }),
    /重复/
  );
  await assert.rejects(
    merge(r, { list: async () => ({ items: [book(2)], favoriteOrder: 'posted' }) }),
    /排序已变化/
  );
  await assert.rejects(
    merge(r, service, () => controller.abort()),
    { name: 'AbortError' }
  );
  assert.deepEqual(ids(r.data.items), [1]);
  assert.equal(r.data.next, '2');
});

test('冷收藏工具可立即切夹，回包后复用选择器及排序方向按钮，补日期保留书目身份', () => {
  const r = route({ items: [book(1, '2025-01-01'), book(2), book(3)], favoriteOrder: 'favorited' });
  const tools = document.createElement('div');
  const cold = { feed, site: r.site, query: r.query, favcat: '0' };
  let next;
  const folder = favoriteFolder(cold, (route) => {
    next = route;
  });
  tools.append(folder);
  folder.dispatchEvent(new window.Event('change'));
  assert.deepEqual(next, cold);
  r.data.favNames[0] = '山间小路';
  sort('posted', false);
  const reflect = favoriteTools(r, tools, { reorder() {} });
  const direction = tools.querySelector('.desc');
  const before = favoriteItems(r);
  const loaded = new Map(before.map((b) => [b.gid, b]));
  loaded.get(3).posted = '2025-06-01';
  const after = favoriteItems(r, loaded);
  reflect();
  assert.equal(tools.querySelector('select'), folder);
  assert.equal(folder.selectedOptions[0].textContent, '山间小路');
  assert.equal(tools.querySelector('.desc'), direction);
  assert.deepEqual(ids(after), [3, 1, 2]);
  assert.equal(after[0], before[2]);
  direction.click();
  assert.equal(tools.querySelector('.asc'), direction);
  assert.deepEqual(ids(favoriteItems(r, loaded)), [1, 3, 2]);
});
