import { translator } from './i18n.js';
const t = translator({
  标签: ['Tags', 'タグ'],
  '每行一个，如 artist:example 或 landscape。省略前缀时匹配任意命名空间。': [
    'One tag per line, e.g. artist:example or landscape. Omit the prefix to match any namespace.',
    'タグを 1 行に 1 つ入力します（例：artist:example、landscape）。接頭辞を省くとすべての名前空間が対象になります。',
  ],
  上传者: ['Uploaders', '投稿者'],
  '每行一个完整的上传者名称，忽略大小写。': [
    'Enter one full uploader name per line. Case does not matter.',
    '投稿者名を省略せず、1 行に 1 人ずつ入力します。大文字と小文字は区別しません。',
  ],
  标题: ['Titles', 'タイトル'],
  '每行一个标题关键词，同时检查原题和日文标题。': [
    'One keyword per line. Matches both the original and Japanese titles.',
    'キーワードを 1 行に 1 つ入力します。原題と日本語タイトルの両方を照合します。',
  ],
  画廊: ['Gallery IDs', 'ギャラリー ID'],
  '每行一个画廊编号，两个站点均生效。': [
    'Enter one gallery ID per line. This applies to both sites.',
    'ギャラリー ID を 1 行に 1 つ入力します。両サイトで有効です。',
  ],
  综合关键词: ['Keywords', 'キーワード'],
  '在标题、上传者和标签中查找。旧版屏蔽词保存在这里。': [
    'Matches titles, uploaders and tags. Keywords from earlier versions appear here.',
    'タイトル、投稿者、タグを照合します。旧バージョンのブロックワードもここに保存されます。',
  ],
  评论: ['Comments', 'コメント'],
  '每行一个评论关键词；以 @ 开头则屏蔽该用户的评论。': [
    'One keyword per line. Use @username to hide comments from that user.',
    'キーワードを 1 行に 1 つ入力します。@ユーザー名 でその人のコメントを非表示にできます。',
  ],
  分类: ['Categories', 'カテゴリー'],
  '勾选要隐藏的分类。它们在搜索、热门榜和云端收藏中都会被隐藏。': [
    'Hide the selected categories in search results, popular galleries and favorites.',
    '選んだカテゴリーを検索結果、人気作品、お気に入りで非表示にします。',
  ],
});

// 全局规则只在本机判断，不把用户的整份屏蔽清单拼进搜索请求。标签与普通关键词
// 分开存储：旧版本的 block 仍然是包含匹配，新增标签默认精确匹配，避免误伤近似词。
const norm = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
export const rulesOf = (value) => [
  ...new Set(
    String(value ?? '')
      .split('\n')
      .map(norm)
      .filter(Boolean),
  ),
];
// 文案在打开面板时取值；屏蔽清单的字段名、标签与分类 ID 不随界面语言改变。
export const ruleFields = {
  get blockedTags() {
    return [t('标签'), t('每行一个，如 artist:example 或 landscape。省略前缀时匹配任意命名空间。')];
  },
  get blockedUploaders() {
    return [t('上传者'), t('每行一个完整的上传者名称，忽略大小写。')];
  },
  get blockedTitles() {
    return [t('标题'), t('每行一个标题关键词，同时检查原题和日文标题。')];
  },
  get blockedIds() {
    return [t('画廊'), t('每行一个画廊编号，两个站点均生效。')];
  },
  get block() {
    return [t('综合关键词'), t('在标题、上传者和标签中查找。旧版屏蔽词保存在这里。')];
  },
  get blockedComments() {
    return [t('评论'), t('每行一个评论关键词；以 @ 开头则屏蔽该用户的评论。')];
  },
  get blockedCategories() {
    return [t('分类'), t('勾选要隐藏的分类。它们在搜索、热门榜和云端收藏中都会被隐藏。')];
  },
};

export function compileRules(prefs) {
  const [tags, uploaders, titles, ids, words, comments, categories] = Object.keys(ruleFields).map((k) =>
    rulesOf(prefs[k]),
  );
  const exact = new Set(tags);
  const categoryKey = (s) => norm(s).replace(/[\s_-]/g, '');
  const excluded = new Set(categories.map(categoryKey));
  const enabled = prefs.blockEnabled !== false;
  const has = (terms, field) => terms.length > 0 && terms.some((term) => field.includes(term));
  const tagHit = (raw) => {
    const tag = norm(raw);
    return exact.has(tag) || exact.has(tag.slice(tag.indexOf(':') + 1));
  };
  return {
    needsTags: enabled && !!(tags.length || words.length),
    gallery(item) {
      if (!enabled) return false;
      if (excluded.size && excluded.has(categoryKey(item.category))) return true;
      if (ids.includes(String(item.gid)) || uploaders.includes(norm(item.uploader))) return true;
      const values = item.tags || [];
      if (tags.length && values.some(tagHit)) return true;
      const title = norm(item.title) + '\n' + norm(item.titleJpn);
      return (
        has(titles, title) ||
        (words.length > 0 && has(words, [title, norm(item.uploader), ...values.map(norm)].join('\n')))
      );
    },
    comment(c) {
      if (!enabled) return false;
      const author = '@' + norm(c.author),
        body = norm(c.text);
      return comments.some((t) => (t.startsWith('@') ? t === author : body.includes(t)));
    },
  };
}

// 列表的一部分布局不提供页数或完整标签。以站点和画廊键隔离短期元数据，
// 保留标签名及显示字段，不保存 HTML、凭据、用户备注或收藏状态。
const metadata = new Map();
const querying = new Map();
export function resetMetadata() {
  metadata.clear();
  // 刷新/切号还必须隔离尚未返回的同键请求；全局 API 限流窗口仍要保留。
  for (const task of new Set(querying.values())) task.controller.abort();
  querying.clear();
}
const id = (b) => [b.site, b.gid, b.token].join('/');
function apply(b, supplement) {
  if (!supplement) return;
  b.tags = [...new Set([...(b.tags || []), ...supplement.tags])];
  for (const key of ['pages', 'uploader', 'titleJpn', 'posted']) {
    if (!b[key] && supplement[key]) b[key] = supplement[key];
  }
  b.language ||= b.tags.find((t) => t.startsWith('language:'))?.slice(9);
}
export function missingMetadata(items, checkTags, favorites) {
  const missing = [];
  for (const item of items) {
    const hit = metadata.get(id(item));
    if (hit && hit.expires > Date.now()) apply(item, hit.data);
    else if (checkTags || (favorites && !item.pages)) missing.push(item);
  }
  return missing;
}

// 按 API 上限每批 25 本。全局合计 4 批后留出 5 秒，快速翻页也不能无节制发请求。
// 离开页面会立即取消等待及在途请求，不让旧结果写到另一个账号。
let batchTimes = [];
async function pace(signal) {
  signal.throwIfAborted();
  const now = Date.now();
  batchTimes = batchTimes.filter((t) => now - t < 5100);
  if (batchTimes.length === 4) {
    await new Promise((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(signal.reason);
      };
      const timer = setTimeout(
        () => {
          signal.removeEventListener('abort', abort);
          resolve();
        },
        5100 - now + batchTimes[0],
      );
      signal.addEventListener('abort', abort, { once: true });
    });
    return pace(signal);
  }
  batchTimes.push(now);
}
// 请求按批发送，按书共享。只把新键计入限流，同一批可以被多个列表订阅。
// 返回值以稳定键关联，不能把首个列表里的对象引用交给另一个列表的 rows.get()。
function query(batch, service) {
  const controller = new AbortController();
  const task = { controller, clients: new Set() };
  for (const b of batch) querying.set(id(b), task);
  task.result = (async () => {
    const { signal } = controller;
    try {
      await pace(signal);
      signal.throwIfAborted();
      const rank = () => {
        let best = 5;
        for (const { priority } of task.clients) {
          best = Math.min(best, typeof priority === 'function' ? priority() : priority);
        }
        return best;
      };
      const rows = await service.metadata(batch, signal, rank);
      signal.throwIfAborted();
      const result = new Map();
      for (const [b, data] of rows) {
        const key = id(b);
        result.set(key, data);
        metadata.set(key, { data, expires: Date.now() + 300000 });
        if (metadata.size > 750) metadata.delete(metadata.keys().next().value);
      }
      return result;
    } catch {
      // 仅当前请求缺失，已完成的批次照常展示；取消则由订阅方退出，不显示为失败。
      if (signal.aborted) throw signal.reason;
      return new Map();
    } finally {
      for (const b of batch) if (querying.get(id(b)) === task) querying.delete(id(b));
    }
  })();
  return task;
}
function subscribe(task, signal, priority) {
  return new Promise((resolve, reject) => {
    const client = { priority };
    task.clients.add(client);
    const leave = () => {
      task.clients.delete(client);
      if (!task.clients.size) task.controller.abort();
      reject(signal.reason);
    };
    signal.addEventListener('abort', leave, { once: true });
    task.result.then(resolve, reject).finally(() => signal.removeEventListener('abort', leave));
    if (task.clients.size > 1) globalThis.window?.dispatchEvent(new Event('shiori:priority'));
  });
}

// 默认按列表顺序（即首屏优先）。调用方可提供实时可见性判断，滚动后下批优先
// 补齐眼前的条目；不改变原数组，也不让排序引入重复请求。
export async function hydrate(
  items,
  service,
  signal,
  update,
  { visible, priority = service.priority ?? 1 } = {},
) {
  const rest = [...items];
  while (rest.length) {
    signal.throwIfAborted();
    if (visible) {
      const front = new Set(rest.filter(visible));
      rest.sort((a, b) => Number(front.has(b)) - Number(front.has(a)));
    }
    const batch = rest.splice(0, 25);
    const jobs = new Set(),
      missing = new Map(),
      data = new Map();
    for (const b of batch) {
      const key = id(b),
        cached = metadata.get(key),
        task = querying.get(key);
      if (cached?.expires > Date.now()) data.set(key, cached.data);
      else if (task && !task.controller.signal.aborted) jobs.add(task);
      else missing.set(key, b);
    }
    if (missing.size) jobs.add(query([...missing.values()], service));
    const results = await Promise.all([...jobs].map((job) => subscribe(job, signal, priority)));
    signal.throwIfAborted();
    for (const rows of results) for (const [key, value] of rows) data.set(key, value);
    const found = new Map();
    for (const b of batch) {
      const row = data.get(id(b));
      if (!row) continue;
      apply(b, row);
      found.set(b, row);
    }
    update(batch, found);
  }
}
