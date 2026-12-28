import { Site, feedURL } from './site.js';
import { locale, translator } from './i18n.js';

const t = translator({ '画廊 {0}': ['Gallery {0}', 'ギャラリー {0}'] });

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
  preload: 5,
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
  // 存盘以其他窗口刚写入的字段为准；本窗口的站点与画廊上下文只能由本窗口切换。
  put('prefs', { ...prefs, ...get('prefs', {}), ...patch });
  Object.assign(prefs, patch);
}
export const keyOf = (b) => [b.site, b.gid, b.token].join('-');
// 仅持久化不含查询串的封面，避免把临时签名参数写入书架或索引。
const persistent = (url) => !/[?#]/.test(url);
export const record = (b) => get('b.' + keyOf(b), {});
export const titleOf = (b) => (prefs.japanese && b.titleJpn) || b.title || t('画廊 {0}', b.gid);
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
  hotTiles.clear();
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
const rank = (priority) => (typeof priority === 'function' ? priority() : (priority.rank ?? priority));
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
          task.latest = data;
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
    if (task.latest) onProgress?.(task.latest);
    const leave = () => {
      task.clients.delete(client);
      if (!task.clients.size) task.control.abort();
      reject(signal.reason);
    };
    signal.addEventListener('abort', leave, { once: true });
    task.promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', leave));
    if (task.clients.size > 1) wake();
  });
}

const waiting = [];
// 每个 WebView 只有一个二进制读取槽。按块调度而不是锁住整本：
// 翻页时当前页可排到预读页前面，图片下载和普通请求仍然可以并发。
let readingAsset = false;
// 动态 rank 在排队期间也会变化。原地提级没有新任务入队，不能等下一次完成事件。
// 阅读器可独立运行，通过事件通知调度器，不强制它加载书架、站点或登录模块。
export function wake() {
  if (waiting.length && running < 7) drain();
}
window.addEventListener('shiori:priority', wake);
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
    const release = () => {
      --running;
      if (job.binary) readingAsset = false;
      drain();
    };
    // 一个槽只对应一次宿主调用：
    // 1. 失败（含 busy 退避）先归还槽位再通知上层，避免退避期间占着普通槽或唯一读槽；
    // 2. 二进制块成功时先直达 invoke 回调，再让出一个微任务，保证同一本书的前台续块先回到队列。
    job.run().then(
      (value) => {
        job.resolve(value);
        if (job.binary) queueMicrotask(release);
        else release();
      },
      (error) => {
        release();
        job.reject(error);
      }
    );
  }
}
window.addEventListener('asako:active', drain);
function enqueue(run, binary, signal, priority, resolve, reject) {
  if (signal?.aborted) return reject(signal.reason);
  const job = { signal, priority, binary, run, resolve, reject };
  job.drop = () => {
    waiting.splice(waiting.indexOf(job), 1);
    reject(signal.reason);
  };
  signal?.addEventListener('abort', job.drop, { once: true });
  waiting.push(job);
  drain();
}

// 翻页、切号或关闭窗口时连闹钟一起取消；正常到期也移除监听，避免长会话累积引用。
function backoff(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export function invoke(msg, { signal, priority = 1, onProgress, timeoutMs } = {}) {
  // 读取或打开当前会员资料都要核对身份；临时 Cookie 只交给 Rhai，不进入浏览器地址。
  const authenticated =
    ['text', 'download', 'profile', 'openProfile'].includes(msg.op) || (msg.op === 'gallery' && !msg.offline);
  if (authenticated) signal = signal ? AbortSignal.any([session.signal, signal]) : session.signal;
  const run = async () => {
    const req = { ...msg };
    // 仅这三个目录动作有原生文字或需要给新建目录命名。站点请求和已绑定路径与界面语言无关。
    if (['chooseDownloadDir', 'chooseBookDir', 'prepareBook'].includes(msg.op)) req.language = locale();
    if (authenticated) req.member = member;
    if (msg.op === 'text' && msg.url.includes('/favorites.php') && supportsFavoriteSession())
      req.captureSession = true;
    if (prefs.proxy && !msg.offline) req.proxy = prefs.proxy;
    if (manualCookie && (authenticated || msg.op === 'status') && msg.cookie == null)
      req.cookie = manualCookie;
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
      onProgress: msg.op === 'download' && onProgress ? measure(onProgress) : onProgress,
      timeoutMs: timeoutMs ?? (['thumb', 'download'].includes(msg.op) ? 160000 : 65000),
    });
    if (msg.op === 'remove') {
      forgetPages(msg.prefix);
      await removeTracked(msg.prefix);
    }
    if (mutation(msg)) invalidateCatalog();
    return result;
  };
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const step = () => {
      enqueue(run, msg.op === 'readAsset', signal, priority, resolve, (e) => {
        // busy 发生在宿主执行脚本之前。登录窗口和密码绝不重发；其余任务醒后
        // 重新检查前台状态、最新优先级与剩余槽位，退避期间不占二进制读取通道。
        if (['web_login', 'login'].includes(msg.op) || e.message !== 'busy' || attempt >= 4)
          return reject(e);
        ++attempt;
        backoff(150 * attempt, signal).then(step, reject);
      });
    };
    step();
  });
}

// 宿主每次上报本段已收到的累计字节，不是本次新增的字节。长度未知时 total 为 null。
// 回退到较小的计数说明新的响应已开始，速率随之重置，不把两段相减得出负数。
function measure(notify) {
  let last = performance.now(),
    bytes = 0,
    speed = 0;
  return ({ received, total }) => {
    if (!Number.isFinite(received) || received < 0) return;
    const now = performance.now();
    const seconds = Math.max(0.001, (now - last) / 1000);
    if (received < bytes) {
      bytes = 0;
      speed = 0;
    }
    if (received !== bytes) {
      const rate = (received - bytes) / seconds;
      speed += (rate - speed) * (speed ? Math.min(1, seconds / 0.6) : 1);
      last = now;
      bytes = received;
    }
    notify({
      received,
      total: Number.isFinite(total) && total >= received ? total : 0,
      speed: Math.round(speed),
    });
  };
}

// 只短时记住解析后的列表和详情；HTML、收藏备注、账户信息和写操作不入缓存。
// 返回独立副本，防止 UI 直接修改评分、翻页索引等影响后来的读者。
const catalog = new Map();
let revision = 0;
export function invalidateCatalog() {
  ++revision;
  catalog.clear();
}
async function catalogRead(key, signal, age, priority, read) {
  signal?.throwIfAborted();
  const row = catalog.get(key);
  if (row?.expires > Date.now()) return structuredClone(row.data);
  const version = revision;
  const data = await share(
    'catalog:' + version + ':' + key,
    signal,
    async (active, task) => {
      const result = await read(active, task);
      active.throwIfAborted();
      if (version === revision) {
        catalog.delete(key);
        catalog.set(key, { expires: Date.now() + age, data: result });
        if (catalog.size > 24) catalog.delete(catalog.keys().next().value);
      }
      return result;
    },
    priority
  );
  return structuredClone(data);
}

class CatalogSite extends Site {
  // Site 的接口只有 (msg, signal)。每次读取独立绑定共享任务，不能把优先级写到
  // this 上，否则同一服务并发读详情和列表时会互相串级。始终传活的 task 而非 rank 快照。
  at(priority) {
    return new Site(this.site, (msg, signal) => this.request(msg, signal, priority));
  }
  async list(options = {}, signal, priority = this.priority) {
    const key = this.site + ':' + feedURL(this.site, options).href;
    return catalogRead(key, signal, 30000, priority, (s, task) => this.at(task).list(options, s));
  }
  async detail(item, p = 0, signal, priority = this.priority) {
    const key = JSON.stringify([this.site, item.gid, item.token, p]);
    const data = await catalogRead(key, signal, 120000, priority, (s, task) =>
      this.at(task).detail(summary(item), p, s)
    );
    return { ...item, ...data };
  }
  metadata(items, signal, priority = this.priority) {
    return this.at(priority).metadata(items, signal);
  }
}
export function api(site, priority = 1) {
  const owner = session;
  const service = new CatalogSite(site, (msg, signal, rank = priority) => {
    // 即使旧窗口里的操作按钮仍持有服务对象，也不能再用新账号提交表单。
    if (owner !== session && mutation(msg)) throw Error('登录账号已改变，请重新打开页面。');
    return invoke(msg, { signal, priority: rank });
  });
  service.priority = priority;
  return service;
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
const hotTiles = new BlobCache(8 * MiB);

// 封面与拼图预览由 Rhai 匿名获取。
// 第二版拆开图片与访问记录，命中时只更新小记录；字节总数与增删在同一事务内提交。
const emptyUsage = () => ({ count: 0, bytes: 0 });
let db;
function cacheDB() {
  return (db ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('shiori-thumbs', 3);
    let migrated = false;
    open.onupgradeneeded = ({ oldVersion }) => {
      // 第三版：在线书页只在这里记文件索引，图片仍由原生端保管。
      const pages = open.result.createObjectStore('pages');
      pages.createIndex('used', 'used');
      pages.createIndex('prefix', 'prefix');
      const legacy = get('lru', []);
      const usage = { ...emptyUsage(), serial: 0 };
      const jobs = new Set(
        legacy.length
          ? allBooks()
              .filter((b) => b.job)
              .map((b) => keyOf(b.item))
          : []
      );
      for (const row of legacy.reverse()) {
        if (!row?.size || jobs.has(row.prefix)) continue;
        pages.put({ ...row, used: ++usage.serial }, pageKey(row, row.page));
        usage.bytes += row.size;
        ++usage.count;
      }
      pages.put(usage, 'total');
      migrated = true;
      if (oldVersion === 2) return;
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
      // 升级事务成功后才移除旧索引；失败或被旧标签页阻塞时旧数据仍在。
      if (migrated) put('lru', null);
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
  const access = (await cacheDB()).transaction('access').objectStore('access');
  return (await value(access.get('total'))) ?? emptyUsage();
}
// 滚动只记每张图最后一次命中的时间。窗口固定为 400ms，持续滚动也不会无限推迟写盘。
const touches = new Map();
let touchTimer;
function cancelTouches() {
  clearTimeout(touchTimer);
  touchTimer = null;
  touches.clear();
}
async function flushTouches(access) {
  const batch = [...touches];
  cancelTouches();
  await Promise.all(
    batch.map(async ([url, time]) => {
      const row = await value(access.get(url));
      // 另一窗口可能已经删掉或更新该封面，绝不凭访问记录复活条目或倒拨时间。
      if (row && row.time < time) access.put({ ...row, time }, url);
    })
  );
}
function touchCover(url) {
  touches.set(url, Date.now());
  if (touchTimer) return;
  const timer = (touchTimer = setTimeout(async () => {
    try {
      const database = await cacheDB();
      if (timer !== touchTimer) return;
      if (!touches.size) return cancelTouches();
      const tx = database.transaction('access', 'readwrite');
      await flushTouches(tx.objectStore('access'));
      await committed(tx);
    } catch {
      // 私密浏览禁止 IDB 时仍可用内存缓存。
      if (timer === touchTimer) cancelTouches();
    }
  }, 400));
}
async function storeCover(url, blob, signal) {
  const database = await cacheDB();
  signal?.throwIfAborted();
  const tx = database.transaction(['cache', 'access'], 'readwrite');
  const store = tx.objectStore('cache'),
    access = tx.objectStore('access');
  // 新写入和 trimCache 共用此事务；先刷新 LRU，不能把刚刚看过的图当作最旧项。
  if (touches.size) await flushTouches(access);
  const total = (await value(access.get('total'))) ?? emptyUsage();
  if (blob) {
    const old = await value(access.get(url));
    if (!old) ++total.count;
    total.bytes += blob.size - (old?.size || 0);
    store.put({ blob }, url);
    access.put({ time: Date.now(), size: blob.size }, url);
  }
  const limit = prefs.coverMB * MiB;
  // 降低几个 GB 的上限时按批量读元数据，不为每个条目排一次游标事件。
  while (total.bytes > limit) {
    const index = access.index('time');
    const count = Math.min(512, Math.ceil(((total.bytes - limit) * total.count) / total.bytes) + 2);
    const [keys, rows] = await Promise.all([
      value(index.getAllKeys(null, count)),
      value(index.getAll(null, count)),
    ]);
    if (!rows.length) break;
    for (const [i, row] of rows.entries()) {
      store.delete(keys[i]);
      access.delete(keys[i]);
      --total.count;
      total.bytes -= row.size;
      if (total.bytes <= limit) break;
    }
  }
  access.put(total, 'total');
  await committed(tx);
}
function forgetCovers() {
  cancelTouches();
  for (const [key, task] of pending)
    if (key.startsWith('thumb:') || key.startsWith('tile:')) task.control.abort();
  hotCovers.clear();
  hotTiles.clear();
}
export async function clearCovers() {
  forgetCovers();
  const tx = (await cacheDB()).transaction(['cache', 'access'], 'readwrite');
  tx.objectStore('cache').clear();
  tx.objectStore('access').clear();
  await committed(tx);
}

// 一张封面也可能是多格拼图。按 JSON 键的第一个完整字段匹配，避免误删同前缀 URL；
// 同时阻止尚在解码的旧格子写回。图片、索引、总量在同一事务增减，重复失效无副作用。
export async function invalidateCover(url) {
  const prefix = '[' + JSON.stringify(url) + ',';
  hotCovers.delete(url);
  touches.delete(url);
  for (const key of hotTiles.items.keys()) if (key.startsWith(prefix)) hotTiles.delete(key);
  for (const [key, task] of pending)
    if (key === 'thumb:' + url || key.startsWith('tile:' + prefix)) task.control.abort();
  if (!persistent(url)) return;
  // 与 thumb 的仅内存模式对称：浏览器禁用 IDB 时，清完内存即可再次获取。
  const database = await cacheDB().catch(() => null);
  if (!database) return;
  const tx = database.transaction(['cache', 'access'], 'readwrite');
  const access = tx.objectStore('access');
  const [row, total] = await Promise.all([value(access.get(url)), value(access.get('total'))]);
  tx.objectStore('cache').delete(url);
  if (row) {
    access.delete(url);
    if (total) access.put({ count: total.count - 1, bytes: total.bytes - row.size }, 'total');
  }
  await committed(tx);
}

const pageKey = ({ prefix, original }, page) => prefix + ':' + Number(original) + ':' + page;
// 只有显式换线的页才需要额外代号。它跨 Book 实例、按画质隔离，不写入磁盘。
// 换线瞬间切断旧读任务与新读任务的共享键；旧订阅仍可结束，但不能再发布缓存。
const pageVersions = new Map();
const versionOf = (key) => pageVersions.get(key) ?? 0;
const inFlight = (key) => pending.get(key)?.control.signal.aborted === false;
function revise(key) {
  const version = versionOf(key) + 1;
  pageVersions.set(key, version);
  hotPages.delete(key);
  hotTiles.delete(key);
  return version;
}
function forgetPages(prefix) {
  for (const key of hotPages.items.keys()) {
    if (!prefix || key.startsWith(prefix + ':')) hotPages.delete(key);
  }
  for (const key of hotTiles.items.keys()) {
    if (!prefix || key.startsWith(prefix + ':')) hotTiles.delete(key);
  }
  for (const [key, task] of pending) {
    const [op, book] = key.split(':', 2);
    if (!['load', 'stage', 'scan', 'download', 'local', 'preview'].includes(op)) continue;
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
  const tx = (await cacheDB()).transaction('pages', 'readwrite');
  tx.objectStore('pages').clear();
  await committed(tx);
  estimatedBytes = 0;
  put('lru', null);
  await clearCovers();
  try {
    put('cache-change', crypto.randomUUID());
  } catch {
    /* 空间已满时也要能清理。 */
  }
}

// 在线看过的页按最近使用时间淘汰，单独下载的作品（包括暂停的任务）不参与。
// 下载提交后就登记，避免快翻取消读回时漏掉文件；不在分块传输时逐块写存储。
let pruning, estimatedBytes;
export function cachedMB() {
  return Math.ceil((estimatedBytes ?? get('lru', []).reduce((sum, x) => sum + x.size, 0)) / MiB);
}
export async function pageUsage() {
  const store = (await cacheDB()).transaction('pages').objectStore('pages');
  const { count, bytes } = (await value(store.get('total'))) ?? emptyUsage();
  estimatedBytes = bytes;
  return { count, bytes };
}
async function tracked(key) {
  try {
    const store = (await cacheDB()).transaction('pages').objectStore('pages');
    return !!(await value(store.getKey(key)));
  } catch {
    // 索引不可用时直接向宿主探测，避免错过离线文件。
    return true;
  }
}
export const untrack = (item) => removeTracked(keyOf(item));
async function removeTracked(prefix, batch) {
  try {
    const tx = (await cacheDB()).transaction('pages', 'readwrite');
    const store = tx.objectStore('pages');
    const total = await value(store.get('total'));
    if (!total?.count) return;
    const rows = batch
      ? await Promise.all(batch.map((row) => value(store.get(pageKey(row, row.page)))))
      : await value(store.index('prefix').getAll(prefix));
    for (const [i, row] of rows.entries()) {
      if (!row || (batch && row.used !== batch[i].used)) continue;
      const key = pageKey(row, row.page);
      store.delete(key);
      if (batch) {
        hotPages.delete(key);
        hotTiles.delete(key);
      }
      total.bytes -= row.size;
      --total.count;
    }
    store.put(total, 'total');
    await committed(tx);
    estimatedBytes = total.bytes;
  } catch (e) {
    // 避免清理循环卡在无法提交删除的批次；转入主动下载时不阻塞任务。
    if (batch) throw e;
  }
}
async function track(item, id, page, size, fromMemory = false) {
  if (record(item).job) return true;
  try {
    const tx = (await cacheDB()).transaction('pages', 'readwrite');
    const store = tx.objectStore('pages'),
      key = pageKey(id, page);
    const [old, summary] = await Promise.all([value(store.get(key)), value(store.get('total'))]);
    // 另一标签可能已淘汰这页或删除了下载。只凭旧 Blob 不能把它重新登记成磁盘文件。
    if (!old && fromMemory) return false;
    const total = summary ?? { ...emptyUsage(), serial: 0 };
    if (!old || old.used !== total.serial || old.size !== size) {
      if (!old) ++total.count;
      total.bytes += size - (old?.size || 0);
      store.put({ ...id, page, size, used: ++total.serial }, key);
      store.put(total, 'total');
      await committed(tx);
    }
    estimatedBytes = total.bytes;
    if (total.bytes > prefs.cacheMB * MiB) trimPages();
  } catch {
    // 缓存索引写满不应丢失已经取得的图片，更不能挤占书架、下载记录和阅读进度。
  }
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
      const store = (await cacheDB()).transaction('pages').objectStore('pages');
      const total = await value(store.get('total'));
      const limit = prefs.cacheMB * MiB;
      if (!total || total.bytes <= limit) return;
      const entries = await value(store.index('used').getAll(null, 32));
      const batch = [];
      for (const row of entries) {
        batch.push(row);
        total.bytes -= row.size;
        if (total.bytes <= limit) break;
      }
      if (!batch.length) return;
      const items = batch
        .filter((x) => !get('b.' + x.prefix)?.job)
        .map(({ prefix, original, page }) => ({ prefix, original, page }));
      if (items.length) await invoke({ op: 'evict', items }, { priority: 5 });
      await removeTracked(null, batch);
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
        const store = (await cacheDB()).transaction('cache').objectStore('cache');
        blob = (await value(store.get(url)))?.blob;
      } catch {
        /* 隐私模式下只使用本标签页的内存。 */
      }
    }
    active.throwIfAborted();
    if (blob) {
      if (disk) touchCover(url);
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

// 一张拼图只解码一次，同批格子各画到自己的画布上。最后一格取完就释放整张位图。
const sheets = new WeakMap();
async function thumbnail(source, signal, item) {
  let sheet = sheets.get(source);
  if (!sheet) {
    sheet = { pixels: createImageBitmap(source), users: 0 };
    sheets.set(source, sheet);
  }
  ++sheet.users;
  let image;
  try {
    image = await sheet.pixels;
    signal.throwIfAborted();
    let x = 0,
      y = 0,
      w = image.width,
      h = image.height;
    if (item) {
      // CSS 坐标属于背景绘制尺寸，可能与原图像素不同。只声明一边时另一边按比例缩放。
      const sx = item.sheetWidth ? image.width / item.sheetWidth : 0;
      const sy = item.sheetHeight ? image.height / item.sheetHeight : 0;
      const scaleX = sx || sy || 1,
        scaleY = sy || sx || 1;
      w = Math.round(item.width * scaleX);
      h = Math.round(item.height * scaleY);
      x = Math.round(
        item.xPercent ? ((image.width - w) * item.xPercent) / 100 : -(item.offset || 0) * scaleX
      );
      y = Math.round(
        item.yPercent ? ((image.height - h) * item.yPercent) / 100 : -(item.offsetY || 0) * scaleY
      );
      if (x >= image.width || y >= image.height || x + w <= 0 || y + h <= 0) return null;
      if (x === 0 && y === 0 && w >= image.width && h >= image.height) return source;
    }
    if (w < 1 || h < 1) return null;
    const ratio = Math.min(1, 240 / w, 320 / h);
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(w * ratio)),
      Math.max(1, Math.round(h * ratio))
    );
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
    return canvas.convertToBlob(item ? { type: 'image/png' } : { type: 'image/webp', quality: 0.84 });
  } finally {
    if (!--sheet.users) {
      sheets.delete(source);
      image?.close();
    }
  }
}

export async function previewBlob(item, signal) {
  signal?.throwIfAborted();
  if (!item?.thumb) return null;
  if (item.direct || (!item.width && !item.height && !item.offset && !item.offsetY))
    return thumb(item.thumb, signal);
  if (!item.width || !item.height) return null;
  const key = JSON.stringify([
    item.thumb,
    item.width,
    item.height,
    item.offset,
    item.offsetY,
    item.xPercent,
    item.yPercent,
    item.sheetWidth,
    item.sheetHeight,
  ]);
  const cached = hotTiles.get(key);
  if (cached) return cached;
  return share('tile:' + key, signal, async (active) => {
    const source = await thumb(item.thumb, active);
    const tile = await thumbnail(source, active, item);
    active.throwIfAborted();
    if (tile) hotTiles.set(key, tile);
    return tile;
  });
}

// 离线列表一屏可能同时出现几十页，最多让两张原图同时读回和解码。
const previewSlots = [Promise.resolve(), Promise.resolve()];
function localThumbnail(read, signal) {
  const work = previewSlots.shift().then(async () => {
    signal.throwIfAborted();
    const blob = await read();
    signal.throwIfAborted();
    return blob ? thumbnail(blob, signal) : null;
  });
  previewSlots.push(work.catch(() => {}));
  return work;
}

// 站点返回的是 /s/ 页面，不是可长期分享的图片地址。缓存目录页索引；
// 翻到下一组或跨页才读后续目录，原生动作和在线阅读复用同一映射。
export class Book {
  constructor(item, original = record(item).job?.original ?? prefs.original) {
    this.item = item;
    this.service = api(item.site);
    this.id = { prefix: keyOf(item), original };
    this.previews = new Map();
    this.index(item);
  }
  index(detail) {
    if (!detail.previews?.length) return;
    if (detail.previews[0].page === 1) this.batch = detail.batchLength || detail.previews.length;
    for (const item of detail.previews) this.previews.set(item.page, item);
  }
  async resolve(page, signal, priority = 1) {
    signal?.throwIfAborted();
    if (this.previews.has(page)) return this.previews.get(page).url;
    const p = this.batch ? Math.floor((page - 1) / this.batch) : 0;
    // 和详情预览、其他 Book 实例共用同一目录请求。
    this.index(await this.service.detail(this.item, p, signal, priority));
    signal?.throwIfAborted();
    if (!p && page > this.batch) return this.resolve(page, signal, priority);
    if (!this.previews.has(page)) throw Error('第 ' + page + ' 页的地址找不到，请重新载入画廊。');
    return this.previews.get(page).url;
  }
  get offline() {
    const job = record(this.item).job;
    return !!job && job.done === this.item.pages;
  }
  // WebView 只保存目录类型，绝对路径始终由脚本依据书号和画质查找。
  // new 表示尚未确定目录，旧版没有此字段，续传旧任务不能悄悄改位置。
  get external() {
    return record(this.item).job?.storage === 'external';
  }
  prepare(signal, migrate = false) {
    const item = this.item;
    const job = record(item).job;
    if (!job) throw Error('下载任务已移除');
    return share('prepare:' + this.id.prefix + ':' + Number(this.id.original), signal, async (active) => {
      const dir = await invoke(
        {
          op: 'prepareBook',
          ...this.id,
          title: titleOf(item),
          count: item.pages,
          legacy: !job.storage,
          migrate,
        },
        { signal: active, timeoutMs: 300000 }
      );
      active.throwIfAborted();
      const current = record(item).job;
      if (!current || current.since !== job.since) throw new DOMException('任务已更改', 'AbortError');
      if (typeof dir?.custom !== 'boolean') throw Error('未能确认本书的下载位置，请重试。');
      if (!dir.custom && (migrate || current.storage === 'external'))
        throw Error('找不到本书的下载目录，请检查磁盘连接。');
      const next = { ...current, storage: dir.custom ? 'external' : 'private' };
      delete next.exportError;
      patchBook(item, { job: next });
      return dir;
    });
  }
  async preview(page, { signal, offline = this.offline } = {}) {
    signal?.throwIfAborted();
    if (!Number.isInteger(page) || page < 1 || page > this.item.pages) return null;
    const key = pageKey(this.id, page);
    const cached = hotTiles.get(key);
    if (cached) return cached;
    const version = versionOf(key);
    return share(
      'preview:' + key + ':' + offline + ':' + version,
      signal,
      async (active) => {
        // 即便只有书架摘要，离线也可以取图。若网络预览可用，只探测已记账的本地页。
        const known =
          hotPages.items.has(key) ||
          !!record(this.item).job ||
          offline ||
          !this.batch ||
          (await tracked(key));
        if (known) {
          const tile = await localThumbnail(() => hotPages.get(key) || this.local(page, active, 4), active);
          active.throwIfAborted();
          if (tile) {
            if (version === versionOf(key)) hotTiles.set(key, tile);
            return tile;
          }
        }
        if (offline) return null;
        await this.resolve(page, active, 4);
        return previewBlob(this.previews.get(page), active);
      },
      4
    );
  }
  async scan(signal, priority = 1) {
    if (record(this.item).job?.storage === 'new') await this.prepare(signal);
    return invoke({ op: 'scan', ...this.id }, { signal, priority });
  }
  async download(page, signal, retry = false, priority = 2, onProgress, version) {
    signal?.throwIfAborted();
    const key = pageKey(this.id, page);
    // load 已经在入口切换代号；直接调用 download(..., true) 也遵守相同规则。
    if (version == null) {
      version = versionOf(key);
      if (retry && !inFlight('download:' + key + ':true:' + version)) version = revise(key);
    }
    return share(
      'download:' + key + ':' + retry + ':' + version,
      signal,
      async (active, task) => {
        // 下载队列前面可能还有其他书。若此时先点了阅读，和下载任务
        // 共用首次目录准备，绝不能抢先把本应直存的书页写进临时缓存。
        if (record(this.item).job?.storage === 'new') await this.prepare(active);
        const url = await this.resolve(page, active, task);
        const res = await invoke(
          { op: 'download', ...this.id, page, url, retry },
          { signal: active, priority: task, onProgress: task.progress }
        );
        active.throwIfAborted();
        if (version === versionOf(key)) await track(this.item, this.id, page, res.size);
        return res;
      },
      priority,
      onProgress
    );
  }
  // 远页只预备文件。私有目录用 asset 的登记结果验证存在性并归还编号；外部
  // 目录及旧宿主没有单页 stat，共享同批 scan，决不能为了探测而读第一块图片。
  async onDisk(page, signal, priority) {
    if (record(this.item).job?.storage === 'new') await this.prepare(signal);
    if (!this.external && (await window.ready)?.capabilities?.read_asset === true) {
      const file = await invoke({ op: 'asset', ...this.id, page }, { signal, priority });
      if (!file) return false;
      if (!file.external) {
        invoke({ op: 'release', id: file.id }, { priority: 1 }).catch(() => {});
        signal.throwIfAborted();
        if (file.size) await track(this.item, this.id, page, file.size);
        return true;
      }
    }
    const have = await share(
      'scan:' + this.id.prefix + ':' + Number(this.id.original),
      signal,
      (active, task) => this.scan(active, task),
      priority
    );
    return have.includes(page);
  }
  async stage(page, { signal, priority = 3, onProgress } = {}) {
    signal?.throwIfAborted();
    const key = pageKey(this.id, page);
    if (hotPages.get(key)) return true;
    const version = versionOf(key);
    return share(
      'stage:' + key + ':' + version,
      signal,
      async (active, task) => {
        const offline = this.offline;
        const known = !!record(this.item).job || (await tracked(key));
        if (known && (await this.onDisk(page, active, task))) return true;
        active.throwIfAborted();
        if (offline || this.offline) return false;
        // download 内部再查一次真实文件并负责 track，不另建下载管线。
        await this.download(page, active, false, task, task.progress, version);
        return true;
      },
      priority,
      onProgress
    );
  }
  async load(
    page,
    { signal, retry = false, prefetch = false, priority = prefetch ? 3 : 0, onProgress } = {}
  ) {
    signal?.throwIfAborted();
    const key = pageKey(this.id, page);
    let version = versionOf(key);
    // 同时点重试的两个入口只发一份换线请求；稍后普通读取也应加入新版本。
    if (inFlight('load:' + key + ':true:' + version)) retry = true;
    else if (retry) version = revise(key);
    const cached = !retry && hotPages.get(key);
    if (cached && (await track(this.item, this.id, page, cached.size, true))) {
      signal?.throwIfAborted();
      return cached;
    }
    // 在首个异步边界前加入预备任务：哪怕调用方在 load 返回的同一刻撤销
    // stage 订阅，也已有新订阅接管查盘、目录或下载，不存在无人持有的空档。
    const staging = !retry && inFlight('stage:' + key + ':' + version);
    if (staging) await this.stage(page, { signal, priority, onProgress });
    return share(
      'load:' + key + ':' + retry + ':' + version,
      signal,
      async (active, task) => {
        // 下载脚本在请求 /s/ 之前也会查盘。已拿到目录、未登记的在线页不必先空读一次。
        // 离线或只持有书架摘要时仍坚持先查本地，不能为了探测缓存去取目录。
        // 离线重试只重新读文件，允许用户接回移动硬盘后原地恢复。
        // 在线重试才跳过损坏的缓存，交给下载脚本换线。
        const known =
          staging ||
          this.offline ||
          (!retry && (!this.previews.has(page) || !!record(this.item).job || (await tracked(key))));
        let blob = known ? await this.local(page, active, task, version) : null;
        if (!blob) {
          if (this.offline) throw Error('离线文件缺失或损坏，请到下载管理补全。');
          await this.download(page, active, retry, task, task.progress, version);
          blob = await this.local(page, active, task, version);
        } else if (!staging && version === versionOf(key)) await track(this.item, this.id, page, blob.size);
        if (!blob) throw Error('未读到图片，请重试。');
        active.throwIfAborted();
        if (version === versionOf(key)) hotPages.set(key, blob);
        return blob;
      },
      priority,
      onProgress
    );
  }
  local(page, signal, priority, version = versionOf(pageKey(this.id, page))) {
    return share(
      'local:' + pageKey(this.id, page) + ':' + version,
      signal,
      (active, task) => this.read(page, active, task),
      priority
    );
  }
  async read(page, signal, priority) {
    // 用户在准备目录时就点了阅读：必须等位置确定，再决定用哪条读取通道。
    if (record(this.item).job?.storage === 'new') await this.prepare(signal);
    // register_asset 的权限限于插件私有目录。外部图片由宿主分块直接读源文件，
    // 不为获得 SharedBuffer 把书页复制回来。旧记录或另一个窗口迁移时以脚本为准。
    let shared =
      !this.external &&
      (await window.ready)?.capabilities?.read_asset === true &&
      typeof window.asako.readAsset === 'function';
    const chunk = (offset) => invoke({ op: 'chunk', ...this.id, page, offset }, { signal, priority });
    let data = await (shared ? invoke({ op: 'asset', ...this.id, page }, { signal, priority }) : chunk(0));
    if (shared && data?.external) {
      shared = false;
      data = await chunk(0);
    }
    if (!data) return null;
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
    return new Blob(parts, { type: mime });
  }
  async native(page, signal, span = prefs.nativeSize, galleryId) {
    // 已完成任务只发离线动作，交由脚本一次性校验全部文件。磁盘缺页也不能转为在线图集。
    const offline = this.offline;
    const have = offline ? null : new Set(await this.scan(signal));
    const pages = this.item.pages;
    const full = offline || (have.size === pages && [...have].every((p) => p >= 1 && p <= pages));
    // 1.6 的动态图集只能解析私有 asset。外部下载尚未完成时，分段混排
    // 本地页与网络页，避免为了读已下载内容再请求一遍站点。
    if (span === 'all' && this.external) span = prefs.nativeSize;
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
    if (offline) return invoke({ ...gallery, offline: true, urls: [] }, { signal, timeoutMs: 160000 });
    if (galleryId) gallery.gallery_id = galleryId;
    if (dynamic) {
      // 只交已读目录里的 /s/ 页键，不提前拉后续目录或临时图片地址。
      if (!this.batch) this.index(await this.service.detail(this.item, 0, signal));
      const index = {};
      for (const [n, { url }] of this.previews) index[n] = url.split('/s/')[1].split('/')[0];
      return invoke({ ...gallery, dynamic: true, batch: this.batch, index }, { signal });
    }
    const urls = [];
    if (!full)
      for (let p = start; p < start + count; p++) urls.push(have.has(p) ? '' : await this.resolve(p, signal));
    return invoke({ ...gallery, urls }, { signal, timeoutMs: 10000 + count * 31000 });
  }
}

// 同一时间只下载一本，每本限两路。停止 / 断网 / 重启后先扫描磁盘再补缺页。
// queued 只代表这个标签的内存队列；从未把未完成的任务伪装成已经离线。
export class Downloads {
  queue = [];
  active = null;
  constructor(changed) {
    this.changed = changed;
  }
  includes(b) {
    return (
      (this.active?.key === keyOf(b) && !this.active.control.signal.aborted) ||
      this.queue.some((v) => keyOf(v) === keyOf(b))
    );
  }
  add(b, first = false, original = prefs.original) {
    if (this.includes(b)) return;
    const job = record(b).job || { since: Date.now(), original, done: 0, storage: 'new' };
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
      await book.prepare(signal);
      const cached = new Set((await book.scan(signal)).filter((n) => n >= 1 && n <= item.pages));
      let done = cached.size;
      update({ done });
      let next = 1;
      const inflight = new Map();
      const aggregate = () => {
        let received = 0,
          total = 0,
          speed = 0,
          unknown = false;
        for (const part of inflight.values()) {
          received += part.received;
          total += part.total;
          speed += part.speed;
          if (!part.total) unknown = true;
        }
        task.progress = inflight.size ? { received, total: unknown ? 0 : total, speed } : null;
      };
      const worker = async () => {
        while (next <= item.pages) {
          signal.throwIfAborted();
          const p = next++;
          if (cached.has(p)) continue;
          // 低于当前页和预读，高于列表封面。每页成功后立即补位，不再固定等待。
          await book.download(p, signal, false, 3.5, (progress) => {
            inflight.set(p, progress);
            aggregate();
            this.changed(item, true);
          });
          inflight.delete(p);
          aggregate();
          update({ done: ++done });
        }
      };
      await Promise.all([worker(), worker()]);
    } catch (e) {
      if (!signal.aborted && e.name !== 'AbortError') update({ error: e.message });
    } finally {
      // 任一路失败都停止本任务的其余订阅，共用同一页的阅读器仍可继续。
      task.control.abort();
      this.active = null;
      this.changed(item);
      this.run();
    }
  }
}
