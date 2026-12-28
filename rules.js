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
export const ruleFields = {
  blockedTags: ['标签', '每行一个，如 artist:example 或 landscape。省略前缀时匹配任意命名空间。'],
  blockedUploaders: ['上传者', '每行一个完整的上传者名称，忽略大小写。'],
  blockedTitles: ['标题', '每行一个标题关键词，同时检查原题和日文标题。'],
  blockedIds: ['画廊', '每行一个画廊编号，两个站点均生效。'],
  block: ['综合关键词', '在标题、上传者和标签中查找。旧版屏蔽词保存在这里。'],
  blockedComments: ['评论', '每行一个评论关键词；以 @ 开头则屏蔽该用户的评论。'],
  blockedCategories: ['分类', '勾选要隐藏的分类。它们在搜索、热门榜和云端收藏中都会被隐藏。'],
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
export const resetMetadata = () => metadata.clear();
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
export async function hydrate(items, service, signal, update) {
  for (let i = 0; i < items.length; i += 25) {
    await pace(signal);
    const batch = items.slice(i, i + 25);
    const found = await service.metadata(batch, signal);
    signal.throwIfAborted();
    for (const [b, data] of found) {
      apply(b, data);
      metadata.set(id(b), { data, expires: Date.now() + 300000 });
      if (metadata.size > 750) metadata.delete(metadata.keys().next().value);
    }
    update(batch, found);
  }
}
