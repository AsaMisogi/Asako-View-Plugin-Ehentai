import { api, get, put, record, keyOf, summary, invalidateCatalog, supportsFavoriteSession } from './library.js';
import { h, btn, select, modal, dismiss, attempt, errorText } from './ui.js';
import { translator, htmlLocale } from './i18n.js';

const t = translator({
  收藏日期: ['Date added', '登録日'],
  阅读日期: ['Last read', '閲覧日'],
  发布日期: ['Date posted', '投稿日'],
  站点顺序: ['Site order', 'サイト順'],
  '阅读 {0}': ['Read {0}', '閲覧 {0}'],
  暂无阅读记录: ['Not yet read', '未読'],
  '发布 {0}': ['Posted {0}', '投稿 {0}'],
  '站点返回了重复的翻页链接，请刷新收藏列表。': [
    'The site returned a duplicate page link. Refresh Favorites.',
    '同じページへのリンクが返されました。お気に入りを再読み込みしてください。',
  ],
  '站点排序已变化，请刷新收藏列表后重新合并。': [
    'The site changed the sort order. Refresh Favorites before merging again.',
    'サイトの並び順が変わりました。お気に入りを再読み込みしてから、もう一度まとめてください。',
  ],
  '站点返回了重复的收藏页，请刷新后重新合并。': [
    'The site returned a duplicate page. Refresh Favorites before merging again.',
    '同じページが返されました。お気に入りを再読み込みしてから、もう一度まとめてください。',
  ],
  '正在载入相邻的收藏页…': ['Loading more favorites…', 'お気に入りを追加で読み込み中…'],
  合并多页排序: ['Sort across pages', '複数ページをまとめて並べ替え'],
  取消: ['Cancel', 'キャンセル'],
  '已载入 {0} 页，共 {1} 项。': ['Pages loaded: {0} · Total items: {1}', '{0} ページ読み込み済み・計 {1} 件'],
  '网站暂未提供{0}顺序，已保留当前列表。': [
    'The site did not sort by “{0}”. Your current list is unchanged.',
    'サイトから「{0}」順の一覧を取得できませんでした。現在の一覧をそのまま表示します。',
  ],
  '站点没有切换顺序。请使用支持站点会话的新版 AsakoView 和网页登录。': [
    'The site did not change the order. Update AsakoView to a version with site sessions and sign in through the web login window.',
    'サイトの並び順が変わりませんでした。サイトセッションに対応した AsakoView に更新し、ウェブログインをお試しください。',
  ],
  全部收藏夹: ['All folders', 'すべてのフォルダー'],
  '收藏夹 {0}': ['Folder {0}', 'フォルダー {0}'],
  收藏夹: ['Folders', 'フォルダー'],
  云端: ['Online', 'クラウド'],
  本机: ['Local', '本機'],
  '将「{0}」设为云端收藏夹': ['Use “{0}” online', '「{0}」をクラウドに設定'],
  '先选一个云端收藏夹，之后勾选的分组只保存在本机。': [
    'The first folder syncs online. Additional folders are saved only on this device.',
    '最初のフォルダーはサイトに、追加のフォルダーはこの端末だけに保存します。',
  ],
  '「{0}」同步到云端，其余分组只保存在本机。': [
    '“{0}” syncs online. Other folders are saved only on this device.',
    '「{0}」はサイトに、他のフォルダーはこの端末だけに保存します。',
  ],
  云端收藏夹: ['Favorites folder', 'お気に入りフォルダー'],
  云端收藏排序: ['Sort favorites', 'お気に入りの並べ替え'],
  '正在获取{0}顺序…': ['Sorting by “{0}”…', '「{0}」順で読み込み中…'],
  重试: ['Retry', '再試行'],
  '按站点的收藏时间重新分页，网站也可能记住该顺序': [
    'Reload pages in the order you added favorites. The site may remember this setting.',
    '登録日時順に読み込み直します。サイト側にも並び順が保存される場合があります。',
  ],
  升序: ['Ascending', '昇順'],
  降序: ['Descending', '降順'],
  '已合并全部 {0} 页': ['All pages merged ({0})', '全 {0} ページを結合済み'],
  '仅对已合并的 {0} 页排序': ['Sorting only the {0} merged pages', '結合した {0} ページのみ並べ替え'],
  仅对本页排序: ['Sorting this page only', 'このページのみ並べ替え'],
  按站点顺序翻页: ['Pages follow the site order', 'サイトの表示順で読み込みます'],
  本机无阅读记录的排在最后: [
    'Galleries not read on this device appear last',
    'この端末で未読の作品は最後に表示します',
  ],
  '本机暂无这些画廊的阅读记录，保留站点顺序': [
    'No reading history on this device for these galleries. Showing the site order.',
    'この端末には該当する閲覧履歴がないため、サイトの表示順を使います',
  ],
  '合并排序（最多再加载 {0} 页）': [
    'Merge and sort (up to {0} more)',
    'さらに最大 {0} ページをまとめて並べ替え',
  ],
  按发布日期重新分页: ['Reload by date posted', '投稿日順で再読み込み'],
});

const names = { favorited: '收藏日期', seen: '阅读日期', posted: '发布日期' };
const batchSize = 5,
  maxPages = 20;
const preference = (site) => 'favoriteSort.' + site;

// 站点每本书只有一个 favcat；向同一本书连续 POST 会搬家，不会新增副本。
// 只有主动多选才落盘。每本独立存储，避免两个标签同时保存不同书时相互覆盖。
// 不复制云端分组、备注或临时签名链接，也不能把本机记录当成云端已收藏的凭据。
const extraKey = (member, b) => 'favoriteExtra.' + member + '.' + keyOf(b);
export function extraFolders(member, b) {
  return get(extraKey(member, b))?.folders?.filter((i) => i !== b.favcat) || [];
}
export function saveExtraFolders(member, b, folders) {
  const key = extraKey(member, b);
  if (!folders.length) return put(key, null);
  const item = summary(b);
  if (/[?#]/.test(item.cover)) delete item.cover;
  put(key, { item, folders });
}

// 只在打开具体收藏夹时补入本机项；全部收藏已有云端原件。带查询的结果仍由网站
// 判断（含备注、评论等非本机字段）。绝不把本机项拼进站点游标、总数或排序缓存。
export function extraFavorites(member, { site, favcat, query, data }) {
  if (!member || !/^\d$/.test(favcat) || query) return [];
  const namespace = 'shiori.1.';
  const prefix = namespace + 'favoriteExtra.' + member + '.' + site + '-';
  const known = new Set(data.items.map((b) => b.gid));
  const result = [];
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(prefix)) continue;
    const row = get(key.slice(namespace.length));
    if (row?.folders?.includes(+favcat) && !known.has(row.item.gid)) {
      result.push({ ...row.item, localFavorite: true });
      known.add(row.item.gid);
    }
  }
  return result;
}

// 勾选顺序决定云端位置；取消主分组时，首个仍勾选的分组接替。也可点「本机」
// 直接互换主次。更新原节点，避免连续勾选或用空格操作时丢焦点。
export function folderPicker(info, extras, save) {
  const selected = new Set(info.favcat == null ? extras : [info.favcat, ...extras]);
  const grid = h('div', 'folder-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', t('收藏夹'));
  const hint = h('p', 'muted folder-hint');
  hint.setAttribute('aria-live', 'polite');
  const choices = Array.from({ length: 10 }, (_, i) => {
    const name = info.favNames[i] || t('收藏夹 {0}', i);
    const box = h('input');
    box.type = 'checkbox';
    box.value = String(i);
    box.checked = selected.has(i);
    box.onchange = () => {
      if (box.checked) selected.add(i);
      else selected.delete(i);
      reflect();
    };
    const label = h('label', 'check', box, h('span', 'ellipsis', name));
    label.title = name;
    const promote = btn(t('本机'), null, () => {
      const rest = [...selected];
      selected.clear();
      selected.add(i);
      rest.forEach((cat) => selected.add(cat));
      reflect();
      box.focus({ preventScroll: true });
    }, 'folder-promote', t('将「{0}」设为云端收藏夹', name));
    const primary = h('strong', 'folder-primary', t('云端'));
    grid.append(h('div', 'folder-choice', label, primary, promote));
    return { name, primary, promote };
  });
  function reflect() {
    const [cloud] = selected;
    save.disabled = cloud == null;
    hint.textContent = cloud == null
      ? t('先选一个云端收藏夹，之后勾选的分组只保存在本机。')
      : t('「{0}」同步到云端，其余分组只保存在本机。', choices[cloud].name);
    choices.forEach(({ primary, promote }, i) => {
      primary.hidden = i !== cloud;
      promote.hidden = i === cloud || !selected.has(i);
    });
  }
  reflect();
  return { content: h('div', 'stack', hint, grid), value: () => [...selected] };
}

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

// 只有按本地发布日期排序时补全 posted 才会改变卡片位置；服务端顺序始终服从游标。
export function usesPostedOrder(route) {
  return route.data.favoriteOrder !== 'posted' && orderOf(route).by === 'posted';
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

export function favoriteItems(route, loaded) {
  const { by, asc } = orderOf(route);
  const siteOrder = by === 'site' || by === route.data.favoriteOrder;
  // 原地换序时沿用正在补全的对象，卡片与未完成的封面下载继续关联同一书目。
  const rows = route.data.items.map((source) => {
    const history = !loaded || by === 'seen' ? record(source) : null;
    const item = loaded ? loaded.get(source.gid) : withMetadata(source, history.item);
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

// 面板切换语言后重新选择日期格式，但每种语言只需构造一次格式器。
const dateFormats = new Map();
function localTime(seen) {
  const lang = htmlLocale();
  if (!dateFormats.has(lang))
    dateFormats.set(
      lang,
      new Intl.DateTimeFormat(lang, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    );
  return dateFormats.get(lang).format(seen);
}
export function favoriteDate(item, history) {
  if (get(preference(item.site), null)?.by === 'seen')
    return readTime(history) ? t('阅读 {0}', localTime(history.seen)) : t('暂无阅读记录');
  return item.posted ? t('发布 {0}', item.posted) : '';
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
    if (visited.has(url)) throw new Error(t('站点返回了重复的翻页链接，请刷新收藏列表。'));
    visited.add(url);
    signal.throwIfAborted();
    const page = await service.list({ feed: 'favorites', url }, signal);
    signal.throwIfAborted();
    if (page.favoriteOrder !== data.favoriteOrder)
      throw new Error(t('站点排序已变化，请刷新收藏列表后重新合并。'));
    const fresh = page.items.filter((item) => !ids.has(item.gid));
    if (!fresh.length && page.items.length) throw new Error(t('站点返回了重复的收藏页，请刷新后重新合并。'));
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
  const status = h('p', 'muted', t('正在载入相邻的收藏页…'));
  status.setAttribute('aria-live', 'polite');
  const signal = modal(t('合并多页排序'), status, [btn(t('取消'), null, dismiss)]);
  // 合并动作新开了进度窗，错误只归这个窗口；关闭/换窗后由信号静默丢弃。
  let data;
  try {
    data = await mergeFavorites(r, api(r.site), signal, ({ pagesLoaded, items }) => {
      status.textContent = t('已载入 {0} 页，共 {1} 项。', pagesLoaded, items.length);
    });
  } catch (error) {
    if (!signal.aborted) status.textContent = errorText(error);
    return;
  }
  if (signal.aborted) return;
  dismiss();
  r.data = data;
  r.scroll = 0;
  draw();
}

// 只在本页缺少真实收藏顺序时才请求站点。取 302 落地后的页面作为唯一结果；
// 即便请求中途取消，服务端也可能已经切序，旧游标不能再用于下一次导航。
export async function applyFavoriteOrder(route, by, service, signal, stack, asc = false) {
  signal.throwIfAborted();
  let data;
  try {
    data = await service.orderFavorites(by, route, signal);
  } finally {
    invalidateCatalog();
    for (const old of stack) {
      if (old.feed === 'favorites' && !old.book && old.site === route.site) {
        delete old.data;
        delete old.url;
        old.scroll = 0;
      }
    }
  }
  signal.throwIfAborted();
  if (data.favoriteOrder !== by) {
    const reason = supportsFavoriteSession()
      ? t('网站暂未提供{0}顺序，已保留当前列表。', t(names[by]))
      : t('站点没有切换顺序。请使用支持站点会话的新版 AsakoView 和网页登录。');
    throw new Error(reason);
  }
  put(preference(route.site), { by, asc });
  return data;
}

// 文件夹可在远端回包前操作。名称稍后写回原 option，不替换焦点或用户已经选好的值。
export function favoriteFolder(r, go) {
  const options = { '': t('全部收藏夹') };
  for (let i = 0; i < 10; i++) options['f' + i] = r.data?.favNames?.[i] || t('收藏夹 {0}', i);
  const folder = select(options, r.favcat != null ? 'f' + r.favcat : '', (v) =>
    go({ feed: 'favorites', site: r.site, query: r.query, favcat: v ? v.slice(1) : null }),
  );
  folder.setAttribute('aria-label', t('云端收藏夹'));
  return folder;
}
export function favoriteTools(r, tools, { go, draw, stack, signal, reorder }) {
  const { data } = r;
  const folder = tools.querySelector('select') || favoriteFolder(r, go);
  for (let i = 0; i < 10; i++) {
    const label = data.favNames?.[i];
    if (label) folder.options[i + 1].text = label;
  }
  tools.classList.add('favorite-tools');
  let { by, asc } = orderOf(r);
  const modes = data.favoriteOrder ? names : { site: '站点顺序', ...names };
  const sort = h('div', 'favorite-sort');
  sort.setAttribute('role', 'group');
  sort.setAttribute('aria-label', t('云端收藏排序'));
  const scope = h('div', 'favorite-scope muted');
  scope.setAttribute('aria-live', 'polite');
  const buttons = new Map();
  let direction, pending;

  function cancel() {
    if (!pending) return;
    pending.controller.abort();
    buttons.get(pending.key).removeAttribute('aria-busy');
    pending = null;
  }
  // 加载中不清空画廊、不锁住工具栏。进入详情、切换账号或再选别的顺序会取消本次结果。
  async function requestOrder(key) {
    if (pending?.key === key) return;
    cancel();
    const controller = new AbortController();
    const active = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const route = { feed: 'favorites', site: r.site, query: r.query, favcat: r.favcat };
    pending = { key, controller };
    buttons.get(key).setAttribute('aria-busy', 'true');
    scope.replaceChildren(
      h('span', '', t('正在获取{0}顺序…', t(names[key]))),
      btn(
        t('取消'),
        null,
        () => {
          cancel();
          reflect();
        },
        'link',
      ),
    );
    try {
      const result = await applyFavoriteOrder(route, key, api(r.site), active, stack, asc);
      if (!active.aborted) go({ ...route, data: result }, true);
    } catch (e) {
      if (active.aborted) return;
      cancel();
      scope.replaceChildren(
        h('span', '', errorText(e)),
        btn(t('重试'), 'refresh', () => requestOrder(key), 'link'),
      );
    }
  }
  function change(next, reverse) {
    if (next === 'favorited' && data.favoriteOrder !== next) return requestOrder(next);
    cancel();
    if (next !== by || reverse !== asc) {
      by = next;
      asc = reverse;
      put(preference(r.site), next === 'site' ? null : { by, asc });
      r.scroll = 0;
      reorder();
    }
    reflect();
  }
  for (const [key, title] of Object.entries(modes)) {
    const choice = btn(t(title), null, () => change(key, key !== 'site' && asc));
    if (key === 'favorited' && key !== data.favoriteOrder)
      choice.title = t('按站点的收藏时间重新分页，网站也可能记住该顺序');
    buttons.set(key, choice);
    sort.append(choice);
  }
  if (!folder.parentNode) tools.prepend(folder);
  folder.after(sort, scope);
  function reflect() {
    for (const [key, choice] of buttons) {
      choice.classList.toggle('active', key === by);
      choice.setAttribute('aria-pressed', String(key === by));
    }
    // 补页或后台核对时保留排序方向按钮的键盘焦点。
    if (by === 'site') direction?.remove();
    else {
      const label = asc ? t('升序') : t('降序');
      direction ??= btn(label, 'arrow', () => change(by, !asc));
      direction.className = 'btn outline ' + (asc ? 'asc' : 'desc');
      direction.lastChild.data = direction.title = label;
      direction.setAttribute('aria-label', label);
      if (!direction.parentNode) scope.before(direction);
    }
    tools.classList.toggle('show-dates', by === 'seen' || by === 'posted');
    scope.replaceChildren();
    const canLoad = !!(data.prev || data.next);
    const partial = canLoad || data.total > data.items.length;
    const localOrder = by !== 'site' && (by !== data.favoriteOrder || asc);
    const info = [];
    if (!partial && data.pagesLoaded) info.push(t('已合并全部 {0} 页', data.pagesLoaded));
    else if (partial && localOrder)
      info.push(data.pagesLoaded ? t('仅对已合并的 {0} 页排序', data.pagesLoaded) : t('仅对本页排序'));
    else if (canLoad) info.push(t('按站点顺序翻页'));
    if (by === 'seen' && data.items.length)
      info.push(
        data.items.some((item) => readTime(record(item)))
          ? t('本机无阅读记录的排在最后')
          : t('本机暂无这些画廊的阅读记录，保留站点顺序'),
      );
    if (info.length) scope.append(h('span', '', info.join(' · ')));
    if (canLoad && localOrder && (data.pagesLoaded || 1) < maxPages) {
      const limit = Math.min(batchSize, maxPages - (data.pagesLoaded || 1));
      scope.append(
        btn(
          t('合并排序（最多再加载 {0} 页）', limit),
          'add',
          (e) => attempt(() => loadMore(r, draw), e.currentTarget),
          'link',
        ),
      );
    }
    if (partial && by === 'posted' && data.favoriteOrder !== 'posted')
      scope.append(btn(t('按发布日期重新分页'), 'cloud', () => requestOrder('posted'), 'link'));
  }
  reflect();
  return () => {
    if (!pending) reflect();
  };
}
