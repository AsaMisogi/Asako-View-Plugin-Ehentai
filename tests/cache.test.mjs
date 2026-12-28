// 使用实际 IndexedDB / Blob 和人工构造的宿主回复。所有 URL 均被拦截，不接触真实站点。
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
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
    if (['/library.js', '/site.js', '/i18n.js'].includes(pathname))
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

test('语言只影响缺省标题和本机选址，不改作品原名或站点请求', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { setLanguage } = await import('/i18n.js');
    const { invoke, titleOf } = await import('/library.js');
    const titles = [];
    for (const language of ['en', 'ja', 'zh']) {
      setLanguage(language);
      titles.push([titleOf(item), titleOf({ ...item, title: '山と旅 {0}' })]);
      for (const op of ['chooseBookDir', 'chooseDownloadDir', 'prepareBook']) await invoke({ op });
      await invoke({ op: 'text', url: 'https://e-hentai.org/' });
    }
    return [titles, calls.map(m => m.language ?? null)];
  });
  assert.deepEqual(result, [
    [['Gallery 123', '山と旅 {0}'], ['ギャラリー 123', '山と旅 {0}'], ['画廊 123', '山と旅 {0}']],
    ['en', 'en', 'en', null, 'ja', 'ja', 'ja', null, 'zh', 'zh', 'zh', null],
  ]);
});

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

test('边下边读共用同一次选址，等待绑定后才查盘；旧任务续传不会挪到新目录', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, Downloads, record, patchBook } = await import('/library.js');
    const gate = Promise.withResolvers(),
      started = Promise.withResolvers(),
      done = Promise.withResolvers();
    window.reply = async (m) => {
      if (m.op === 'prepareBook') {
        if (m.legacy) return { custom: false, path: 'private' };
        started.resolve();
        await gate.promise;
        return { custom: true, path: 'external' };
      }
      if (m.op === 'scan') return [1, 2, 3];
      if (m.op === 'chunk') return sample;
      throw Error('预期只读本地');
    };
    const tasks = new Downloads(() => {
      if (!tasks.active && !tasks.queue.length) done.resolve();
    });
    tasks.add(item);
    await started.promise;
    const book = new Book(item);
    const loaded = book.load(1);
    // 让阅读器在模拟的系统目录操作期间进入调用，确保没有抢先读写私有内容。
    await new Promise((resolve) => setTimeout(resolve, 15));
    const before = calls.map((m) => m.op);
    gate.resolve();
    const blob = await loaded;
    await done.promise;
    const storage = record(item).job.storage;
    patchBook(item, { job: { since: 1, original: false, done: 2 } });
    await book.prepare();
    return [
      before,
      calls.filter((m) => m.op === 'prepareBook').map((m) => m.legacy),
      blob.size,
      storage,
      record(item).job.storage,
    ];
  });
  assert.deepEqual(result, [['prepareBook'], [false, true], 12, 'external', 'private']);
});

test('旧窗口读到外部目录标记后改用分块；移动硬盘接回时点重试只读盘，不重新下载', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    window.ready = Promise.resolve({ capabilities: { read_asset: true } });
    window.asako.readAsset = () => {
      throw Error('外部目录不能使用私有资源通道');
    };
    const { Book, patchBook } = await import('/library.js');
    patchBook(item, { job: { since: 1, done: 3, original: false } });
    const b = new Book(item);
    let connected = false;
    window.reply = (m) => {
      if (m.op === 'asset') return { external: true };
      if (m.op === 'chunk') {
        if (!connected) throw Error('请接回移动硬盘');
        return sample;
      }
      throw Error('不允许发出其他请求');
    };
    const error = await b.load(1).catch((e) => e.message);
    connected = true;
    const restored = await b.load(1, { retry: true });
    return [error, await restored.text(), calls.map((m) => m.op)];
  });
  assert.deepEqual(result, ['请接回移动硬盘', 'GIF89a012345', ['asset', 'chunk', 'asset', 'chunk']]);
});

test('直存端到端：下载队列 → 真实宿主 → 重启插件 → 从自选目录读取改动后的书页和原生图集', async (t) => {
  // 每个请求启动独立的宿主进程，避免内存对象令“重启仍指向同一书目”的断言假通过。
  // 仅替换站点响应；创建目录、移动旧缓存、查盘、分块读取、原生图集都走实际代码。
  const dir = mkdtempSync(resolve('.work/books-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'private');
  const library = join(dir, '纸上旅行');
  mkdirSync(library);
  const cached = join(root, 'pages', 'eh-123-abcdef1234', 'normal');
  mkdirSync(cached, { recursive: true });
  writeFileSync(join(root, 'download-dir.txt'), library);
  writeFileSync(join(cached, '1.gif'), 'GIF89a123456');
  const script = join(dir, 'test.rhai');
  writeFileSync(
    script,
    readFileSync('main.rhai', 'utf8')
      .replaceAll('https_request(', 'fake_request(')
      .replaceAll('https_download(', 'fake_download(') +
      '\n' +
      readFileSync('tests/native-fixture.rhai', 'utf8') +
      '\nfn test_folder() { ' +
      JSON.stringify(root) +
      ' }\n'
  );
  const tab = await mount(t);
  const actions = [];
  await tab.exposeFunction('runNative', (message) => {
    const out = JSON.parse(
      execFileSync('.work/host/target/debug/host.exe', [script, root, 'handle'], {
        input: JSON.stringify(message) + '\n',
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 4 << 20,
      })
    );
    if (out.error) throw Error(out.error);
    actions.push(...out.filter((a) => a.local));
    return out.at(-1).data;
  });
  const result = await tab.evaluate(async () => {
    const { Downloads, record } = await import('/library.js');
    window.reply = (m) => runNative(m);
    const data = {
      ...item,
      title: '沿海铁路',
      previews: [1, 2, 3].map((page) => ({
        page,
        url: 'https://e-hentai.org/s/abcdef1234/123-' + page,
      })),
    };
    const { promise, resolve } = Promise.withResolvers();
    const tasks = new Downloads(() => {
      if (!tasks.active && !tasks.queue.length) resolve();
    });
    tasks.add(data);
    await promise;
    return [
      record(item).job,
      calls
        .filter((m) => m.op === 'download')
        .map((m) => m.page)
        .sort(),
    ];
  });
  assert.equal(result[0].error, null, result[0].error || '');
  assert.equal(result[0].storage, 'external');
  assert.equal(result[0].done, 3);
  assert.deepEqual(result[1], [2, 3]);
  const images = (path) =>
    readdirSync(path, { recursive: true })
      .filter((n) => /\.(jpg|png|webp|gif)$/i.test(n))
      .sort();
  assert.deepEqual(images(root), []);
  const files = images(library).map((n) => join(library, n));
  assert.equal(files.length, 3);
  assert.equal(readFileSync(files[0], 'utf8'), 'GIF89a123456');
  // 改默认路径，且只在外部书目里更换第二页。读取到的必须是新内容，而非私有副本。
  writeFileSync(join(root, 'download-dir.txt'), '');
  writeFileSync(files[1], 'GIF89a' + 'x'.repeat(1048576) + 'L');
  await tab.reload();
  const readback = await tab.evaluate(async () => {
    window.reply = (m) => runNative(m);
    window.ready = Promise.resolve({ capabilities: { read_asset: true } });
    window.asako.readAsset = () => {
      throw Error('不能为外部图片复制私有文件');
    };
    const { Book, record, clearCache } = await import('/library.js');
    const book = new Book(record(item).item);
    await clearCache();
    const blob = await book.load(2);
    await book.native(2);
    return [blob.size, await blob.slice(-1).text(), calls.map((m) => m.op)];
  });
  assert.deepEqual(readback, [1048583, 'L', ['clear', 'chunk', 'chunk', 'gallery']]);
  assert.deepEqual(
    actions.map((a) => a.page),
    [2]
  );
  assert.deepEqual(
    actions[0].local.map((f) => readFileSync(f).length),
    [12, 1048583, 12]
  );
  assert.ok(actions[0].local.every((f) => f.includes(library)));
  assert.deepEqual(images(root), []);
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
      if (m.op === 'prepareBook') return { custom: true, path: 'D:\\测试' };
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

test('实验 A：五路慢封面不释放，预读原地提级和共享目录提级立即占用保留槽', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, api, invoke, wake } = await import('/library.js');
    const hold = Promise.withResolvers();
    window.reply = (m) => {
      if (m.op === 'thumb') return hold.promise;
      if (m.op === 'chunk') return sample;
      if (m.url.includes('/g/'))
        return '<h1 id="gn">春</h1><p class="gpc">Showing 1 of 3 images</p><div id="gdt"><a href="/s/abcdef0123/123-1"></a></div>';
      return '<table class="itg"><tr><td><a href="/g/123/abcdef1234/">春</a></td></tr></table>';
    };
    const covers = Array.from({ length: 5 }, () => invoke({ op: 'thumb' }, { priority: 4 }));
    let rank = 3;
    const book = new Book(item);
    const page = book.load(1, { prefetch: true, priority: () => rank });
    const background = book.resolve(1, undefined, 4);
    const list = api('eh', 4).list();
    await new Promise((ok) => setTimeout(ok, 0));
    const before = calls.map((m) => m.op);
    rank = 0;
    wake();
    const instant = calls.at(-1).op;
    const detail = api('eh').detail(item, 0, undefined, 0);
    const foreground = api('eh').list({}, undefined, 1);
    await new Promise((ok) => setTimeout(ok, 0));
    const promoted = calls.slice(5).map((m) => m.op);
    hold.resolve();
    await Promise.all([...covers, page, list, background, detail, foreground]);
    return [before, instant, promoted, calls.length];
  });
  assert.deepEqual(result, [Array(5).fill('thumb'), 'chunk', ['chunk', 'text', 'text'], 8]);
});

test('实验 B：busy 等待先释放普通槽和唯一二进制槽，取消立即清定时器，登录不重发', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { invoke } = await import('/library.js');
    const hold = Promise.withResolvers(),
      asleep = Promise.withResolvers();
    const blocks = [],
      timers = new Map(),
      reads = [];
    // 不让重试闹钟自己到时：只有真正归还了槽，后来的任务才可能进入宿主。
    const clock = window.setTimeout;
    window.setTimeout = (fn, ms) => {
      timers.set(ms, fn);
      if (ms === 150) asleep.resolve();
      return ms;
    };
    window.clearTimeout = (ms) => timers.delete(ms);
    window.reply = (m) => {
      if (m.op === 'hold') return hold.promise;
      throw Error('busy');
    };
    asako.readAsset = async (id) => {
      reads.push(id);
      if (id === 1) throw Error('busy');
      return 2;
    };
    for (let i = 0; i < 6; ++i) blocks.push(invoke({ op: 'hold' }));
    const ctl = new AbortController();
    let cancelled;
    const first = invoke({ op: 'readAsset', id: 1 }, { signal: ctl.signal }).catch(
      (e) => (cancelled = e.name)
    );
    const second = invoke({ op: 'readAsset', id: 2 });
    await asleep.promise;
    const immediate = [...reads];
    ctl.abort();
    await new Promise((ok) => clock(ok, 0));
    const aborted = [cancelled, timers.size];
    hold.resolve();
    for (const fn of timers.values()) fn();
    await Promise.all([...blocks, first, second]);
    const delays = [];
    window.setTimeout = (fn, ms) => {
      delays.push(ms);
      queueMicrotask(fn);
    };
    for (const op of ['login', 'web_login', 'status']) await invoke({ op }).catch((e) => e.message);
    return [immediate, aborted, delays, calls.slice(6).map((m) => m.op)];
  });
  assert.deepEqual(result, [
    [1, 2],
    ['AbortError', 0],
    [150, 300, 450, 600],
    ['login', 'web_login', ...Array(5).fill('status')],
  ]);
});

test('远距 stage 只写盘，目录排队期间 load 立即接管，离线扫描缺页也不联网', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, invoke, patchBook, pageUsage } = await import('/library.js');
    const gate = Promise.withResolvers(),
      downloading = Promise.withResolvers();
    const book = new Book(item);
    // 以真实的目录调用作为排队屏障，不靠固定睡眠猜测 IDB 是否完成。
    const queued = Promise.withResolvers();
    const detail = book.service.detail.bind(book.service);
    book.service.detail = (...args) => {
      const result = detail(...args);
      queued.resolve();
      return result;
    };
    window.reply = async (m, { onProgress }) => {
      if (m.op === 'thumb') return gate.promise;
      if (m.op === 'text')
        return (
          '<h1 id="gn">春</h1><p class="gpc">Showing 3 of 3 images</p><div id="gdt">' +
          [1, 2, 3].map((n) => '<a href="/s/abcdef0123/123-' + n + '"></a>').join('') +
          '</div>'
        );
      if (m.op === 'scan') return [1, 2];
      if (m.op === 'download') {
        onProgress({ received: 6, total: 12 });
        if (m.page === 1) await downloading.promise;
        return { size: 12 };
      }
      if (m.op === 'chunk') return sample;
      throw Error('意外操作 ' + m.op);
    };
    const slow = Array.from({ length: 5 }, () => invoke({ op: 'thumb' }, { priority: 4 }));
    const events = [];
    const staged = book.stage(1);
    await queued.promise;
    const before = calls.length;
    const current = new Book(item).load(1, { onProgress: (p) => events.push(p.received) });
    await new Promise((ok) => setTimeout(ok, 0));
    const during = calls.slice(5).map((m) => m.op);
    gate.resolve();
    downloading.resolve();
    await Promise.all([...slow, current, staged]);
    const read = calls.slice(5).map((m) => m.op);
    const ready = [await book.stage(1), await book.stage(2), await book.stage(2)];
    const usage = await pageUsage();
    patchBook(item, { job: { original: false, done: 3, storage: 'external' } });
    const offline = await Promise.all([book.stage(2), book.stage(3)]);
    return [before, during, read, events, ready, usage, offline, calls.slice(8).map((m) => m.op)];
  });
  assert.deepEqual(result, [
    5,
    ['text', 'download'],
    ['text', 'download', 'chunk'],
    [6],
    [true, true, true],
    { count: 2, bytes: 24 },
    [true, false],
    ['download', 'scan', 'scan'],
  ]);
});

test('显式 retry 不加入旧 local，旧图晚到不能覆盖换线后的热页和大小', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { Book, pageUsage } = await import('/library.js');
    const old = Promise.withResolvers(),
      began = Promise.withResolvers();
    let reads = 0;
    const book = new Book(item);
    window.reply = (m) => {
      if (m.op === 'chunk' && !reads++) {
        began.resolve();
        return old.promise;
      }
      return sample;
    };
    const first = book.load(1);
    await began.promise;
    // 换线使用另一 Book，与旧任务共享相同的缓存键。
    const next = new Book({ ...item, previews: [{ page: 1, url: '1' }] }).load(1, { retry: true });
    const now = await Promise.race([
      next.then((b) => b.text()),
      new Promise((ok) => setTimeout(() => ok('被旧读阻塞'), 500)),
    ]);
    old.resolve({ base64: btoa('bad'), size: 3 });
    await first;
    return [now, await (await book.load(1)).text(), await pageUsage(), calls.map((m) => m.op)];
  });
  assert.deepEqual(result, [
    'GIF89a012345',
    'GIF89a012345',
    { count: 1, bytes: 12 },
    ['chunk', 'download', 'chunk'],
  ]);
});

test('跨窗保存仅合并磁盘最新偏好，另一窗口的站点不回灌', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const a = await import('/library.js');
    const b = await import('/library.js?other');
    b.configure({ site: 'ex', size: 205, rtl: true });
    a.configure({ gap: 12 });
    const saved = a.get('prefs');
    return [a.prefs.site, a.prefs.size, b.prefs.site, saved.site, saved.gap, saved.size, saved.rtl];
  });
  assert.deepEqual(result, ['eh', 174, 'ex', 'ex', 12, 205, true]);
});

test('封面热命中合并为一次写事务，坏拼图失效扣减总量、清除各格且不影响相似 URL', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    const { thumb, previewBlob, invalidateCover, coverUsage } = await import('/library.js');
    const url = base + 'sprite',
      other = url + '2';
    const cell = { thumb: url, offset: -4, width: 4, height: 4 };
    window.reply = () => sprite();
    const first = await previewBlob(cell);
    const kept = await previewBlob({ ...cell, thumb: other });
    const before = await coverUsage();
    let writes = 0;
    const start = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite') ++writes;
      return start.apply(this, args);
    };
    for (let i = 0; i < 20; ++i) await thumb(i % 2 ? url : other);
    const immediate = writes;
    await new Promise((ok) => setTimeout(ok, 460));
    const later = writes;
    await thumb(url);
    await invalidateCover(url);
    await invalidateCover(url);
    const after = await coverUsage();
    const fresh = await previewBlob(cell);
    return [
      immediate,
      later,
      before.count,
      after.count,
      after.bytes * 2 === before.bytes,
      first !== fresh,
      kept === (await previewBlob({ ...cell, thumb: other })),
      calls.length,
      await coverUsage().then((r) => r.count),
    ];
  });
  assert.deepEqual(result, [0, 1, 2, 1, true, true, true, 3, 2]);
});

test('私有磁盘：stage 不走 readAsset，下载中途同栈交接后只登记、回读和释放一次', async (t) => {
  const tab = await mount(t);
  const result = await tab.evaluate(async () => {
    window.ready = Promise.resolve({ capabilities: { read_asset: true } });
    let chunks = 0;
    asako.readAsset = async () => {
      ++chunks;
      return new TextEncoder().encode(atob(sample.base64));
    };
    const { Book, pageUsage } = await import('/library.js');
    const book = new Book({
      ...item,
      previews: [
        { page: 1, url: '1' },
        { page: 2, url: '2' },
      ],
    });
    const started = Promise.withResolvers(),
      gate = Promise.withResolvers();
    window.reply = async (m, { signal, onProgress }) => {
      if (m.op === 'download') {
        onProgress({ received: 5, total: 12 });
        if (m.page === 2) {
          started.resolve();
          await gate.promise;
          signal.throwIfAborted();
        }
        return { size: 12 };
      }
      if (m.op === 'asset') return { id: m.page, size: 12, mime: sample.mime };
      if (m.op !== 'release') throw Error('不应触发 ' + m.op);
    };
    await book.stage(1);
    await book.stage(1);
    const cold = [chunks, calls.map((m) => m.op)];
    const ctl = new AbortController(),
      progress = [];
    const distant = book.stage(2, { signal: ctl.signal }).catch((e) => e.name);
    await started.promise;
    const near = book.load(2, { onProgress: (p) => progress.push(p.received) });
    ctl.abort();
    gate.resolve();
    return [
      cold,
      await distant,
      await (await near).text(),
      progress,
      chunks,
      calls.slice(3).map((m) => m.op),
      await pageUsage(),
    ];
  });
  assert.deepEqual(result, [
    [0, ['download', 'asset', 'release']],
    'AbortError',
    'GIF89a012345',
    [5],
    1,
    ['download', 'asset', 'release'],
    { count: 2, bytes: 24 },
  ]);
});
