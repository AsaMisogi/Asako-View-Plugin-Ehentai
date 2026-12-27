import { Site } from './site.js';

// 每本书独立存放，阅读时只更新当前记录。不把登录信息、详情原文或图片直链放入书架。
const namespace = 'shiori.1.';
export function get(key, fallback) {
  const s = localStorage.getItem(namespace + key);
  if (s === null) return fallback;
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}
export function put(key, value) {
  if (value == null) localStorage.removeItem(namespace + key);
  else localStorage.setItem(namespace + key, JSON.stringify(value));
}
export const prefs = {
  site: 'eh',
  view: 'grid',
  size: 174,
  original: false,
  nativeSize: 10,
  start: 'home',
  layout: 'single',
  rtl: false,
  fit: 'contain',
  paper: 'dark',
  preload: 2,
  soloCover: true,
  gap: 0,
  history: true,
  hidden: false,
  japanese: false,
  proxy: '',
  exclude: 0,
  block: '',
  suggest: true,
  cacheMB: 1024,
  ...get('prefs', {}),
};
export function configure(patch) {
  Object.assign(prefs, get('prefs', {}), patch);
  put('prefs', prefs);
}
export const keyOf = (b) => [b.site, b.gid, b.token].join('-');
export const record = (b) => get('b.' + keyOf(b), {});
export const titleOf = (b) => (prefs.japanese && b.titleJpn) || b.title || '画廊 ' + b.gid;
export function summary(b) {
  const { site, gid, token, title, titleJpn, pages, category, rating, posted, language, cover, uploader, tags } =
    b;
  return {
    site,
    gid,
    token,
    title,
    titleJpn,
    pages,
    category,
    rating,
    posted,
    language,
    cover,
    uploader,
    tags: tags?.slice(0, 16),
  };
}
export function patchBook(b, patch) {
  const r = record(b);
  const next = { ...r, item: { ...r.item, ...summary(b) }, ...patch };
  if (!next.shelf && !next.job && !next.seen && !next.marks?.length) put('b.' + keyOf(b), null);
  else put('b.' + keyOf(b), next);
  return next;
}
export const allBooks = () =>
  Object.keys(localStorage)
    .filter((k) => k.startsWith(namespace + 'b.'))
    .map((k) => get(k.slice(namespace.length)))
    .filter((b) => b?.item);
export function remember(b, page) {
  if (!prefs.history) return;
  const fresh = !record(b).seen;
  patchBook(b, { page, seen: Date.now() });
  if (fresh)
    for (const old of allBooks()
      .filter((r) => r.seen)
      .sort((a, b) => b.seen - a.seen)
      .slice(300))
      patchBook(old.item, { page: null, seen: null });
}
export function toggleMark(b, page) {
  const pages = new Set(record(b).marks);
  if (pages.has(page)) pages.delete(page);
  else pages.add(page);
  patchBook(b, { marks: [...pages].sort((a, b) => a - b) });
  return pages.has(page);
}

// SDK 只准前台调用且有 8 个在途名额。小队列留出操作余量，封面让位于翻页和导航。
// 隐藏时不启动新请求，切回后继续排队项；不会重发已经送达服务端的 POST。
let manualCookie = '',
  running = 0,
  member = '',
  session = new AbortController();
// 账号与标签页生命周期分离。切换时终止旧队列，写操作还交由脚本核对会员号。
export function sessionCookie(value, id = '') {
  session.abort();
  session = new AbortController();
  manualCookie = value;
  member = id;
}
export const isManual = () => !!manualCookie;
const waiting = [];
// 每个 WebView 只有一个二进制读取槽。按块调度而不是锁住整本：
// 翻页时当前页可排到预读页前面，图片下载和普通请求仍然可以并发。
let readingAsset = false;
function drain() {
  while (window.asako.active && running < 5 && waiting.length) {
    const index = readingAsset ? waiting.findIndex((job) => !job.binary) : 0;
    if (index < 0) return;
    const [job] = waiting.splice(index, 1);
    if (job.binary) readingAsset = true;
    job.signal?.removeEventListener('abort', job.drop);
    ++running;
    job
      .run()
      .then(job.resolve, job.reject)
      .finally(() => {
        --running;
        if (job.binary) readingAsset = false;
        drain();
      });
  }
}
window.addEventListener('asako:active', drain);
export function invoke(msg, { signal, priority = 1, onProgress, timeoutMs } = {}) {
  const authenticated = ['text', 'gallery', 'download'].includes(msg.op);
  if (authenticated) signal = signal ? AbortSignal.any([session.signal, signal]) : session.signal;
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const job = {
      signal,
      priority,
      binary: msg.op === 'readAsset',
      resolve,
      reject,
      run: async () => {
        const req = { ...msg };
        if (authenticated) req.member = member;
        if (msg.op === 'evict') req.items = msg.items.filter((x) => !get('b.' + x.prefix)?.job);
        if (prefs.proxy) req.proxy = prefs.proxy;
        if (manualCookie && (authenticated || msg.op === 'status') && msg.cookie == null)
          req.cookie = manualCookie;
        for (let attempt = 0; ; attempt++) {
          try {
            if (msg.op === 'readAsset') {
              return await window.asako.readAsset(msg.id, { offset: msg.offset, length: msg.length, signal });
            }
            return await window.asako.invoke(req, {
              // 登记已经发出时仍接收编号，由 load 的 finally 释放；取消令牌仍能移除排队项。
              signal: msg.op === 'asset' ? undefined : signal,
              onProgress,
              timeoutMs: timeoutMs ?? (['thumb', 'download'].includes(msg.op) ? 160000 : 65000),
            });
          } catch (e) {
            // 切走时宿主可能仍在清理已取消的任务。busy 发生在脚本执行前，才可安全重排。
            // 登录事务可能在另一标签中进行。不得延迟重开窗口，也不重发密码。
            if (['web_login', 'login'].includes(msg.op) || e.message !== 'busy' || attempt >= 4) throw e;
            await new Promise((ok) => setTimeout(ok, 150 * (attempt + 1)));
          }
        }
      },
    };
    job.drop = () => {
      waiting.splice(waiting.indexOf(job), 1);
      reject(signal.reason);
    };
    signal?.addEventListener('abort', job.drop, { once: true });
    waiting.push(job);
    waiting.sort((a, b) => a.priority - b.priority);
    drain();
  });
}
export const api = (site) => new Site(site, (msg, signal) => invoke(msg, { signal }));

// 封面由 Rhai 获取，WebView 只接收图片数据。缓存以来源地址区分，限约 320 项。
// 数据库不可用时仍能看书，网络故障则由调用者显示空封面，不把失败写入缓存。
let db;
async function covers() {
  return (db ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('shiori-thumbs', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('cache').createIndex('time', 'time');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  }));
}
function value(q) {
  return new Promise((resolve, reject) => {
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}
async function storeCover(url, blob) {
  const store = (await covers()).transaction('cache', 'readwrite').objectStore('cache');
  store.put({ time: Date.now(), blob }, url);
  if ((await value(store.count())) > 320) {
    const keys = await value(store.index('time').getAllKeys(null, 32));
    for (const key of keys) store.delete(key);
  }
}
export async function clearCovers() {
  put('lru', null);
  await value((await covers()).transaction('cache', 'readwrite').objectStore('cache').clear());
}

// 在线看过的页按最近使用时间淘汰，单独下载的作品（包括暂停的任务）不参与。
// 仅在完整读回后更新索引，不在分块传输时逐块写存储。清理工作放到低优先级。
let pruning = false;
export function cachedMB() {
  return Math.ceil(get('lru', []).reduce((sum, x) => sum + x.size, 0) / 1048576);
}
export function untrack(item) {
  const prefix = keyOf(item);
  put(
    'lru',
    get('lru', []).filter((v) => v.prefix !== prefix)
  );
}
function track(item, id, page, size) {
  if (record(item).job) return;
  const entries = get('lru', []).filter(
    (x) => x.prefix !== id.prefix || x.page !== page || x.original !== id.original
  );
  entries.unshift({ ...id, page, size });
  put('lru', entries);
  trimCache();
}
export async function trimCache() {
  if (pruning || cachedMB() <= prefs.cacheMB) return;
  pruning = true;
  try {
    for (;;) {
      const entries = get('lru', []);
      let size = 0;
      const batch = entries.filter((x) => (size += x.size) > prefs.cacheMB * 1048576).slice(-32);
      if (!batch.length) return;
      const items = batch.filter((x) => !get('b.' + x.prefix)?.job);
      if (items.length) await invoke({ op: 'evict', items }, { priority: 5 });
      const remaining = get('lru', []).filter(
        (x) => !batch.some((v) => v.prefix === x.prefix && v.page === x.page && v.original === x.original)
      );
      put('lru', remaining);
    }
  } catch {
    /* 文件暂时被占用时保留索引，下次读页再试。 */
  } finally {
    pruning = false;
  }
}
function bytes(base64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64);
  const raw = atob(base64);
  const buffer = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buffer[i] = raw.charCodeAt(i);
  return buffer;
}
export async function thumb(url, signal) {
  try {
    const row = await value((await covers()).transaction('cache').objectStore('cache').get(url));
    if (row) return row.blob;
  } catch {
    /* 隐私模式下只使用当前页内存 */
  }
  signal.throwIfAborted();
  const res = await invoke(
    { op: 'thumb', url, nonce: crypto.randomUUID().replaceAll('-', '') },
    { signal, priority: 4 }
  );
  const blob = new Blob([bytes(res.base64)], { type: res.mime || 'image/jpeg' });
  storeCover(url, blob).catch(() => {});
  return blob;
}

// 站点返回的是 /s/ 页面，不是可长期分享的图片地址。缓存目录页索引；
// 翻到下一组或跨页才读后续目录，原生动作和在线阅读复用同一映射。
export class Book {
  constructor(item, original = record(item).job?.original ?? prefs.original) {
    this.item = item;
    this.service = api(item.site);
    this.id = { prefix: keyOf(item), original };
    this.urls = new Map();
    this.pending = new Map();
    this.index(item);
  }
  index(detail) {
    if (!detail.previews?.length) return;
    if (detail.previews[0].page === 1) this.batch = detail.batchLength || detail.previews.length;
    for (const { page, url } of detail.previews) this.urls.set(page, url);
  }
  async resolve(page, signal) {
    signal?.throwIfAborted();
    if (this.urls.has(page)) return this.urls.get(page);
    const p = this.batch ? Math.floor((page - 1) / this.batch) : 0;
    // 共享同一目录的请求。前一订阅若已取消，新订阅要能立即重试。
    const old = this.pending.get(p);
    if (!old || old.signal?.aborted) {
      const op = { signal };
      op.promise = this.service
        .detail(this.item, p, signal)
        .then((d) => this.index(d))
        .finally(() => {
          if (this.pending.get(p) === op) this.pending.delete(p);
        });
      this.pending.set(p, op);
    }
    try {
      await this.pending.get(p).promise;
    } catch (e) {
      if (e.name === 'AbortError' && !signal?.aborted) return this.resolve(page, signal);
      throw e;
    }
    if (!p && page > this.batch) return this.resolve(page, signal);
    if (!this.urls.has(page)) throw Error('第 ' + page + ' 页的地址找不到，请重新载入画廊。');
    return this.urls.get(page);
  }
  scan(signal) {
    return invoke({ op: 'scan', ...this.id }, { signal });
  }
  async download(page, signal, retry = false, priority = 2, onProgress) {
    const url = await this.resolve(page, signal);
    return invoke({ op: 'download', ...this.id, page, url, retry }, { signal, priority, onProgress });
  }
  async load(page, { signal, retry = false, prefetch = false } = {}) {
    const priority = prefetch ? 3 : 0;
    // 只有 init 提供能力列表，后续的 context 只有主题等变动，不可据此关闭高速通道。
    const shared = (await window.ready)?.capabilities?.read_asset === true &&
      typeof window.asako.readAsset === 'function';
    const chunk = (offset) => invoke({ op: 'chunk', ...this.id, page, offset }, { signal, priority });
    const open = () => shared ? invoke({ op: 'asset', ...this.id, page }, { signal, priority }) : chunk(0);
    let data = retry ? null : await open();
    if (!data) {
      await this.download(page, signal, retry, priority);
      data = await open();
    }
    if (!data) throw Error('未读到图片，请重试。');
    const { mime, size, id } = data;
    const parts = [];
    try {
      for (let offset = 0; offset < size;) {
        signal?.throwIfAborted();
        const length = Math.min(1048576, size - offset);
        const part = shared
          ? await invoke({ op: 'readAsset', id, offset, length }, { signal, priority })
          : bytes(data.base64);
        if (data.size !== size || part.byteLength !== length) throw Error('缓存不完整，请重新下载。');
        parts.push(part);
        offset += length;
        if (!shared && offset < size) data = await chunk(offset);
      }
    } finally {
      // 停止阅读也要释放；不让释放请求跟着已取消的翻页请求一起撤销。
      if (shared) invoke({ op: 'release', id }, { priority: 1 }).catch(() => {});
    }
    track(this.item, this.id, page, size);
    return new Blob(parts, { type: mime });
  }
  async native(page, signal, span = prefs.nativeSize, galleryId) {
    const have = new Set(await this.scan(signal));
    const pages = this.item.pages;
    const full = have.size === pages && [...have].every((p) => p <= pages);
    const dynamic = !full && span === 'all';
    const whole = full || dynamic;
    const start = whole ? 1 : page;
    const count = whole ? pages : Math.min(Number(span), pages - start + 1);
    const range = whole ? '' : ' · ' + start + '–' + (start + count - 1) + ' / ' + pages;
    const title =
      [
        ...titleOf(this.item)
          .replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
          .trim(),
      ]
        .slice(0, 214)
        .join('') + range;
    const gallery = { op: 'gallery', ...this.id, start, count, page, title };
    if (galleryId) gallery.gallery_id = galleryId;
    if (dynamic) {
      // 只交已读目录里的 /s/ 页键，不提前拉后续目录或临时图片地址。
      if (!this.batch) this.index(await this.service.detail(this.item, 0, signal));
      const index = {};
      for (const [n, url] of this.urls) index[n] = url.split('/s/')[1].split('/')[0];
      return invoke({ ...gallery, dynamic: true, batch: this.batch, index }, { signal });
    }
    const urls = [];
    if (!full)
      for (let p = start; p < start + count; p++) urls.push(have.has(p) ? '' : await this.resolve(p, signal));
    return invoke({ ...gallery, urls }, { signal, timeoutMs: 10000 + count * 31000 });
  }
}

// 同一时间只下载一本，每张完成才记账。停止 / 断网 / 重启后先扫描磁盘再补缺页。
// queued 只代表这个标签的内存队列；从未把未完成的任务伪装成已经离线。
export class Downloads {
  queue = [];
  active = null;
  constructor(changed) {
    this.changed = changed;
  }
  includes(b) {
    return this.active?.key === keyOf(b) || this.queue.some((v) => keyOf(v) === keyOf(b));
  }
  add(b, first = false) {
    if (this.includes(b)) return;
    const job = record(b).job || { since: Date.now(), original: prefs.original, done: 0 };
    patchBook(b, { job: { ...job, error: null } });
    untrack(b);
    this.queue[first ? 'unshift' : 'push'](b);
    this.changed(b);
    this.run();
  }
  pause(b) {
    this.queue = this.queue.filter((item) => keyOf(item) !== keyOf(b));
    if (this.active?.key === keyOf(b)) this.active.control.abort();
    this.changed(b);
  }
  pauseAll() {
    this.queue.length = 0;
    this.active?.control.abort();
  }
  async run() {
    if (this.active || !this.queue.length) return;
    const item = this.queue.shift(),
      book = new Book(item);
    const task = (this.active = { key: keyOf(item), control: new AbortController() });
    const signal = task.control.signal;
    const update = (patch) => {
      signal.throwIfAborted();
      const job = record(item).job;
      if (!job) throw new DOMException('任务已删除', 'AbortError');
      patchBook(item, { job: { ...job, ...patch } });
      this.changed(item);
    };
    try {
      const cached = new Set(await book.scan(signal));
      let done = cached.size;
      update({ done });
      for (let p = 1; p <= item.pages; p++) {
        if (cached.has(p)) continue;
        await book.download(p, signal, false, 2, ({ received, total }) => {
          task.progress = { received, total };
          this.changed(item, true);
        });
        task.progress = null;
        update({ done: ++done });
        // 给前台翻页让出连接，也避免对源站形成突发请求。
        if (done < item.pages) await new Promise((ok) => setTimeout(ok, 350));
      }
    } catch (e) {
      if (!signal.aborted && e.name !== 'AbortError') update({ error: e.message });
    } finally {
      this.active = null;
      this.changed(item);
      this.run();
    }
  }
}
