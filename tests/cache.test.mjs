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
    window.sprite = (edge = 4) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = edge * 2;
      const ctx = canvas.getContext('2d');
      ['#f00', '#0f0', '#00f', '#fff'].forEach((color, i) => {
        ctx.fillStyle = color;
        ctx.fillRect((i % 2) * edge, Math.floor(i / 2) * edge, edge, edge);
      });
      const base64 = canvas.toDataURL('image/png').split(',')[1];
      return { base64, size: atob(base64).length, mime: 'image/png' };
    };
    window.rows = () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('shiori-thumbs');
        open.onsuccess = () => {
          const db = open.result;
          const list = db.transaction('pages').objectStore('pages').index('used').getAll();
          list.onsuccess = () => resolve(list.result.reverse());
          list.onerror = () => reject(list.error);
          db.close();
        };
        open.onerror = () => reject(open.error);
      });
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
    const { Book, invoke, clearCache, patchBook, cachedMB, keyOf } = await import('/library.js');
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
    const lru = (await rows()).map((r) => r.original);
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
    ['download', 'chunk'],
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
    const { Book, configure, trimCache, patchBook, untrack } = await import('/library.js');
    const book = new Book(item);
    window.reply = (msg) => (msg.op === 'chunk' ? sample : true);
    for (const page of [1, 2, 1, 3]) await book.load(page);
    configure({ cacheMB: 24 / 1048576 });
    await trimCache();
    const order = (await rows()).map((v) => v.page);
    // 模拟另一标签已经移除了本书的索引，本标签的热缓存不能把文件“变回来”。
    await untrack(item);
    await book.load(1);
    await book.load(3);
    asako.active = false;
    configure({ cacheMB: 12 / 1048576 });
    const clearing = trimCache();
    patchBook(item, { job: { done: 1, original: false } });
    await untrack(item);
    asako.active = true;
    dispatchEvent(new Event('asako:active'));
    await clearing;
    return [
      order,
      await rows(),
      calls.filter((m) => m.op === 'chunk').map((m) => m.page),
      calls.filter((m) => m.op === 'evict').flatMap((m) => m.items.map((i) => i.page)),
    ];
  });
  assert.deepEqual(result, [[3, 1], [], [1, 2, 3, 1, 3], [2]]);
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

test('同一张拼图逐格取像素，跨目录跳页只补一次索引，不请求正文', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { api, Book, previewBlob } = await import('/library.js');
    const positions = ['0 0', '-4px 0', '0 -4px', '-4px -4px'];
    window.reply = (m) => {
      if (m.op === 'thumb') return sprite();
      if (m.op !== 'text') throw Error('不应该加载整页');
      const start = Number(new URL(m.url).searchParams.get('p')) * 2;
      return (
        '<h1 id="gn">四格</h1><p class="gpc">Showing 2 of 4 images</p><div id="gdt">' +
        [start, start + 1]
          .map(
            (n) =>
              '<a href="/s/abcdefghij/123-' +
              (n + 1) +
              '"><div style="width:4px;height:4px;background:url(' +
              base +
              'sprite) ' +
              positions[n] +
              ' no-repeat"></div></a>'
          )
          .join('') +
        '</div>'
      );
    };
    const detail = await api('eh').detail(item);
    const book = new Book(detail);
    const blobs = await Promise.all([
      previewBlob(detail.previews[0]),
      book.preview(2),
      book.preview(3),
      book.preview(4),
      previewBlob({ thumb: base + 'sprite', offset: -2, width: 2, height: 2, sheetWidth: 4, sheetHeight: 4 }),
    ]);
    const pixels = await Promise.all(
      blobs.map(async (b) => {
        const image = await createImageBitmap(b);
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
        ctx.drawImage(image, 0, 0);
        const data = [image.width, image.height, ...ctx.getImageData(1, 1, 1, 1).data];
        image.close();
        return data;
      })
    );
    const reused = (await new Book(detail).preview(4)) === blobs[3];
    return [pixels, reused, calls.map((m) => m.op).sort()];
  });
  assert.deepEqual(result, [
    [
      [4, 4, 255, 0, 0, 255],
      [4, 4, 0, 255, 0, 255],
      [4, 4, 0, 0, 255, 255],
      [4, 4, 255, 255, 255, 255],
      [4, 4, 0, 255, 0, 255],
    ],
    true,
    ['text', 'text', 'thumb'],
  ]);
});

test('已下载作品从本机生成小图，缺页不联网；原生离线打开不附会话、代理或归属 ID', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, patchBook, configure, sessionCookie } = await import('/library.js');
    sessionCookie('ipb_member_id=7; ipb_pass_hash=fake', '7');
    configure({ proxy: 'direct' });
    patchBook(item, { job: { done: 3, original: false } });
    const book = new Book(item);
    window.reply = (m) => {
      if (m.op === 'chunk') return m.page === 2 ? sprite(300) : null;
      if (m.op === 'gallery') throw Error('本地缺页');
      throw Error('不允许发出网络请求');
    };
    const image = await createImageBitmap(await book.preview(2));
    await new Book(item).preview(2);
    const missing = await book.preview(1);
    const failed = await book.native(2, undefined, 'all', '0'.repeat(32)).catch((e) => e.message);
    return [[image.width, image.height], missing, failed, calls.map((m) => m.op), calls.at(-1)];
  });
  assert.deepEqual(result, [
    [240, 240],
    null,
    '本地缺页',
    ['chunk', 'chunk', 'gallery'],
    {
      op: 'gallery',
      prefix: 'eh-123-abcdef1234',
      original: false,
      offline: true,
      urls: [],
      start: 1,
      page: 2,
      count: 3,
      title: '画廊 123',
    },
  ]);
});

test('进度：在途预读提升、晚加入的订阅收到最新进度，分段计数不会出现负速度', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, prefs } = await import('/library.js');
    const book = new Book({
      ...item,
      previews: [{ page: 1, url: 'https://e-hentai.org/s/abcdefghij/123-1' }],
    });
    const gate = Promise.withResolvers(),
      arrived = Promise.withResolvers();
    let cached = false;
    window.reply = async (m, { onProgress }) => {
      if (m.op === 'chunk') return cached ? sample : null;
      onProgress({ received: 100, total: null });
      arrived.resolve();
      await gate.promise;
      onProgress({ received: 260, total: 300 });
      onProgress({ received: 4, total: 12 });
      onProgress({ received: 12, total: 12 });
      cached = true;
      return { size: 12 };
    };
    const pre = [],
      current = [],
      task = [];
    let background = true;
    const first = book.load(1, {
      prefetch: true,
      priority: () => (background ? 3 : 0),
      onProgress: (p) => pre.push(p),
    });
    await arrived.promise;
    background = false;
    const second = book.load(1, { onProgress: (p) => current.push(p) });
    const third = book.download(1, undefined, false, 2, (p) => task.push(p));
    gate.resolve();
    await Promise.all([first, second, third]);
    return [
      prefs.preload,
      calls.map((m) => m.op),
      ...[pre, current, task].map((group) =>
        group.map((p) => [p.received, p.total, Number.isFinite(p.speed) && p.speed > 0])
      ),
    ];
  });
  const expected = [
    [100, 0, true],
    [260, 300, true],
    [4, 12, true],
    [12, 12, true],
  ];
  assert.deepEqual(result, [5, ['download', 'chunk'], expected, expected, expected]);
});

test('双路整本下载：有上限，暂停同时取消，重启先扫描，已完成页不重下', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Downloads, record } = await import('/library.js');
    const data = {
      ...item,
      pages: 5,
      previews: Array.from({ length: 5 }, (_, i) => ({
        page: i + 1,
        url: 'https://e-hentai.org/s/abcdefghij/123-' + (i + 1),
      })),
    };
    let active = 0,
      peak = 0,
      stopped = 0,
      pause = true;
    const blocked = Promise.withResolvers(),
      idle = Promise.withResolvers(),
      complete = Promise.withResolvers();
    const tasks = new Downloads(() => {
      if (!tasks.active && !tasks.queue.length) (pause ? idle : complete).resolve();
    });
    window.reply = async (m, { signal, onProgress }) => {
      if (m.op === 'scan') return pause ? [1] : [1, 2];
      peak = Math.max(peak, ++active);
      onProgress({ received: 5, total: 10 });
      if (pause) {
        if (active === 2) blocked.resolve();
        await new Promise((resolve, reject) =>
          signal.addEventListener(
            'abort',
            () => {
              --active;
              ++stopped;
              reject(signal.reason);
            },
            { once: true }
          )
        );
      }
      --active;
      return { size: 10 };
    };
    tasks.add(data);
    await blocked.promise;
    const { received, total, speed } = tasks.active.progress;
    tasks.pause(data);
    await idle.promise;
    pause = false;
    tasks.add(data);
    await complete.promise;
    return [
      peak,
      stopped,
      received,
      total,
      speed > 0,
      record(item).job.done,
      calls.filter((m) => m.op === 'download').map((m) => m.page),
    ];
  });
  assert.deepEqual(result, [2, 2, 10, 20, true, 5, [2, 3, 3, 4, 5]]);
});

test('旧索引原子迁移，超过 4 GB 仍按字节计数；书页索引不再挤占 localStorage', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { get, put, pageUsage, Book, keyOf, trimCache, configure } = await import('/library.js');
    const prefix = keyOf(item);
    const old = Array.from({ length: 96 }, (_, i) => ({
      prefix,
      original: false,
      page: i + 1,
      size: 64 * 1048576,
    }));
    put('lru', old);
    put('search', ['旅行']);
    const saved = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.lru')) throw new DOMException('quota', 'QuotaExceededError');
      saved.call(this, key, value);
    };
    const before = await pageUsage();
    const stale = get('lru', null);
    configure({ cacheMB: 65536, coverMB: 4096 });
    await new Book(item).load(1);
    const read = await pageUsage();
    configure({ cacheMB: 4096 });
    await trimCache();
    const evicted = calls.filter((m) => m.op === 'evict').flatMap((m) => m.items.map((row) => row.page));
    return [before, stale, read, await pageUsage(), get('search'), evicted];
  });
  assert.deepEqual(result, [
    { count: 96, bytes: 96 * 64 * 1048576 },
    null,
    { count: 96, bytes: 95 * 64 * 1048576 + 12 },
    { count: 64, bytes: 63 * 64 * 1048576 + 12 },
    ['旅行'],
    Array.from({ length: 32 }, (_, i) => 96 - i),
  ]);
});

test('从 v2 保留旧封面、取消 4096 张限制；重开后按正文索引缩图，不重复联网', async (t) => {
  const tab = await mount(t);
  const usage = await tab.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('shiori-thumbs', 2);
      open.onupgradeneeded = () => {
        const cache = open.result.createObjectStore('cache');
        const access = open.result.createObjectStore('access');
        access.createIndex('time', 'time');
        const blob = new Blob([atob(sample.base64)]);
        for (let i = 0; i < 4096; i++) {
          cache.put({ blob }, base + i);
          access.put({ size: blob.size, time: i }, base + i);
        }
        access.put({ count: 4096, bytes: 4096 * blob.size }, 'total');
      };
      open.onsuccess = () => {
        open.result.close();
        resolve();
      };
      open.onerror = () => reject(open.error);
    });
    const { Book, configure, thumb, coverUsage } = await import('/library.js');
    configure({ coverMB: 4096 });
    await thumb(base + '0');
    await thumb(base + '4096');
    const data = sprite(300);
    window.reply = () => data;
    await new Book({ ...item, previews: [{ page: 1, url: 'https://e-hentai.org/s/abcdefghij/123-1' }] }).load(
      1
    );
    return [await coverUsage(), calls.map((m) => m.op)];
  });
  assert.deepEqual(usage, [{ count: 4097, bytes: 4097 * 12 }, ['thumb', 'download', 'chunk']]);
  await tab.reload();
  const result = await tab.evaluate(async () => {
    const { Book } = await import('/library.js');
    const book = new Book({
      ...item,
      previews: [{ page: 1, url: 'https://e-hentai.org/s/abcdefghij/123-1', thumb: base + '1' }],
    });
    window.reply = () => sprite(300);
    const image = await createImageBitmap(await book.preview(1));
    return [image.width, image.height, calls.map((m) => m.op)];
  });
  assert.deepEqual(result, [240, 240, ['chunk']]);
});
