import { Site, feedURL } from './site.js';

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
  coverMB: 64,
  ...get('prefs', {}),
};
export function configure(patch) {
  Object.assign(prefs, get('prefs', {}), patch);
  put('prefs', prefs);
}
export const keyOf = (b) => [b.site, b.gid, b.token].join('-');
// 仅持久化不含查询串的封面，避免把临时签名参数写入书架或索引。
const persistent = (url) => !/[?#]/.test(url);
export const record = (b) => get('b.' + keyOf(b), {});
export const titleOf = (b) => (prefs.japanese && b.titleJpn) || b.title || '画廊 ' + b.gid;
export function summary(b) {
  const {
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
    tags,
  } = b;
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
  if (!persistent(next.item.cover)) delete next.item.cover;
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
  invalidateCatalog();
  hotPages.clear();
  hotCovers.clear();
}
export const isManual = () => !!manualCookie;
// 只有启动消息携带完整能力列表，后续换主题的 context 不一定带这些标记。
let captureSession = false;
window.ready?.then((ctx) => (captureSession = ctx?.capabilities?.capture_session === true));
export const supportsFavoriteSession = () => captureSession && !isManual();
const mutation = (msg) =>
  msg.op === 'text' &&
  (msg.form ||
    (msg.json && !['tagsuggest', 'gdata'].includes(msg.json.method)) ||
    msg.url.includes('?inline_set='));

// 相同的读请求（含下载任务和阅读器共用的一页）合并；每个调用者单独取消。
// 最后一个订阅者退出才中止底层任务。预读变成当前页时，排队项也跟着提级。
const pending = new Map();
const rank = (priority) => priority.rank ?? priority;
function share(key, signal, start, priority = 1, onProgress) {
  signal = signal ? AbortSignal.any([session.signal, signal]) : session.signal;
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let task = pending.get(key);
    if (!task || task.control.signal.aborted) {
      const control = new AbortController();
      const clients = new Set();
      task = {
        control,
        clients,
        get rank() {
          let best = 5;
          for (const client of clients) best = Math.min(best, rank(client.priority));
          return best;
        },
        progress(data) {
          for (const client of clients) client.onProgress?.(data);
        },
      };
      pending.set(key, task);
      task.promise = Promise.resolve()
        .then(() => {
          control.signal.throwIfAborted();
          return start(control.signal, task);
        })
        .finally(() => {
          if (pending.get(key) === task) pending.delete(key);
        });
    }
    const client = { priority, onProgress };
    task.clients.add(client);
    const leave = () => {
      task.clients.delete(client);
      if (!task.clients.size) task.control.abort();
      reject(signal.reason);
    };
    signal.addEventListener('abort', leave, { once: true });
    task.promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', leave));
    if (task.clients.size > 1 && waiting.length) drain();
  });
}

const waiting = [];
// 每个 WebView 只有一个二进制读取槽。按块调度而不是锁住整本：
// 翻页时当前页可排到预读页前面，图片下载和普通请求仍然可以并发。
let readingAsset = false;
function drain() {
  waiting.sort((a, b) => rank(a.priority) - rank(b.priority));
  while (window.asako.active && running < 7 && waiting.length) {
    const index = readingAsset ? waiting.findIndex((job) => !job.binary) : 0;
    if (index < 0) return;
    // 保持原有 5 路封面吞吐，额外两路留给当前页、导航和账号操作。
    if (running >= 5 && rank(waiting[index].priority) > 1) return;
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
        if (msg.op === 'text' && msg.url.includes('/favorites.php') && supportsFavoriteSession())
          req.captureSession = true;
        if (prefs.proxy) req.proxy = prefs.proxy;
        if (manualCookie && (authenticated || msg.op === 'status') && msg.cookie == null)
          req.cookie = manualCookie;
        for (let attempt = 0; ; attempt++) {
          try {
            signal?.throwIfAborted();
            // 后台等待期间其他标签可能刚把这本书加入下载，实际发送前再检查。
            if (msg.op === 'evict') req.items = msg.items.filter((x) => !get('b.' + x.prefix)?.job);
            if (msg.op === 'clear') {
              const jobs = allBooks()
                .filter((r) => r.job)
                .map((r) => keyOf(r.item));
              req.keep = [...new Set([...(msg.keep || []), ...jobs])];
            }
            if (msg.op === 'readAsset') {
              return await window.asako.readAsset(msg.id, { offset: msg.offset, length: msg.length, signal });
            }
            const result = await window.asako.invoke(req, {
              // 登记已经发出时仍接收编号，由 load 的 finally 释放；取消令牌仍能移除排队项。
              signal: msg.op === 'asset' ? undefined : signal,
              onProgress,
              timeoutMs: timeoutMs ?? (['thumb', 'download'].includes(msg.op) ? 160000 : 65000),
            });
            if (msg.op === 'remove') {
              forgetPages(msg.prefix);
              removeTracked(msg.prefix);
            }
            if (mutation(msg)) invalidateCatalog();
            return result;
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
    drain();
  });
}

// 只短时记住解析后的列表和详情；HTML、收藏备注、账户信息和写操作不入缓存。
// 返回独立副本，防止 UI 直接修改评分、翻页索引等影响后来的读者。
const catalog = new Map();
let revision = 0;
export function invalidateCatalog() {
  ++revision;
  catalog.clear();
}
async function catalogRead(key, signal, age, read) {
  signal?.throwIfAborted();
  const row = catalog.get(key);
  if (row?.expires > Date.now()) return structuredClone(row.data);
  const version = revision;
  const data = await share('catalog:' + version + ':' + key, signal, async (active) => {
    const result = await read(active);
    active.throwIfAborted();
    if (version === revision) {
      catalog.delete(key);
      catalog.set(key, { expires: Date.now() + age, data: result });
      if (catalog.size > 24) catalog.delete(catalog.keys().next().value);
    }
    return result;
  });
  return structuredClone(data);
}

class CatalogSite extends Site {
  async list(options = {}, signal) {
    const key = this.site + ':' + feedURL(this.site, options).href;
    return catalogRead(key, signal, 30000, (s) => super.list(options, s));
  }
  async detail(item, p = 0, signal) {
    const key = JSON.stringify([this.site, item.gid, item.token, p]);
    const data = await catalogRead(key, signal, 120000, (s) => super.detail(summary(item), p, s));
    return { ...item, ...data };
  }
}
export function api(site) {
  const owner = session;
  return new CatalogSite(site, (msg, signal) => {
    // 即使旧窗口里的操作按钮仍持有服务对象，也不能再用新账号提交表单。
    if (owner !== session && mutation(msg)) throw Error('登录账号已改变，请重新打开页面。');
    return invoke(msg, { signal });
  });
}

// 跨视图只暂留压缩数据，不持有 img、解码位图或 object URL。
const MiB = 1048576;
class BlobCache {
  items = new Map();
  bytes = 0;
  constructor(limit) {
    this.limit = limit;
  }
  delete(key) {
    const blob = this.items.get(key);
    if (blob) this.bytes -= blob.size;
    this.items.delete(key);
  }
  get(key) {
    const blob = this.items.get(key);
    if (blob) {
      this.items.delete(key);
      this.items.set(key, blob);
    }
    return blob;
  }
  set(key, blob) {
    this.delete(key);
    if (blob.size > this.limit) return;
    this.items.set(key, blob);
    this.bytes += blob.size;
    while (this.bytes > this.limit || this.items.size > 256) this.delete(this.items.keys().next().value);
  }
  clear() {
    this.items.clear();
    this.bytes = 0;
  }
}
const hotCovers = new BlobCache(8 * MiB);
const hotPages = new BlobCache(32 * MiB);

// 封面与拼图预览由 Rhai 匿名获取。
// 第二版拆开图片与访问记录，命中时只更新小记录；字节总数与增删在同一事务内提交。
const emptyUsage = () => ({ count: 0, bytes: 0 });
let db;
function covers() {
  return (db ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('shiori-thumbs', 2);
    open.onupgradeneeded = ({ oldVersion }) => {
      const access = open.result.createObjectStore('access');
      access.createIndex('time', 'time');
      if (!oldVersion) {
        open.result.createObjectStore('cache');
        return;
      }
      // 老版至多 320 项，只在升级时统计一次，不重新下载。
      const store = open.transaction.objectStore('cache');
      const total = emptyUsage();
      const scan = store.index('time').openCursor(null, 'prev');
      scan.onsuccess = () => {
        const row = scan.result;
        if (!row) {
          store.deleteIndex('time');
          access.put(total, 'total');
          return;
        }
        const { blob, time } = row.value;
        if (persistent(row.primaryKey) && blob?.size && total.bytes + blob.size <= prefs.coverMB * MiB) {
          access.put({ size: blob.size, time }, row.primaryKey);
          total.count++;
          total.bytes += blob.size;
        } else row.delete();
        row.continue();
      };
    };
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(Error('请先关闭旧版扩展标签页再管理封面缓存。'));
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      database.onversionchange = () => {
        database.close();
        db = undefined;
      };
      if (blocked) db = Promise.resolve(database);
      resolve(database);
    };
  }));
}
function value(q) {
  return new Promise((resolve, reject) => {
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}
function committed(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}
export async function coverUsage() {
  const access = (await covers()).transaction('access').objectStore('access');
  return (await value(access.get('total'))) ?? emptyUsage();
}
async function touchCover(url) {
  const access = (await covers()).transaction('access', 'readwrite').objectStore('access');
  const row = await value(access.get(url));
  if (row) access.put({ ...row, time: Date.now() }, url);
}
async function storeCover(url, blob, signal) {
  const database = await covers();
  signal?.throwIfAborted();
  const tx = database.transaction(['cache', 'access'], 'readwrite');
  const store = tx.objectStore('cache'),
    access = tx.objectStore('access');
  const total = (await value(access.get('total'))) ?? emptyUsage();
  if (blob) {
    const old = await value(access.get(url));
    if (!old) ++total.count;
    total.bytes += blob.size - (old?.size || 0);
    store.put({ blob }, url);
    access.put({ time: Date.now(), size: blob.size }, url);
  }
  const limit = prefs.coverMB * MiB;
  if (total.bytes > limit || total.count > 4096) {
    const oldest = access.index('time').openCursor();
    let row = await value(oldest);
    while (row) {
      store.delete(row.primaryKey);
      row.delete();
      --total.count;
      total.bytes -= row.value.size;
      if (total.bytes <= limit && total.count <= 4096) break;
      row.continue();
      row = await value(oldest);
    }
  }
  access.put(total, 'total');
  await committed(tx);
}
function forgetCovers() {
  for (const [key, task] of pending) if (key.startsWith('thumb:')) task.control.abort();
  hotCovers.clear();
}
export async function clearCovers() {
  forgetCovers();
  const tx = (await covers()).transaction(['cache', 'access'], 'readwrite');
  tx.objectStore('cache').clear();
  tx.objectStore('access').clear();
  await committed(tx);
}

const pageKey = ({ prefix, original }, page) => prefix + ':' + Number(original) + ':' + page;
function forgetPages(prefix) {
  for (const key of hotPages.items.keys()) {
    if (!prefix || key.startsWith(prefix + ':')) hotPages.delete(key);
  }
  for (const [key, task] of pending) {
    const [op, book] = key.split(':', 2);
    if (op !== 'load' && op !== 'download') continue;
    if (prefix ? book === prefix : !get('b.' + book)?.job) task.control.abort();
  }
}
function resetCaches() {
  forgetPages();
  invalidateCatalog();
  forgetCovers();
}
window.addEventListener('storage', (e) => {
  if (e.key === namespace + 'cache-change') resetCaches();
});
export async function clearCache() {
  resetCaches();
  await invoke({ op: 'clear' });
  put('lru', null);
  put('cache-change', crypto.randomUUID());
  await clearCovers();
}

// 在线看过的页按最近使用时间淘汰，单独下载的作品（包括暂停的任务）不参与。
// 下载提交后就登记，避免快翻取消读回时漏掉文件；不在分块传输时逐块写存储。
let pruning;
export function cachedMB() {
  return Math.ceil(get('lru', []).reduce((sum, x) => sum + x.size, 0) / MiB);
}
export const untrack = (item) => removeTracked(keyOf(item));
function removeTracked(prefix) {
  const entries = get('lru', []);
  const rest = entries.filter((v) => v.prefix !== prefix);
  if (entries.length !== rest.length) put('lru', rest);
}
function track(item, id, page, size, fromMemory = false) {
  if (record(item).job) return true;
  const entries = get('lru', []);
  const old = entries.findIndex(
    (x) => x.prefix === id.prefix && x.page === page && x.original === id.original
  );
  // 另一标签可能已淘汰这页或删除了下载。只凭旧 Blob 不能把它重新登记成磁盘文件。
  if (old < 0 && fromMemory) return false;
  if (old === 0 && entries[0].size === size) return true;
  if (old >= 0) entries.splice(old, 1);
  entries.unshift({ ...id, page, size });
  put('lru', entries);
  if (entries.reduce((sum, x) => sum + x.size, 0) > prefs.cacheMB * MiB) trimPages();
  return true;
}
export async function trimCache() {
  await Promise.all([trimPages(), storeCover().catch(() => {})]);
}
function trimPages() {
  return (pruning ??= prune().finally(() => {
    pruning = null;
  }));
}
async function prune() {
  try {
    for (;;) {
      const entries = get('lru', []);
      let size = 0;
      const batch = entries.filter((x) => (size += x.size) > prefs.cacheMB * MiB).slice(-32);
      if (!batch.length) return;
      const items = batch.filter((x) => !get('b.' + x.prefix)?.job);
      if (items.length) await invoke({ op: 'evict', items }, { priority: 5 });
      const removed = new Set(batch.map((x) => pageKey(x, x.page)));
      for (const key of removed) hotPages.delete(key);
      const remaining = get('lru', []).filter((x) => !removed.has(pageKey(x, x.page)));
      put('lru', remaining);
    }
  } catch {
    /* 文件暂时被占用时保留索引，下次读页再试。 */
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
  return share('thumb:' + url, signal, async (active) => {
    const disk = persistent(url);
    let blob = hotCovers.get(url);
    if (!blob && disk) {
      try {
        const store = (await covers()).transaction('cache').objectStore('cache');
        blob = (await value(store.get(url)))?.blob;
      } catch {
        /* 隐私模式下只使用本标签页的内存。 */
      }
    }
    active.throwIfAborted();
    if (blob) {
      if (disk) touchCover(url).catch(() => {});
    } else {
      const res = await invoke(
        { op: 'thumb', url, nonce: crypto.randomUUID().replaceAll('-', '') },
        { signal: active, priority: 4 }
      );
      active.throwIfAborted();
      const data = bytes(res.base64);
      if (!data.byteLength || data.byteLength !== res.size) throw Error('缩略图不完整');
      blob = new Blob([data], { type: res.mime || 'image/jpeg' });
      if (disk) storeCover(url, blob, active).catch(() => {});
    }
    hotCovers.set(url, blob);
    return blob;
  });
}

// 站点返回的是 /s/ 页面，不是可长期分享的图片地址。缓存目录页索引；
// 翻到下一组或跨页才读后续目录，原生动作和在线阅读复用同一映射。
export class Book {
  constructor(item, original = record(item).job?.original ?? prefs.original) {
    this.item = item;
    this.service = api(item.site);
    this.id = { prefix: keyOf(item), original };
    this.urls = new Map();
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
    // 和详情预览、其他 Book 实例共用同一目录请求。
    this.index(await this.service.detail(this.item, p, signal));
    signal?.throwIfAborted();
    if (!p && page > this.batch) return this.resolve(page, signal);
    if (!this.urls.has(page)) throw Error('第 ' + page + ' 页的地址找不到，请重新载入画廊。');
    return this.urls.get(page);
  }
  scan(signal) {
    return invoke({ op: 'scan', ...this.id }, { signal });
  }
  async download(page, signal, retry = false, priority = 2, onProgress) {
    const key = pageKey(this.id, page);
    return share(
      'download:' + key + ':' + retry,
      signal,
      async (active, task) => {
        const url = await this.resolve(page, active);
        const res = await invoke(
          { op: 'download', ...this.id, page, url, retry },
          { signal: active, priority: task, onProgress: task.progress }
        );
        active.throwIfAborted();
        if (retry) hotPages.delete(key);
        track(this.item, this.id, page, res.size);
        return res;
      },
      priority,
      onProgress
    );
  }
  async load(page, { signal, retry = false, prefetch = false } = {}) {
    signal?.throwIfAborted();
    const key = pageKey(this.id, page);
    const cached = !retry && hotPages.get(key);
    if (cached && track(this.item, this.id, page, cached.size, true)) return cached;
    return share(
      'load:' + key + ':' + retry,
      signal,
      async (active, task) => {
        const blob = await this.read(page, active, retry, task);
        active.throwIfAborted();
        hotPages.set(key, blob);
        return blob;
      },
      prefetch ? 3 : 0
    );
  }
  async read(page, signal, retry, priority) {
    // 只有 init 提供能力列表，后续的 context 只有主题等变动，不可据此关闭高速通道。
    const shared =
      (await window.ready)?.capabilities?.read_asset === true && typeof window.asako.readAsset === 'function';
    const chunk = (offset) => invoke({ op: 'chunk', ...this.id, page, offset }, { signal, priority });
    const open = () => (shared ? invoke({ op: 'asset', ...this.id, page }, { signal, priority }) : chunk(0));
    let data = retry ? null : await open();
    const local = !!data;
    if (!data) {
      await this.download(page, signal, retry, priority);
      data = await open();
    }
    if (!data) throw Error('未读到图片，请重试。');
    const { mime, size, id } = data;
    const parts = [];
    try {
      if (!Number.isSafeInteger(size) || size < 1) throw Error('缓存不完整，请重新下载。');
      for (let offset = 0; offset < size;) {
        signal?.throwIfAborted();
        const length = Math.min(MiB, size - offset);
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
    signal.throwIfAborted();
    if (local) track(this.item, this.id, page, size);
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
