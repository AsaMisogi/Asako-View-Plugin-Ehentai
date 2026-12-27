// 使用实际 IndexedDB / Blob 和人工构造的宿主回复。所有 URL 均被拦截，不接触真实站点。
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '../.work/node_modules/playwright-core/index.mjs';

let browser;
before(async () => {
  browser = await chromium.launch({ channel: 'msedge', headless: true });
});
after(() => browser?.close());

async function mount(t) {
  const tab = await browser.newPage();
  t.after(() => tab.close());
  const errors = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  await tab.route('**/*', (route) => {
    const { host, pathname } = new URL(route.request().url());
    if (host !== 'asako.invalid') return route.abort();
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    if (pathname === '/library.js' || pathname === '/site.js')
      return route.fulfill({ path: pathname.slice(1), contentType: 'text/javascript' });
    return route.abort();
  });
  await tab.addInitScript(() => {
    let now = 10000;
    Date.now = () => ++now;
    window.skip = (ms) => {
      now += ms;
    };
    window.sample = { size: 12, mime: 'image/gif', base64: btoa('GIF89a012345') };
    window.item = { site: 'eh', gid: 123, token: 'abcdef1234', pages: 3 };
    window.base = 'https://ehgt.org/t/';
    window.calls = [];
    window.asako = {
      active: true,
      async invoke(msg, opts) {
        calls.push(msg);
        return window.reply ? window.reply(msg, opts) : sample;
      },
    };
  });
  await tab.goto('https://asako.invalid/');
  return tab;
}

test('封面：升级旧库、按字节和访问顺序淘汰，重开后命中；签名地址不落盘', async (t) => {
  const tab = await mount(t);
  const first = await tab.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('shiori-thumbs', 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore('cache');
        store.createIndex('time', 'time');
        for (const name of ['old', 'old?sig=private'])
          store.put({ time: 1, blob: new Blob([atob(sample.base64)]) }, base + name);
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
    const { configure, thumb, coverUsage, patchBook } = await import('/library.js');
    configure({ coverMB: 24 / 1048576 });
    const old = await coverUsage();
    await thumb(base + 'new');
    await thumb(base + 'old');
    await thumb(base + 'latest');
    await thumb(base + 'new?sig=private');
    patchBook({ ...item, cover: base + 'new?sig=private' }, { shelf: '书架' });
    return [
      old,
      await coverUsage(),
      calls.map((m) => m.url.slice(base.length)),
      JSON.stringify(localStorage).includes('private'),
    ];
  });
  assert.deepEqual(first, [
    { count: 1, bytes: 12 },
    { count: 2, bytes: 24 },
    ['new', 'latest', 'new?sig=private'],
    false,
  ]);
  await tab.reload();
  const next = await tab.evaluate(async () => {
    const { thumb, configure, coverUsage, trimCache, clearCovers } = await import('/library.js');
    for (const name of ['old', 'latest', 'new']) await thumb(base + name);
    configure({ coverMB: 12 / 1048576 });
    await trimCache();
    const trimmed = await coverUsage();
    await clearCovers();
    const cleared = await coverUsage();
    await thumb(base + 'new');
    return [trimmed, cleared, calls.map((m) => m.url.slice(base.length))];
  });
  assert.deepEqual(next, [{ count: 1, bytes: 12 }, { count: 0, bytes: 0 }, ['new', 'new']]);
});

test('封面：独立取消、失败重试、清理时忽略迟到结果；慢封面不挡正文', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { thumb, clearCache, coverUsage, Book } = await import('/library.js');
    const gate = Promise.withResolvers();
    const full = Promise.withResolvers();
    let reached = 0;
    window.reply = async (msg, { signal }) => {
      if (msg.op === 'chunk') return sample;
      if (msg.op !== 'thumb') return true;
      if (++reached === 5) full.resolve();
      await gate.promise;
      signal.throwIfAborted();
      return sample;
    };
    const stop = new AbortController();
    const first = thumb(base + '0', stop.signal).catch((e) => e.name);
    const rest = Array.from({ length: 6 }, (_, n) => thumb(base + n));
    await full.promise;
    stop.abort();
    const page = new Book(item).load(1);
    // 到下一轮事件循环仍不释放 5 个慢请求，当前页应已获得独立槽位。
    await new Promise((ok) => setTimeout(ok, 0));
    const order = calls.map((m) => m.op);
    gate.resolve();
    await Promise.all([...rest, page]);
    const combined = calls.filter((m) => m.op === 'thumb').length;
    window.reply = () => ({ ...sample, size: 13 });
    const bad = await thumb(base + 'bad').catch((e) => e.message);
    window.reply = () => sample;
    await thumb(base + 'bad');
    const retries = calls.filter((m) => m.url?.endsWith('bad')).length;
    const late = Promise.withResolvers();
    const done = Promise.withResolvers();
    window.reply = async (msg) => {
      if (msg.op === 'thumb') {
        late.resolve();
        await done.promise;
      }
      return sample;
    };
    const obsolete = thumb(base + 'late').catch((e) => e.name);
    await late.promise;
    await clearCache();
    done.resolve();
    return [await first, order, combined, bad, retries, await obsolete, await coverUsage()];
  });
  assert.deepEqual(result, [
    'AbortError',
    [...Array(5).fill('thumb'), 'chunk'],
    6,
    '缩略图不完整',
    2,
    'AbortError',
    { count: 0, bytes: 0 },
  ]);
});

test('书目：共享目录，列表按筛选和账号隔离，过期、主动刷新或写操作后重新获取', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, api, invalidateCatalog, sessionCookie } = await import('/library.js');
    const list = '<table class="itg"><tr><td><a href="/g/123/abcdef1234/">春</a></td></tr></table>';
    const detail =
      '<h1 id="gn">春</h1><p class="gpc">Showing 1 - 2 of 3 images</p><div id="gdt">' +
      '<a href="/s/abcdef0123/123-1"></a><a href="/s/abcdef0123/123-2"></a></div>';
    window.reply = (m) => {
      if (m.form) return '<p id="favorite-saved">ok</p>';
      if (m.json) return JSON.stringify({ gmetadata: [{ ...item, tags: ['language:chinese'] }] });
      return m.url.includes('/g/') ? detail : list;
    };
    const service = api('eh');
    const cancel = new AbortController();
    const left = new Book(item).resolve(1, cancel.signal).catch((e) => e.name);
    const right = new Book(item).resolve(2);
    cancel.abort();
    const title = (await service.detail(item)).title;
    await right;
    const rows = await service.list();
    rows.items[0].title = '已修改';
    const copy = (await api('eh').list()).items[0].title;
    await service.list({ language: 'english' });
    await api('ex').list();
    const other = { ...item };
    const tags = (await service.metadata([other])).get(other).tags;
    await service.list();
    const initial = calls.length;
    skip(31000);
    await service.list();
    await service.detail(item);
    const elapsed = calls.length;
    invalidateCatalog();
    await service.list();
    await service.favorite(item, 1, '不应落盘');
    await service.list();
    sessionCookie('ipb_pass_hash=fake', '7');
    const stale = await service.favorite(item, 1).catch((e) => e.message);
    await service.list();
    return [
      await left,
      await right,
      title,
      copy,
      tags,
      initial,
      elapsed,
      calls.length,
      calls.at(-1).member,
      JSON.stringify(localStorage),
      stale,
    ];
  });
  assert.deepEqual(result, [
    'AbortError',
    'https://e-hentai.org/s/abcdef0123/123-2',
    '春',
    '春',
    ['language:chinese'],
    5,
    6,
    10,
    '7',
    '{}',
    '登录账号已改变，请重新打开页面。',
  ]);
});

test('同页阅读和下载只发一份请求，仍有进度；回看、换线、画质、清理与保留离线书', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, get, invoke, clearCache, patchBook, cachedMB, keyOf } = await import('/library.js');
    const data = { ...item, previews: [{ page: 1, url: 'https://e-hentai.org/s/abcd012345/123-1' }] };
    const start = Promise.withResolvers(),
      resume = Promise.withResolvers();
    const have = new Set();
    window.reply = async (msg, { onProgress }) => {
      if (msg.op === 'chunk') return have.has(msg.original) ? sample : null;
      if (msg.op === 'download') {
        start.resolve();
        await resume.promise;
        onProgress?.({ received: 9, total: 12 });
        have.add(msg.original);
        return { size: 12 };
      }
      if (msg.op === 'clear' || msg.op === 'remove') have.clear();
      return true;
    };
    const progress = [];
    const stop = new AbortController();
    const first = new Book(data).load(1, { prefetch: true, signal: stop.signal }).catch((e) => e.name);
    const current = new Book(data).load(1);
    await start.promise;
    const task = new Book(data).download(1, undefined, false, 2, (p) => progress.push(p.received));
    stop.abort();
    resume.resolve();
    await Promise.all([task, current]);
    await new Book(data).load(1);
    const initial = calls.map((m) => m.op);
    await new Book(data, true).load(1);
    await new Book(data).load(1, { retry: true });
    const lru = get('lru').map((r) => r.original);
    const saved = { ...item, gid: 124 };
    patchBook(saved, { job: { done: 1, original: false } });
    await clearCache();
    const usage = cachedMB();
    await new Book(data).load(1);
    await invoke({ op: 'remove', prefix: keyOf(item) });
    await new Book(data).load(1);
    return [
      await first,
      progress,
      initial,
      lru,
      calls.find((m) => m.op === 'clear').keep,
      usage,
      calls.filter((m) => m.op === 'download').map((m) => [m.original, m.retry]),
    ];
  });
  assert.deepEqual(result, [
    'AbortError',
    [9],
    ['chunk', 'download', 'chunk'],
    [false, true],
    ['eh-124-abcdef1234'],
    0,
    [
      [false, false],
      [true, false],
      [false, true],
      [false, false],
      [false, false],
    ],
  ]);
});

test('正文：按访问时间淘汰，其他标签刚加入的下载不会被排队中的清理删除', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, get, put, configure, trimCache, patchBook, untrack } = await import('/library.js');
    const book = new Book(item);
    window.reply = (msg) => (msg.op === 'chunk' ? sample : true);
    for (const page of [1, 2, 1, 3]) await book.load(page);
    configure({ cacheMB: 24 / 1048576 });
    await trimCache();
    const order = get('lru').map((v) => v.page);
    // 模拟另一标签已经删除该书页的磁盘记录，本标签的热缓存不能把文件“变回来”。
    put('lru', get('lru').slice(0, 1));
    await book.load(1);
    asako.active = false;
    configure({ cacheMB: 12 / 1048576 });
    const clearing = trimCache();
    patchBook(item, { job: { done: 1, original: false } });
    untrack(item);
    asako.active = true;
    dispatchEvent(new Event('asako:active'));
    await clearing;
    return [
      order,
      get('lru'),
      calls.filter((m) => m.op === 'chunk').map((m) => m.page),
      calls.filter((m) => m.op === 'evict').flatMap((m) => m.items.map((i) => i.page)),
    ];
  });
  assert.deepEqual(result, [[3, 1], [], [1, 2, 3, 1], [2]]);
});

test('切号中止读取，旧账号的迟到响应不污染新列表；禁用数据库也可复用封面', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw Error('禁用');
      },
    });
    const { api, sessionCookie, thumb } = await import('/library.js');
    const started = Promise.withResolvers(),
      finish = Promise.withResolvers();
    window.reply = async (m) => {
      if (m.op === 'thumb') return sample;
      if (m.member === '1') {
        started.resolve();
        await finish.promise;
      }
      return '<table class="itg"><tr><td><a href="/g/123/abcdef1234/">' + m.member + '</a></td></tr></table>';
    };
    sessionCookie('', '1');
    const old = api('eh')
      .list()
      .catch((e) => e.name);
    await started.promise;
    sessionCookie('', '2');
    const now = await api('eh').list();
    finish.resolve();
    await thumb(base + 'cover');
    await thumb(base + 'cover');
    const after = await api('eh').list();
    return [await old, now.items[0].title, after.items[0].title, calls.map((m) => m.op)];
  });
  assert.deepEqual(result, ['AbortError', '2', '2', ['text', 'text', 'thumb']]);
});
