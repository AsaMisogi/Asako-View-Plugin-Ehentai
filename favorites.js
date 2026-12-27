import { api, get, put, record, invalidateCatalog } from './library.js';
import { favoriteOrderURL } from './site.js';
import { h, btn, select, modal, dismiss, attempt, spin, errorText } from './ui.js';

const names = { favorited: '收藏日期', seen: '阅读日期', posted: '发布日期' };
const batchSize = 5,
  maxPages = 20;
const preference = (site) => 'favoriteSort.' + site;

// 只有明确标注 Favorited Time 的站点顺序才能用于按收藏时间排序。
// 站外改了排序或换了账号，不自动写回旧设置。
function orderOf({ site, data }) {
  const saved = get(preference(site), null);
  if (
    saved &&
    (saved.by === 'seen' ||
      saved.by === 'posted' ||
      (saved.by === 'favorited' && data.favoriteOrder === 'favorited'))
  )
    return saved;
  return { by: data.favoriteOrder || 'site', asc: false };
}

function readTime(history) {
  return Number.isFinite(history.seen) && history.seen > 0 ? history.seen : null;
}

function postedTime(value) {
  if (!/^\d{4}-\d\d-\d\d(?:[ T]\d\d:\d\d(?::\d\d)?)?$/.test(value)) return null;
  const time = Date.parse(value.replace(' ', 'T') + 'Z');
  return Number.isFinite(time) ? time : null;
}

// 一些收藏页版式省略页数和标签。只补同一站点、编号、令牌留下的书目；
// 不将本地记录、排序或补全结果写回站点页缓存。
function withMetadata(item, saved) {
  if (!saved) return item;
  return {
    ...item,
    pages: item.pages || saved.pages || 0,
    tags: item.tags?.length ? item.tags : saved.tags || [],
    language: item.language || saved.language || '',
    uploader: item.uploader || saved.uploader || '',
    posted: item.posted || saved.posted || '',
    titleJpn: item.titleJpn || saved.titleJpn || '',
  };
}

export function favoriteItems(route) {
  const { by, asc } = orderOf(route);
  const siteOrder = by === 'site' || by === route.data.favoriteOrder;
  const rows = route.data.items.map((source) => {
    const history = record(source);
    const item = withMetadata(source, history.item);
    return { item, time: siteOrder ? null : by === 'seen' ? readTime(history) : postedTime(item.posted) };
  });
  if (siteOrder) {
    // 站点的排序比卡片上的日期更精确，时间相同或字段缺失时也不重排。
    if (asc) rows.reverse();
  } else {
    // 无时间的始终沉底；时间相同或都没有阅读记录时保留原顺序。
    rows.sort(({ time: a }, { time: b }) => {
      if (a === b) return 0;
      if (a == null) return 1;
      if (b == null) return -1;
      return asc ? a - b : b - a;
    });
  }
  return rows.map(({ item }) => item);
}

const localTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
export function favoriteDate(item, history) {
  if (get(preference(item.site), null)?.by === 'seen')
    return readTime(history) ? '阅读 ' + localTime.format(history.seen) : '暂无阅读记录';
  return item.posted ? '发布 ' + item.posted : '';
}

// 按原始游标分批展开，不能对已排好序的画廊再取首尾 gid 推算下一页。
// 从中间开始时优先向后，再向前补；全部成功后才交给视图，出错或取消可原地重试。
export async function mergeFavorites(route, service, signal, progress) {
  const { data } = route;
  const merged = { ...data, items: [...data.items], pagesLoaded: data.pagesLoaded || 1 };
  const ids = new Set(merged.items.map((item) => item.gid));
  const visited = new Set([route.url]);
  for (let i = 0; i < batchSize && merged.pagesLoaded < maxPages; i++) {
    const side = merged.next ? 'next' : 'prev';
    const url = merged[side];
    if (!url) break;
    if (visited.has(url)) throw new Error('站点返回了重复的翻页链接，请刷新收藏列表。');
    visited.add(url);
    signal.throwIfAborted();
    const page = await service.list({ feed: 'favorites', url }, signal);
    signal.throwIfAborted();
    if (page.favoriteOrder !== data.favoriteOrder)
      throw new Error('站点排序已变化，请刷新收藏列表后重新合并。');
    const fresh = page.items.filter((item) => !ids.has(item.gid));
    if (!fresh.length && page.items.length) throw new Error('站点返回了重复的收藏页，请刷新后重新合并。');
    for (const item of fresh) ids.add(item.gid);
    if (side === 'next') merged.items.push(...fresh);
    else merged.items.unshift(...fresh);
    merged[side] = page[side];
    merged.pagesLoaded++;
    progress(merged);
  }
  return merged;
}

async function loadMore(r, draw) {
  const status = h('p', 'muted', '正在载入相邻的收藏页…');
  status.setAttribute('aria-live', 'polite');
  const signal = modal('合并多页排序', status, [btn('取消', null, dismiss)]);
  const data = await mergeFavorites(r, api(r.site), signal, ({ pagesLoaded, items }) => {
    status.textContent = '已载入 ' + pagesLoaded + ' 页，共 ' + items.length + ' 项。';
  });
  if (signal.aborted) return;
  dismiss();
  r.data = data;
  r.scroll = 0;
  draw();
}

// 站点动作与之后的只读核对必须分开。即使核对失败，重试也只读收藏夹。
export async function applyFavoriteOrder(route, by, service, signal, stack) {
  const url = favoriteOrderURL(route.site, by);
  signal.throwIfAborted();
  try {
    await service.html(url, signal);
  } finally {
    invalidateCatalog();
    // 收藏页游标与排序绑定，旧页必须从第一个结果重读。详情页和其他书架不变。
    for (const old of stack) {
      if (old.feed === 'favorites' && !old.book) {
        delete old.data;
        delete old.url;
        old.scroll = 0;
      }
    }
  }
  signal.throwIfAborted();
  const data = await service.list(route, signal);
  signal.throwIfAborted();
  if (data.favoriteOrder !== by) throw new Error('站点未返回所选顺序，请重新载入收藏夹。');
  put(preference(route.site), { by, asc: false });
  return data;
}

function siteOrder(r, by, { go, stack }) {
  const route = { feed: 'favorites', site: r.site, query: r.query, favcat: r.favcat };
  const apply = btn(
    '更改站点排序',
    'cloud',
    async () => {
      const signal = modal('更改站点排序', spin('正在更新并核对站点排序…'));
      try {
        const data = await applyFavoriteOrder(route, by, api(r.site), signal, stack);
        dismiss();
        go({ ...route, data }, true);
      } catch (e) {
        if (signal.aborted) return;
        modal('未能确认站点排序', h('p', 'muted', errorText(e)), [
          btn('关闭', null, dismiss),
          btn(
            '重新载入收藏夹',
            'refresh',
            () => {
              dismiss();
              go(route, true);
            },
            'primary'
          ),
        ]);
      }
    },
    'primary'
  );
  modal(
    '更改站点排序？',
    h(
      'p',
      'muted',
      '将这个账号的云端收藏改为按' + names[by] + '降序排列。网页版也会受影响，当前搜索和收藏夹会保留。'
    ),
    [btn('取消', null, dismiss), apply]
  );
}

export function favoriteTools(r, tools, actions) {
  const { go, draw } = actions;
  const { data } = r;
  const options = { '': '全部收藏夹' };
  for (let i = 0; i < 10; i++) options['f' + i] = data.favNames[i] || '收藏夹 ' + i;
  const folder = select(options, r.favcat != null ? 'f' + r.favcat : '', (v) =>
    go({ feed: 'favorites', site: r.site, query: r.query, favcat: v ? v.slice(1) : null })
  );
  folder.setAttribute('aria-label', '云端收藏夹');
  tools.classList.add('favorite-tools');
  tools.append(folder);
  const { by, asc } = orderOf(r);
  const change = (next, reverse) => {
    if (next === 'favorited' && data.favoriteOrder !== next) return siteOrder(r, next, actions);
    put(preference(r.site), next === 'site' ? null : { by: next, asc: reverse });
    r.scroll = 0;
    draw();
  };
  const modes = data.favoriteOrder ? names : { site: '站点顺序', ...names };
  const sort = h('div', 'favorite-sort');
  sort.setAttribute('role', 'group');
  sort.setAttribute('aria-label', '云端收藏排序');
  for (const [key, title] of Object.entries(modes)) {
    const choice = btn(title, null, () => change(key, key !== 'site' && asc), key === by ? 'active' : '');
    choice.setAttribute('aria-pressed', String(key === by));
    sort.append(choice);
  }
  tools.append(sort);
  if (by !== 'site') {
    tools.append(
      btn(asc ? '升序' : '降序', 'arrow', () => change(by, !asc), 'outline ' + (asc ? 'asc' : 'desc'))
    );
  }
  if (by === 'seen' || by === 'posted') tools.classList.add('show-dates');
  const canLoad = !!(data.prev || data.next);
  const partial = canLoad || data.total > data.items.length;
  const localOrder = by !== 'site' && (by !== data.favoriteOrder || asc);
  const scope = h('div', 'favorite-scope muted');
  const info = [];
  if (!partial && data.pagesLoaded) info.push('已合并全部 ' + data.pagesLoaded + ' 页');
  else if (partial && localOrder)
    info.push(data.pagesLoaded ? '仅对已合并的 ' + data.pagesLoaded + ' 页排序' : '仅对本页排序');
  else if (canLoad) info.push('按站点顺序翻页');
  if (by === 'seen' && data.items.length)
    info.push(
      data.items.some((item) => readTime(record(item)))
        ? '本机无阅读记录的排在最后'
        : '本机暂无这些画廊的阅读记录，保留站点顺序'
    );
  if (info.length) scope.append(h('span', '', info.join(' · ')));
  if (canLoad && data.pagesLoaded >= maxPages) scope.append('合并已达 ' + maxPages + ' 页，请用翻页继续');
  else if (canLoad && localOrder) {
    const limit = Math.min(batchSize, maxPages - (data.pagesLoaded || 1));
    scope.append(
      btn(
        '合并排序（最多再加载 ' + limit + ' 页）',
        'add',
        (e) => attempt(() => loadMore(r, draw), e.currentTarget),
        'link'
      )
    );
  }
  if (by === 'posted' && data.favoriteOrder !== 'posted')
    scope.append(btn('让站点按发布日期排序', 'cloud', () => siteOrder(r, 'posted', actions), 'link'));
  if (scope.childNodes.length) tools.append(scope);
}
