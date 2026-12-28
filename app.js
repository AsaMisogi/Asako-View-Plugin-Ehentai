import { parseGalleryURL, galleryURL } from './site.js';
import { filters, filterSummary, snapshot, sameSearch, editGalleryFilters } from './search.js';
import { openReader } from './reader.js';
import { favoriteTools, favoriteItems, favoriteDate } from './favorites.js';
import { compileRules, ruleFields, rulesOf, missingMetadata, hydrate, resetMetadata } from './rules.js';
import {
  get,
  put,
  configure,
  prefs,
  keyOf,
  record,
  allBooks,
  patchBook,
  remember,
  toggleMark,
  summary,
  titleOf,
  api,
  invoke,
  sessionCookie,
  isManual,
  thumb,
  previewBlob,
  pageUsage,
  clearCache,
  coverUsage,
  invalidateCatalog,
  Book,
  Downloads,
  trimCache,
} from './library.js';
import {
  $,
  h,
  icon,
  btn,
  input,
  select,
  check,
  group,
  row,
  spin,
  empty,
  toast,
  errorText,
  attempt,
  problem,
  dismiss,
  modal,
  confirm,
} from './ui.js';

const shell = $('#shell'),
  page = $('#page'),
  rail = $('#rail'),
  bar = $('#toolbar'),
  reader = $('#reader');
const names = { eh: 'E-Hentai', ex: 'ExHentai' };
const feeds = {
  home: ['最新发布', 'home'],
  popular: ['热门', 'fire'],
  toplist: ['排行榜', 'rank'],
  watched: ['关注更新', 'watch'],
  favorites: ['云端收藏', 'heart'],
  shelf: ['旧版收藏记录', 'history'],
  history: ['阅读历史', 'history'],
  marks: ['书签', 'mark'],
  downloads: ['下载管理', 'down'],
  tags: ['关注标签', 'tag'],
};
const categories = [
  [2, 'Doujinshi', '同人志'],
  [4, 'Manga', '漫画'],
  [8, 'Artist CG', '画师 CG'],
  [16, 'Game CG', '游戏 CG'],
  [512, 'Western', '西方'],
  [256, 'Non-H', '非成人'],
  [32, 'Image Set', '图集'],
  [64, 'Cosplay', '角色扮演'],
  [128, 'Asian Porn', '亚洲真人'],
  [1, 'Misc', '其他'],
];
const category = (value) =>
  categories.find(([, en]) => en.toLowerCase() === value?.toLowerCase())?.[2] || value;
const lang = (value) =>
  ({ chinese: '中文', english: '英语', japanese: '日语', korean: '韩语', spanish: '西班牙语' })[
    value?.toLowerCase()
  ] || value;
const local = (feed) => ['shelf', 'history', 'marks', 'downloads'].includes(feed);
const current = () => prefs.site;
const path = (feed) => ({ feed, site: current(), exclude: prefs.exclude });
const text = (...parts) => parts.filter(Boolean).join(' · ');
const info = (label, value) => h('span', 'metric', h('small', '', label), value ?? '—');
const buttons = (...items) => h('div', 'actions', ...items);
const sub = (name, ...content) => h('div', 'bar', h('h2', '', name), ...content);
const toTag = (tag) => (tag.includes(':') ? tag.replace(/^([^:]+):(.+)$/, '$1:"$2$"') : '"' + tag + '"');
let me = {},
  here,
  stack = [],
  scope,
  images,
  restoreFocus,
  stopReading,
  pop,
  searchTip,
  tipTimer;
const tasks = new Downloads(downloadUpdate);
const stored = () =>
  get('quick', [])
    .filter((s) => typeof s?.query === 'string')
    .map((s) => (s.tag || s.exclude != null ? s : { ...s, exclude: prefs.exclude }));
const pinned = (r) => stored().some((x) => sameSearch(x, r));
function changeSite(site) {
  // 站点切换不清除登录、收藏或两个站点各自的图片缓存。跨站不能沿用列表游标。
  if (site === current()) return;
  invalidateCatalog();
  configure({ site });
  stack = [];
  // 同站点列表的游标不能跨站使用；只重放可移植的检索条件和收藏夹编号。
  const feed = here.book ? 'home' : here.feed;
  const next =
    feed === 'favorites' && me.loggedIn
      ? { ...path(feed), query: here.query, favcat: here.favcat }
      : !here.book && (feed === 'home' || feed === 'watched')
        ? { ...path(feed), ...filters(here), query: here.query, searchRoute: here.searchRoute }
        : path('home');
  go(next, true);
}
function siteButtons() {
  const picker = h('div', 'site-selector');
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', '画廊站点');
  for (const [code, label] of Object.entries(names)) {
    const active = code === current();
    const button = btn(
      label,
      null,
      () => {
        if (active) return;
        dismiss();
        changeSite(code);
      },
      active ? 'active' : '',
      '切换到 ' + label,
    );
    button.setAttribute('aria-pressed', String(active));
    picker.append(button);
  }
  return picker;
}
function brand() {
  return h(
    'div',
    'brand',
    h('div', 'logo', icon('eh', 24)),
    h('div', 'identity', h('strong', '', 'ASV-Hentai'), h('small', 'muted', names[current()])),
  );
}
function navigation() {
  rail.replaceChildren();
  const site = btn(
    '',
    null,
    () => {
      modal(
        '选择站点',
        h(
          'div',
          'stack',
          ...Object.entries(names).map(([code, n]) =>
            btn(
              n,
              code === current() ? 'tick' : 'book',
              () => {
                dismiss();
                changeSite(code);
              },
              'option',
            ),
          ),
          h('p', 'muted', 'ExHentai 仅对有访问权限的账号开放。'),
        ),
        [btn('账号设置', 'user', account)],
      );
    },
    'switch',
    '切换 E / Ex 站点',
  );
  site.replaceChildren(brand(), icon('caret', 16));
  const list = h('div', 'rail-items');
  const add = (ids) =>
    ids.forEach((id) => {
      const [name, symbol] = feeds[id];
      const active = here.feed === id && (!here.query || id === 'favorites');
      const b = btn(name, symbol, () => go(path(id)), active ? 'active' : '');
      if (id === 'downloads') {
        const total = tasks.queue.length + Number(!!tasks.active);
        b.append(h('span', 'badge', total || ''));
      }
      list.append(b);
    });
  add(['home', 'popular', 'toplist', 'watched', 'favorites']);
  list.append(h('p', 'section-label', '我的书架'));
  add(['history', 'marks', 'downloads', 'tags']);
  list.append(
    btn('搜索历史', 'search', () => searchHub()),
    btn('标签收藏', 'pin', () => searchHub('tags')),
    btn('全局屏蔽', 'blind', blockPanel),
  );
  const shortcuts = stored();
  list.append(
    h(
      'div',
      'section-label quick-header',
      '快捷搜索',
      btn('管理', null, () => searchHub('quick'), 'link', '管理快捷搜索'),
    ),
    ...shortcuts.map((s) => {
      const b = btn('', s.tag ? 'tag' : 'pin', () => runShortcut(s), 'shortcut', shortcutTitle(s));
      b.append(h('span', 'ellipsis', shortcutTitle(s)));
      b.title = shortcutDetail(s) || shortcutTitle(s);
      return b;
    }),
  );
  rail.append(
    site,
    siteButtons(),
    list,
    h(
      'div',
      'rail-footer',
      btn(me.loggedIn ? '已登录' : '登录', 'user', account, '', me.loggedIn ? '管理账号' : '登录'),
      btn('', 'settings', settings, '', '设置'),
    ),
  );
}
function closeSuggestions() {
  clearTimeout(tipTimer);
  searchTip?.abort();
  // 移除获得焦点的建议会同步触发 focusout，先断开引用，避免重复移除。
  const tip = pop;
  pop = null;
  tip?.remove();
}
const recent = () => (prefs.history ? get('search', []).filter((s) => typeof s === 'string') : []);
const forget = (q) =>
  put(
    'search',
    recent().filter((s) => s !== q),
  );
const shortcutTitle = (s) => s.name || s.tag || s.query || filterSummary(s, categories) || '全部画廊';
const shortcutDetail = (s) =>
  text(s.name && (s.tag || s.query), s.feed === 'watched' && '关注更新', filterSummary(s, categories));
function submitSearch(r) {
  closeSuggestions();
  const item = parseGalleryURL(r.query);
  if (item) return details(item);
  if (r.query && prefs.history)
    put('search', [r.query, ...recent().filter((x) => x !== r.query)].slice(0, 50));
  go({ ...r, searchRoute: true });
}
// 画廊和关注更新各自记住最近实际应用的筛选。只保存选项，不记录关键词、
// 画廊或账号。切换到收藏夹时不拼接站点不支持的参数。
const savedFilters = (feed) => filters(get('filters.' + feed, { exclude: prefs.exclude }));
function searchFilters(feed) {
  return !here.book && here.feed === feed && here.searchRoute ? filters(here) : savedFilters(feed);
}
function applyFilters(route) {
  put('filters.' + route.feed, filters(route));
  submitSearch({ ...path(route.feed), ...route });
}
function search(q, global = false) {
  const feed = !global && ['favorites', 'watched'].includes(here.feed) && !here.book ? here.feed : 'home';
  const base = feed === 'favorites' ? { favcat: here.favcat } : searchFilters(feed);
  submitSearch({ ...path(feed), ...base, query: q.trim() });
}
function runShortcut(s) {
  // 固定搜索重放当时的条件，普通历史词仍沿用当前页面的筛选。
  submitSearch({ ...path('home'), ...snapshot(s) });
}
function updateShortcuts(items) {
  put('quick', items);
  navigation();
  $('.pin-search')?.replaceWith(pinButton(here));
}
function pinButton(r) {
  const fixed = pinned(r);
  return btn(
    fixed ? '取消固定' : '固定搜索',
    'pin',
    () => {
      const list = stored().filter((s) => !sameSearch(s, r));
      if (!fixed) list.unshift(snapshot(r));
      updateShortcuts(list);
      toast(fixed ? '已取消固定' : '已保存到快捷搜索');
    },
    'outline pin-search',
  );
}
const isSavedTag = (tag) => pinned({ tag });
function toggleSavedTag(tag) {
  const added = !isSavedTag(tag);
  const list = stored().filter((s) => !sameSearch(s, { tag }));
  if (added) list.unshift({ tag, query: toTag(tag) });
  updateShortcuts(list);
  toast(added ? '已加入标签收藏' : '已取消收藏标签');
}
function searchHub(tab = 'history') {
  closeSuggestions();
  shell.classList.remove('expanded');
  const labels = { history: '搜索历史', quick: '快捷搜索', tags: '标签收藏' };
  const tabs = h(
    'div',
    'tabs',
    ...Object.entries(labels).map(([key, label]) =>
      btn(label, null, () => searchHub(key), tab === key ? 'current' : ''),
    ),
  );
  const history = tab === 'history';
  const tags = tab === 'tags';
  const list = h('div', 'hub-list');
  const items = history ? recent().map((query) => ({ query })) : stored().filter((s) => !!s.tag === tags);
  const again = () => {
    const scroll = list.scrollTop;
    searchHub(tab);
    $('.hub-list').scrollTop = scroll;
  };
  const remove = (s) => {
    if (history) {
      forget(s.query);
      return again();
    }
    modal(tags ? '取消收藏标签？' : '删除快捷搜索？', h('p', 'muted', shortcutTitle(s)), [
      btn('取消', null, again),
      btn(
        '删除',
        null,
        () => {
          updateShortcuts(stored().filter((x) => !sameSearch(x, s)));
          again();
        },
        'danger',
      ),
    ]);
  };
  const rename = (s) => {
    const field = input('显示名称', shortcutTitle(s));
    field.maxLength = 80;
    const save = btn(
      '保存',
      'tick',
      () => {
        const name = field.value.trim();
        if (!name) return problem('请输入名称。');
        updateShortcuts(stored().map((x) => (sameSearch(x, s) ? { ...x, name } : x)));
        again();
      },
      'primary',
    );
    field.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) save.click();
    };
    modal(
      '重命名',
      h('div', 'stack', field, h('small', 'muted', s.tag || s.query || filterSummary(s, categories))),
      [btn('取消', null, again), save],
    );
    field.select();
  };
  const fill = (s) => {
    dismiss();
    const field = $('#query');
    field.value = tags ? [field.value.trim(), s.query].filter(Boolean).join(' ') : s.query;
    field.focus();
    closeSuggestions();
  };
  for (const s of items) {
    const title = shortcutTitle(s);
    const detail = shortcutDetail(s);
    const open = btn(
      '',
      history ? 'history' : tags ? 'tag' : 'pin',
      () => {
        dismiss();
        history ? search(s.query) : runShortcut(s);
      },
      'hub-open',
      title,
    );
    open.append(
      h(
        'span',
        'hub-caption',
        h('span', 'ellipsis', title),
        detail && detail !== title && h('small', '', detail),
      ),
    );
    list.append(
      h(
        'div',
        'hub-item',
        open,
        (history || tags) &&
          btn('', tags ? 'add' : 'arrow', () => fill(s), '', tags ? '追加到搜索框' : '填入搜索框'),
        !history &&
          btn(
            '',
            'up',
            () => {
              updateShortcuts([s, ...stored().filter((x) => !sameSearch(x, s))]);
              searchHub(tab);
            },
            '',
            '移到顶部',
          ),
        !history && btn('重命名', null, () => rename(s), 'link'),
        btn('', history ? 'close' : 'trash', () => remove(s), '', history ? '删除此记录' : '删除'),
      ),
    );
  }
  if (!items.length)
    list.append(
      h(
        'p',
        'muted hub-empty',
        history
          ? prefs.history
            ? '暂无搜索历史'
            : '已关闭历史记录，旧记录不会在这里显示。'
          : tags
            ? '在详情页点击标签，选择收藏，就能在这里再次搜索。'
            : '搜索或筛选画廊后，点击「固定搜索」保存当前条件。',
      ),
    );
  const footer = [];
  if (history && get('search', []).length)
    footer.push(
      btn(
        '清空搜索历史',
        'trash',
        () => {
          modal('清空搜索历史？', h('p', 'muted', '阅读历史、快捷搜索和标签收藏都会保留。'), [
            btn('取消', null, again),
            btn(
              '清空',
              null,
              () => {
                put('search', null);
                again();
              },
              'danger',
            ),
          ]);
        },
        'outline',
      ),
    );
  modal('搜索管理', h('div', 'stack search-hub', tabs, list), footer, true);
}
function suggestions(field, remote = false) {
  closeSuggestions();
  const q = field.value.trim();
  const match = (s) => s.toLowerCase().includes(q.toLowerCase());
  const tip = (pop = h('div', 'suggestions'));
  const entries = h('div', 'suggestion-list');
  const add = (title, kind, action, detail) => {
    const b = btn('', kind, action, 'suggestion', title);
    b.append(h('span', 'ellipsis', title));
    if (detail && detail !== title) b.append(h('small', 'ellipsis', detail));
    entries.append(b);
  };
  for (const s of stored()
    .filter((s) => match(s.query) || match(shortcutTitle(s)))
    .slice(0, 3))
    add(shortcutTitle(s), s.tag ? 'tag' : 'pin', () => runShortcut(s), shortcutDetail(s));
  for (const s of recent()
    .filter((s) => s !== q && match(s))
    .slice(0, 5))
    add(s, 'history', () => search(s));
  tip.append(
    entries,
    h(
      'div',
      'suggestion-actions',
      btn('搜索历史', 'history', () => searchHub()),
      btn('快捷搜索', 'pin', () => searchHub('quick')),
      btn('标签收藏', 'tag', () => searchHub('tags')),
    ),
  );
  field.parentElement.append(tip);
  const part = q.split(/\s+/).at(-1);
  if (
    !remote ||
    !prefs.suggest ||
    part.length < 3 ||
    q.includes('://') ||
    part.includes('"') ||
    /favnote:/i.test(q)
  )
    return;
  const control = (searchTip = new AbortController());
  tipTimer = setTimeout(async () => {
    try {
      const tags = await api(current()).suggest(part, control.signal);
      if (tip.isConnected)
        for (const tag of tags.slice(0, 7))
          add(tag, 'tag', () => search(q.slice(0, -part.length) + toTag(tag)));
    } catch {
      /* 补全是可选增强，失败后仍可用回车搜索。 */
    }
  }, 400);
}
function hideCovers() {
  configure({ hidden: !prefs.hidden });
  toolbar();
  draw();
}
function toolbar() {
  closeSuggestions();
  const back = btn('', 'back', previous, '', '返回');
  back.disabled = !stack.length;
  const hint =
    here.feed === 'favorites' && !here.book ? '在当前云端收藏夹中搜索' : '搜索标题、标签或粘贴画廊链接';
  const field = input(hint, here.book ? '' : here.query || '', 'search');
  field.id = 'query';
  field.maxLength = 512;
  field.onfocus = () => suggestions(field);
  field.oninput = (e) => suggestions(field, !e.isComposing);
  const filtering =
    !here.book && here.feed === 'favorites'
      ? here.favcat != null
      : !!filterSummary(
          searchFilters(here.feed === 'watched' && !here.book ? 'watched' : 'home'),
          categories,
        );
  const holder = h(
    'div',
    'search',
    field,
    btn('', 'history', () => searchHub(), 'search-log', '历史与快捷搜索'),
    btn('', 'filter', () => filterPanel(field.value), filtering ? 'chosen' : '', '筛选与分区'),
    btn('', 'search', () => search(field.value), 'run-search', '搜索'),
  );
  holder.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      // 关闭建议时不能再触发全局的“返回上一页”。
      e.stopPropagation();
      e.preventDefault();
      if (e.target !== field) field.focus();
      closeSuggestions();
      field.blur();
    } else if (e.target === field && e.key === 'Enter') {
      e.preventDefault();
      search(field.value);
    } else if (pop && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const commands = [...pop.querySelectorAll('button')];
      const i = commands.indexOf(e.target);
      if (e.target !== field && i < 0) return;
      e.preventDefault();
      (commands[i + (e.key === 'ArrowDown' ? 1 : -1)] || field).focus();
    }
  };
  holder.addEventListener('focusout', (e) => {
    if (!holder.contains(e.relatedTarget)) closeSuggestions();
  });
  bar.replaceChildren(
    btn('', 'menu', () => shell.classList.toggle('expanded'), 'hamburger', '导航菜单'),
    back,
    btn('', 'refresh', refresh, '', '重新载入'),
    holder,
    h('div', 'spacer'),
    btn(
      '',
      prefs.hidden ? 'blind' : 'eye',
      hideCovers,
      '',
      prefs.hidden ? '显示封面与预览' : '隐藏封面与预览',
    ),
    btn(
      '',
      prefs.view === 'grid' ? 'list' : 'grid',
      () => {
        configure({ view: prefs.view === 'grid' ? 'list' : 'grid' });
        toolbar();
        draw();
      },
      'display',
      prefs.view === 'grid' ? '切换到列表' : '切换到网格',
    ),
  );
}
function filterPanel(q) {
  closeSuggestions();
  if (here.feed === 'favorites' && !here.book) {
    const list = { all: '全部收藏夹' };
    for (let i = 0; i < 10; i++) list['f' + i] = here.data?.favNames?.[i] || '收藏夹 ' + i;
    const fav = select(list, here.favcat != null ? 'f' + here.favcat : 'all');
    const query = input('搜索收藏夹', q, 'search');
    query.maxLength = 512;
    return modal(
      '筛选云端收藏',
      h(
        'div',
        'stack',
        row('收藏夹', fav),
        query,
        h('small', 'muted', '限定范围：title: 标题、tag: 标签、comment: 评论、favnote: 收藏备注。'),
      ),
      [
        btn(
          '应用筛选',
          'tick',
          () => {
            dismiss();
            submitSearch({
              ...path('favorites'),
              query: query.value.trim(),
              favcat: fav.value === 'all' ? null : fav.value.slice(1),
            });
          },
          'primary',
        ),
      ],
    );
  }
  const feed = here.feed === 'watched' && !here.book ? 'watched' : 'home';
  const start = { ...path(feed), ...searchFilters(feed), query: q };
  editGalleryFilters(start, categories, (result, save) => {
    if (save) configure({ exclude: result.exclude });
    dismiss();
    applyFilters(result);
  });
}

// 小型路由栈只留书目和滚动位置；销毁视图时立即撤销旧请求与图片 URL。
function go(next, replace = false) {
  if (here && !replace) {
    here.scroll = page.scrollTop;
    stack.push(here);
    if (stack.length > 20) stack.shift();
  }
  here = next;
  shell.classList.remove('expanded');
  navigation();
  toolbar();
  draw();
}
function previous() {
  if (stack.length) go(stack.pop(), true);
}
function refresh() {
  invalidateCatalog();
  resetMetadata();
  delete here.data;
  here.scroll = 0;
  draw();
}
// 长列表只保留视口附近的已解码封面。短距离回滚复用原 URL；走远后释放，
// 再次接近时从内存/磁盘缩略图缓存恢复。每个预览格有自己的裁切坐标。
const imageSources = new WeakMap();
function resetScope() {
  scope?.abort();
  images?.disconnect();
  scope = new AbortController();
  const active = scope.signal;
  const owned = new Map(),
    offscreen = new Set();
  function release(img) {
    const url = owned.get(img);
    if (url) URL.revokeObjectURL(url);
    owned.delete(img);
    img.removeAttribute('src');
  }
  active.addEventListener('abort', () => {
    for (const url of owned.values()) URL.revokeObjectURL(url);
    owned.clear();
    offscreen.clear();
  });
  async function show(img) {
    const source = imageSources.get(img);
    if (!source || owned.has(img) || source.loading || source.failed) return;
    const box = img.parentElement;
    source.loading = true;
    try {
      const blob = await source.load(active);
      if (active.aborted || !img.isConnected) return;
      if (!blob) throw new Error('暂时没有预览');
      const url = URL.createObjectURL(blob);
      owned.set(img, url);
      img.src = url;
      await img.decode();
    } catch {
      if (active.aborted || !img.isConnected || !source.visible) return;
      release(img);
      source.failed = true;
      const retry = h('span', 'thumb-retry', icon('refresh', 15), '重试');
      retry.setAttribute('role', 'button');
      retry.setAttribute('aria-label', '重试图片');
      retry.tabIndex = 0;
      retry.onclick = (e) => {
        e.stopPropagation();
        retry.remove();
        source.failed = false;
        show(img);
      };
      retry.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          retry.click();
        }
      };
      box.append(retry);
    } finally {
      source.loading = false;
    }
  }
  images = new IntersectionObserver(
    (entries) => {
      if (active.aborted) return;
      for (const entry of entries) {
        const img = entry.target;
        const source = imageSources.get(img);
        if (!source) continue;
        source.visible = entry.isIntersecting;
        if (source.visible) {
          offscreen.delete(img);
          show(img);
        } else if (owned.has(img) || source.loading) {
          offscreen.add(img);
        }
      }
      while (offscreen.size > 120) {
        const img = offscreen.values().next().value;
        offscreen.delete(img);
        release(img);
        if (!img.isConnected) images.unobserve(img);
      }
    },
    { root: page, rootMargin: '360px 0px' },
  );
  return active;
}
function cover(item, preview = false) {
  const box = h('div', 'cover', icon(prefs.hidden ? 'blind' : 'book', 25));
  if (preview && item.width && item.height) box.style.aspectRatio = item.width + '/' + item.height;
  if (!prefs.hidden && (preview ? item.thumb || item.local : item.cover)) {
    const img = h('img', '');
    img.alt = '';
    img.decoding = 'async';
    imageSources.set(img, {
      load: (signal) =>
        preview ? (item.local ? item.local(signal) : previewBlob(item, signal)) : thumb(item.cover, signal),
    });
    box.append(img);
    images.observe(img);
  }
  return box;
}

// 同一个哨兵负责列表和预览；只允许一个在途请求。离开页面、切换预览标签
// 或进入阅读器会终止旧链。过滤后连续空页、服务器重复游标不能形成请求风暴。
function autoAppend(container, signal, more, append, label) {
  if (!more()) return;
  const end = h('div', 'stream-end muted');
  end.setAttribute('role', 'status');
  container.append(end);
  let busy = false,
    skipped = 0;
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) load();
    },
    { root: page, rootMargin: '0px 0px 430px 0px' },
  );
  const stop = () => observer.disconnect();
  signal.addEventListener('abort', stop, { once: true });
  async function load() {
    if (busy || signal.aborted || !end.isConnected || !more()) return;
    busy = true;
    stop();
    end.replaceChildren(spin('载入更多' + label + '…'));
    try {
      const added = await append();
      if (signal.aborted || !end.isConnected) return;
      if (!more()) {
        end.textContent = '已加载全部' + label;
        return;
      }
      skipped = added ? 0 : skipped + 1;
      if (skipped >= 3) {
        end.replaceChildren(
          '连续多页没有可显示的内容',
          btn(
            '继续查找',
            'next',
            () => {
              skipped = 0;
              load();
            },
            'link',
          ),
        );
        return;
      }
      end.textContent = '';
      observer.observe(end);
    } catch (e) {
      if (!signal.aborted && end.isConnected)
        end.replaceChildren(h('span', '', errorText(e)), btn('重试', 'refresh', load, 'outline'));
    } finally {
      busy = false;
    }
  }
  observer.observe(end);
}
// 先呈现已掌握的信息，后台只补列表缺失的字段。启用标签屏蔽时，未核对的
// 卡片用等宽占位，不挂载图片、不提前下载，避免被屏蔽的封面短暂闪现。
function paintGallery(r, heading, tools, body, signal) {
  const rules = compileRules(prefs);
  const favorites = r.feed === 'favorites';
  const pending = new Set();
  const loaded = new Map();
  const visited = new Set(r.data.visited || []);
  const count = h('span', 'count');
  const notice = h('div', 'list-notice');
  const cards = h('div', 'cards ' + prefs.view);
  const rows = new Map();
  let hidden = 0,
    failed = 0;
  heading.insertBefore(count, heading.children[1] || null);
  tools.append(notice);
  const message = h('div', 'listing-message');
  body.replaceChildren(cards, message);
  function append(batch) {
    const list = [];
    for (const b of batch) {
      loaded.set(b.gid, b);
      if (rules.gallery(b)) hidden++;
      else list.push(b);
    }
    const missing = missingMetadata(list, rules.needsTags, favorites);
    for (const b of missing) pending.add(b);
    const fragment = document.createDocumentFragment();
    const before = rows.size;
    for (const b of list) {
      if (rules.gallery(b)) {
        hidden++;
        continue;
      }
      const tile =
        rules.needsTags && pending.has(b)
          ? h('div', 'tile ghost', h('div', 'cover'), h('span', ''))
          : galleryTile(b);
      rows.set(b, tile);
      fragment.append(tile);
    }
    cards.append(fragment);
    status();
    if (missing.length)
      hydrate(missing, api(r.site), signal, update).catch(() => {
        if (!signal.aborted)
          update(
            missing.filter((b) => pending.has(b)),
            new Map(),
          );
      });
    return rows.size - before;
  }
  function status() {
    count.textContent = String(rows.size - (rules.needsTags ? pending.size : 0));
    notice.replaceChildren();
    if (hidden) notice.append(btn('已屏蔽 ' + hidden + ' 项', 'blind', blockPanel, 'link'));
    if (pending.size && rules.needsTags) notice.append(h('small', 'muted', '核对标签中 · ' + pending.size));
    if (failed)
      notice.append(
        btn(
          rules.needsTags ? failed + ' 项未核对，暂时隐藏 · 重试' : '补全页数失败 · 重试',
          'refresh',
          () => {
            r.scroll = page.scrollTop;
            draw();
          },
          'link',
        ),
      );
    message.replaceChildren();
    if (!rows.size && !failed && !r.data.next)
      message.append(
        empty(
          'search',
          hidden ? '本页内容已全部屏蔽' : '没有匹配的画廊',
          hidden ? '可在全局屏蔽里调整规则。' : '试试其他关键词，或调整筛选与屏蔽规则。',
          hidden
            ? btn('全局屏蔽', 'blind', blockPanel, 'outline')
            : btn('调整筛选', 'filter', () => filterPanel(r.query || ''), 'outline'),
        ),
      );
  }
  function update(batch, found) {
    if (signal.aborted) return;
    for (const b of batch) {
      pending.delete(b);
      const old = rows.get(b);
      if (!old) continue;
      if (!found.has(b)) {
        failed++;
        if (rules.needsTags) {
          old.remove();
          rows.delete(b);
        }
      } else if (rules.gallery(b)) {
        old.remove();
        rows.delete(b);
        hidden++;
      } else if (rules.needsTags) {
        const tile = galleryTile(b);
        old.replaceWith(tile);
        rows.set(b, tile);
      } else {
        // 不重建已经显示的图片，避免网络慢时读者看到二次闪烁。
        const art = old.querySelector('.cover');
        if (b.pages && !art.querySelector('.pages')) art.append(h('span', 'pages', b.pages + ' 页'));
        old.querySelector('.caption strong').textContent = titleOf(b);
        old.querySelector('.meta .ellipsis').textContent = text(category(b.category), lang(b.language));
        old.querySelector('.by.ellipsis').textContent = b.tags.slice(0, 5).join('   ');
      }
    }
    status();
  }
  append(favorites ? favoriteItems(r) : r.data.items);
  const reorder = (reset = true) => {
    // 已合并的收藏始终参与排序。用节点移动而非重建保住封面、事件和补全任务。
    let cursor = cards.firstChild;
    for (const b of favoriteItems(r, loaded)) {
      const tile = rows.get(b);
      if (!tile) continue;
      const date = tile.querySelector('.by:not(.ellipsis)');
      if (date) date.textContent = text(favoriteDate(b, record(b)), b.uploader);
      if (cursor !== tile) cards.insertBefore(tile, cursor);
      else cursor = cursor.nextSibling;
    }
    if (reset) page.scrollTop = 0;
  };
  const refreshOrder = favorites && favoriteTools(r, tools, { go, draw, stack, signal, reorder });
  // 与站点返回的原始游标绑定，不能用排序后的首尾画廊号计算页码。
  const data = r.data;
  autoAppend(
    body,
    signal,
    () => !!data.next,
    async () => {
      const url = data.next;
      if (visited.has(url)) throw Error('站点重复返回了翻页地址，请刷新列表。');
      const next = await api(r.site).list({ feed: r.feed, url }, signal);
      signal.throwIfAborted();
      if (favorites && data.favoriteOrder !== next.favoriteOrder)
        throw Error('站点排序已变化，请刷新收藏列表。');
      const fresh = next.items.filter((b) => !loaded.has(b.gid));
      visited.add(url);
      data.visited = [...visited];
      data.next = next.next;
      data.items.push(...fresh);
      data.pagesLoaded = (data.pagesLoaded || 1) + 1;
      if (!favorites) return append(fresh);
      const added = append(favoriteItems({ ...r, data: { ...data, items: fresh } }));
      reorder(false);
      refreshOrder();
      return added;
    },
    '画廊',
  );
}
function detailTitle() {
  if (here.book) return '画廊详情';
  if (here.query) return here.feed === 'favorites' ? '云端收藏 · 搜索结果' : '搜索结果';
  return feeds[here.feed][0];
}
async function draw() {
  const signal = resetScope(),
    r = here;
  page.replaceChildren();
  page.scrollTop = 0;
  shell.style.setProperty('--card', prefs.size + 'px');
  if (r.book) return drawDetail(r, signal);
  const heading = h('div', 'heading', h('h1', '', detailTitle()));
  const body = h('div', 'body');
  const tools = h('div', 'tools');
  page.append(heading, tools, body);
  if (!local(r.feed) && !me.loggedIn && ['favorites', 'watched', 'tags'].includes(r.feed)) {
    body.append(
      empty(
        'user',
        '登录后查看' + feeds[r.feed][0],
        '使用 E-Hentai 论坛账号，或导入自己的 Cookie。',
        btn('登录', 'user', account, 'primary'),
      ),
    );
    return;
  }
  try {
    if (local(r.feed)) renderLocal(r, heading, tools, body);
    else if (r.feed === 'tags') await renderTags(r, body, signal);
    else {
      if (!r.data) {
        body.append(skeleton());
        const data = await api(r.site).list(r, signal);
        if (signal.aborted) return;
        r.data = data;
      }
      feedTools(r, heading, tools);
      paintGallery(r, heading, tools, body, signal);
    }
    if (!signal.aborted) page.scrollTop = r.scroll || 0;
  } catch (e) {
    if (!signal.aborted) body.replaceChildren(failure(e));
  }
}
function skeleton() {
  return h(
    'div',
    'cards ' + prefs.view,
    ...Array.from({ length: 12 }, () => h('div', 'tile ghost', h('div', 'cover'), h('span', ''))),
  );
}
function failure(e) {
  if (errorText(e).startsWith('ExHentai 未确认访问权限')) {
    return empty(
      'user',
      me.loggedIn ? '当前账号暂时无法访问 ExHentai' : '登录后访问 ExHentai',
      me.loggedIn
        ? '请确认账号具有 Ex 权限。如需补充 igneous，请在账号中更新临时 Cookie。'
        : '请登录有访问权限的论坛账号，或返回 E-Hentai 浏览公开画廊。',
      btn(me.loggedIn ? '管理账号' : '登录', 'user', account, 'primary'),
      btn('返回 E-Hentai', 'back', () => changeSite('eh'), 'outline'),
    );
  }
  return empty(
    'alert',
    '暂时无法载入',
    errorText(e),
    btn('重试', 'refresh', refresh, 'primary'),
    btn('网络设置', 'settings', network, 'outline'),
    btn('账号', 'user', account, 'outline'),
  );
}
function feedTools(r, heading, tools) {
  if (['home', 'watched'].includes(r.feed)) {
    if (r.query || filterSummary(r, categories)) heading.append(h('div', 'spacer'), pinButton(r));
    const cats = h('div', 'cats');
    const set = (mask) => applyFilters({ ...snapshot(r), exclude: mask });
    const mask = r.exclude || 0;

    cats.append(
      btn('全部', null, () => set(0), !mask ? 'current' : ''),
      ...categories.map(([id, en, t]) =>
        btn(t, null, () => set(1023 ^ id), mask && !(mask & id) ? 'current' : '', en),
      ),
    );
    tools.append(cats);
    const summary = filterSummary(r, categories, false);
    if (summary)
      tools.append(btn(summary, 'filter', () => filterPanel(r.query || ''), 'active filter-summary'));
    if (summary || mask)
      tools.append(
        btn(
          '重置筛选',
          'refresh',
          () => applyFilters({ feed: r.feed, query: r.query || '', exclude: 0 }),
          'link',
        ),
      );
  }
  if (r.feed === 'toplist')
    tools.append(
      ...Object.entries({ day: '日榜', month: '月榜', year: '年榜', all: '总榜' }).map(([k, v]) =>
        btn(v, null, () => go({ ...path('toplist'), range: k }), k === (r.range || 'day') ? 'active' : ''),
      ),
    );
}
function galleryList(items) {
  return h('div', 'cards ' + prefs.view, ...items.map(galleryTile));
}
function galleryTile(item) {
  const r = record(item),
    art = cover(item);
  if (item.pages) art.append(h('span', 'pages', item.pages + ' 页'));
  favoriteFlag(art, item);
  if (r.page && item.pages) {
    const read = h('i', 'progress');
    read.style.width = (100 * r.page) / item.pages + '%';
    art.append(read);
  }
  const rating = item.rating ? h('span', 'rating', icon('star', 13), item.rating.toFixed(1)) : null;
  const label = h(
    'div',
    'caption',
    h('strong', '', titleOf(item)),
    h('div', 'meta', h('span', 'ellipsis', text(category(item.category), lang(item.language))), rating),
    h(
      'div',
      'by',
      here.feed === 'favorites'
        ? text(favoriteDate(item, r), item.uploader)
        : text(item.uploader, item.posted),
    ),
    h('div', 'by ellipsis', item.tags?.slice(0, 5).join('   ')),
  );
  const b = h('button', 'tile', art, label);
  b.title = titleOf(item);
  b.onclick = () => details(item, r.job?.done === item.pages && here.feed === 'shelf');
  b.oncontextmenu = (e) => {
    e.preventDefault();
    bookMenu(item, art);
  };
  return b;
}
function details(item, offline = false) {
  go({ feed: here.feed, site: item.site, book: item, offline });
}
// 屏蔽是本机偏好，不隐式修改账号的「关注标签」。表单先编辑副本，只有保存才生效。
function blockPanel() {
  shell.classList.remove('expanded');
  const draft = { blockEnabled: prefs.blockEnabled !== false, blockLocal: !!prefs.blockLocal };
  const tabs = h('div', 'rule-tabs');
  const editor = h('textarea', 'input rule-editor');
  const blocked = h('div', 'blocked-categories');
  const hint = h('p', 'muted');
  const controls = new Map();
  const show = (key) => {
    for (const [k, button] of controls) {
      button.classList.toggle('active', key === k);
      button.setAttribute('aria-pressed', String(key === k));
    }
    const [name, help] = ruleFields[key];
    hint.textContent = help;
    const picking = key === 'blockedCategories';
    editor.hidden = picking;
    blocked.hidden = !picking;
    if (picking) {
      const selected = new Set(rulesOf(draft[key]));
      const update = () => {
        draft[key] = [...selected].join('\n');
        controls.get(key).lastChild.textContent = selected.size || '';
      };
      blocked.replaceChildren(
        ...categories.map(([, en, title]) => {
          const id = en.toLowerCase();
          return check(title, selected.has(id), (on) => {
            if (on) selected.add(id);
            else selected.delete(id);
            update();
          });
        }),
        btn(
          '全部取消',
          null,
          () => {
            selected.clear();
            update();
            show(key);
          },
          'link',
        ),
      );
      return;
    }
    editor.setAttribute('aria-label', name + '屏蔽规则');
    editor.placeholder = '每行一个' + name;
    editor.value = draft[key];
    editor.oninput = () => {
      draft[key] = editor.value;
      controls.get(key).lastChild.textContent = rulesOf(editor.value).length || '';
    };
  };
  for (const [key, [name]] of Object.entries(ruleFields)) {
    draft[key] = prefs[key] || '';
    const button = btn(name, null, () => show(key));
    button.append(h('span', 'rule-count', rulesOf(draft[key]).length || ''));
    controls.set(key, button);
    tabs.append(button);
  }
  show('blockedTags');
  const save = () => {
    const ids = rulesOf(draft.blockedIds);
    if (ids.some((id) => !/^\d{1,16}$/.test(id))) {
      show('blockedIds');
      return problem('请填写画廊编号，每行一个数字。');
    }
    for (const key of Object.keys(ruleFields)) draft[key] = rulesOf(draft[key]).join('\n');
    configure(draft);
    dismiss();
    if (!here.book) here.scroll = page.scrollTop;
    draw();
    toast(draft.blockEnabled ? '全局屏蔽规则已保存' : '已暂停全局屏蔽，规则已保留');
  };
  modal(
    '全局屏蔽',
    h(
      'div',
      'stack rule-panel',
      check('在 E-Hentai 和 ExHentai 启用本地屏蔽', draft.blockEnabled, (v) => (draft.blockEnabled = v)),
      tabs,
      hint,
      editor,
      blocked,
      check('也过滤历史、书签和旧版记录', draft.blockLocal, (v) => (draft.blockLocal = v)),
      h('small', 'muted', '命中任意一条即隐藏，不删除数据。下载管理不受影响。'),
    ),
    [btn('取消', null, dismiss), btn('保存规则', 'tick', save, 'primary')],
    true,
  );
}
function toggleRule(key, value) {
  const [term] = rulesOf(value);
  if (!term) return;
  const list = new Set(rulesOf(prefs[key]));
  const remove = list.delete(term);
  if (!remove) list.add(term);
  configure({ [key]: [...list].join('\n') });
  dismiss();
  if (!here.book) {
    here.scroll = page.scrollTop;
    draw();
  }
  toast(
    remove ? '已取消屏蔽' : prefs.blockEnabled === false ? '规则已保存，全局屏蔽已暂停' : '已加入全局屏蔽',
  );
}
function ruleButton(key, value, label) {
  const exists = rulesOf(prefs[key]).includes(rulesOf(value)[0]);
  return btn(
    (exists ? '取消屏蔽' : '屏蔽') + label,
    exists ? 'eye' : 'blind',
    () => toggleRule(key, value),
    'option',
  );
}
function bookMenu(b, art) {
  modal(
    '画廊操作',
    h(
      'div',
      'stack',
      h('strong', '', titleOf(b)),
      btn(
        '查看详情',
        'book',
        () => {
          dismiss();
          details(b);
        },
        'option',
      ),
      favoriteButton(b, art),
      ruleButton('blockedIds', b.gid, '此画廊'),
      b.category && ruleButton('blockedCategories', b.category, '分类「' + category(b.category) + '」'),
      b.uploader && ruleButton('blockedUploaders', b.uploader, '此上传者'),
      btn('复制画廊链接', 'link', () => copy(galleryURL(b.site, b)), 'option'),
    ),
  );
}
async function copy(value) {
  await attempt(async () => {
    await invoke({ op: 'copy', text: value });
    dismiss();
    toast('已复制');
  });
}

function renderLocal(r, head, tools, body) {
  const key = { history: 'seen', shelf: 'shelf', downloads: 'job', marks: 'marks' }[r.feed];
  let list = allBooks().filter((x) => (key === 'marks' ? x.marks?.length : x[key]));
  if (prefs.blockLocal && key !== 'job') {
    const rules = compileRules(prefs);
    const before = list.length;
    list = list.filter((x) => !rules.gallery(x.item));
    if (before > list.length)
      tools.append(btn('已屏蔽 ' + (before - list.length) + ' 项', 'blind', blockPanel, 'link'));
  }
  head.append(h('span', 'count', list.length));
  const when = (x) => (key === 'shelf' ? x.added : key === 'job' ? x.job.since : x.seen);
  list.sort((a, b) => (when(b) || 0) - (when(a) || 0));
  if (key === 'job') tools.append(downloadLocation());
  if (!list.length) {
    const instructions = {
      history: '开始阅读后，进度会保存在这里。',
      shelf: '没有可显示的旧版记录，请检查屏蔽规则。',
      downloads: '在画廊详情中下载整本，断网后也能阅读。',
      marks: '在阅读中按 B 给当前页加书签。',
    };
    body.append(
      empty(
        feeds[r.feed][1],
        '这里还没有内容',
        instructions[r.feed],
        btn('浏览画廊', 'book', () => go(path('home')), 'primary'),
      ),
    );
    return;
  }
  if (key === 'seen')
    head.append(
      h('div', 'spacer'),
      btn(
        '清空历史',
        'trash',
        () => confirm('清空阅读历史？', '收藏、书签和离线文件都会保留。', '清空', clearHistory),
        'outline',
      ),
    );
  if (key === 'job') {
    const running = tasks.active || tasks.queue.length;
    head.append(
      h('div', 'spacer'),
      btn(
        running ? '全部暂停' : '继续未完成',
        running ? 'pause' : 'play',
        () => {
          for (const { item, job } of list)
            if (job.done < item.pages) running ? tasks.pause(item) : tasks.add(item);
          draw();
        },
        'outline',
      ),
    );
    tools.append(h('small', 'muted', '切换标签时暂停新请求，返回后继续。重开扩展可手动续传。'));
  }
  if (key === 'shelf') {
    // 旧版分组仅用于找回书目；不把本机记录当作已收藏，也不擅自写入账号。
    tools.append(h('small', 'muted', '旧记录不会自动上传。想保存到云端，请在画廊详情中点「收藏」。'));
    const groups = [...new Set(list.map((v) => v.shelf))];
    if (!groups.includes(r.group)) r.group = null;
    for (const g of [null, ...groups])
      tools.append(
        btn(
          g || '全部',
          null,
          () => {
            r.group = g;
            draw();
          },
          g === r.group ? 'active' : '',
        ),
      );
    if (r.group) list = list.filter((v) => v.shelf === r.group);
  }
  const filter = input('在此查找', r.term || '', 'search');
  tools.append(filter);
  function show() {
    const q = (r.term || '').trim().toLowerCase();
    const found = list.filter(({ item }) =>
      [item.title, item.titleJpn, item.uploader, ...(item.tags || [])].join(' ').toLowerCase().includes(q),
    );
    if (!found.length) return body.replaceChildren(empty('search', '没找到相关画廊', '请换个关键词。'));
    if (key === 'shelf') return body.replaceChildren(galleryList(found.map((v) => v.item)));
    body.replaceChildren(
      ...found.map(({ item: b, page: at, seen, marks, job }) => {
        const offline = !!job && job.done === b.pages;
        const art = cover(b),
          title = btn(titleOf(b), null, () => details(b, offline), 'row-title');
        art.onclick = title.onclick;
        const box = h(
          'div',
          'row-body',
          title,
          h(
            'small',
            'muted',
            text(
              names[b.site],
              b.pages + ' 页',
              seen && new Date(seen).toLocaleString('zh-CN', { hour12: false }),
            ),
          ),
        );
        const actions = buttons(btn(at ? '续读 ' + at : '阅读', 'book', () => read(b, at || 1), 'outline'));
        if (key === 'marks')
          box.append(
            buttons(...marks.map((n) => btn('第 ' + n + ' 页', 'mark', () => read(b, n), 'active'))),
          );
        if (key === 'seen')
          actions.append(
            btn(
              '',
              'close',
              () => {
                patchBook(b, { page: null, seen: null });
                draw();
              },
              '',
              '移除历史',
            ),
          );
        if (key === 'job') {
          box.append(jobLine(b));
          actions.id = 'job-' + keyOf(b);
          jobActions(b, actions);
        }
        return h('div', 'book-row', art, box, actions);
      }),
    );
  }
  filter.oninput = () => {
    r.term = filter.value;
    show();
  };
  show();
}
// 目录值由脚本保存和验证；网页只提交动作与画廊编号，不能拼接路径或执行命令。
function downloadLocation() {
  const box = h('div', 'download-location');
  const pathLabel = h('span', 'folder-path', '正在读取下载路径…');
  const hint = h('small', 'muted');
  const controls = buttons();
  box.append(h('span', 'muted', '默认位置'), pathLabel, controls, hint);
  const change = async (op) => {
    for (const b of controls.children) b.disabled = true;
    try {
      const dir = await invoke({ op }, { timeoutMs: 300000 });
      if (!dir) return;
      pathLabel.textContent = dir.path;
      pathLabel.title = dir.path;
      box.dataset.custom = String(dir.custom);
      hint.textContent = dir.custom
        ? '新下载按书名建文件夹，直接在这里保存和阅读。更改路径不会移动已有下载。'
        : '新下载保存在插件目录。可选择默认文件夹，也可以在下载按钮旁选「另存为」。';
      controls.replaceChildren(
        btn('选择文件夹', 'folder', () => change('chooseDownloadDir'), 'outline'),
        btn('打开目录', 'open', () => attempt(() => invoke({ op: 'openDir' })), 'link'),
        ...(dir.custom ? [btn('恢复默认', null, () => change('resetDownloadDir'), 'link')] : []),
      );
    } catch (e) {
      if (op === 'downloadDir') {
        pathLabel.textContent = '无法读取下载目录';
        controls.replaceChildren(btn('重试', 'refresh', () => change(op), 'outline'));
      }
      hint.textContent = errorText(e);
    } finally {
      for (const b of controls.children) b.disabled = false;
    }
  };
  change('downloadDir');
  return box;
}

const moving = new Set();
function folderArgs(b) {
  return { prefix: keyOf(b), original: !!record(b).job?.original };
}
function openBookFolder(b) {
  return attempt(async () => {
    const dir = await invoke({ op: 'openDir', ...folderArgs(b) });
    if (dir) toast(dir.path);
  });
}
// 完整下载只按本机文件打开。文件被手动移走时，让读者主动补齐，不悄悄改用网络。
function repairBook(b, button) {
  return attempt(async () => {
    const files = await new Book(b).scan();
    const count = new Set(files.filter((n) => n >= 1 && n <= b.pages)).size;
    const job = record(b).job;
    if (!job || tasks.includes(b)) return;
    if (count === b.pages) return toast('本机文件完整，共 ' + count + ' 页');
    patchBook(b, { job: { ...job, done: count } });
    tasks.add(b);
    toast('已加入队列，补全缺少的 ' + (b.pages - count) + ' 页');
  }, button);
}
// 只在用户确认后迁移旧版或默认目录里的书。新的下载从第一页起直写，
// 不经过这个操作。移动期间不允许删除任务或再启动同一本书。
function moveBook(b) {
  const key = keyOf(b);
  const book = new Book(b);
  return attempt(async () => {
    const dir = await invoke({ op: 'downloadDir' });
    if (!dir.custom) throw Error('请先选择下载文件夹。');
    const move = btn(
      '移动',
      'folder',
      (e) =>
        attempt(async () => {
          if (moving.has(key) || tasks.includes(b) || !record(b).job || book.external) return;
          // 用户确认后切回任务行显示进度，避免完成时关闭之后新开的弹窗。
          dismiss();
          moving.add(key);
          downloadUpdate(b);
          try {
            const result = await book.prepare(undefined, true);
            toast('现在直接从这里阅读：' + result.path);
          } finally {
            moving.delete(key);
            downloadUpdate(b);
          }
        }, e.currentTarget),
      'primary',
    );
    modal(
      '移动这本书？',
      h(
        'div',
        'stack',
        h('strong', '', titleOf(b)),
        h('span', 'folder-path', dir.path),
        h('p', 'muted', '移动后直接从目标文件夹阅读，不再保留插件内的原件。请先关闭正在看这本书的窗口。'),
        !record(b).job?.storage &&
          h('p', 'muted', '如果旧版另存过这本书，请选当时的上级目录。只有内容一致才会合并。'),
      ),
      [btn('取消', null, dismiss), move],
    );
  });
}
function jobLine(b) {
  const el = h('div', 'job');
  el.id = 'progress-' + keyOf(b);
  updateJob(b, el);
  return el;
}
function updateJob(b, el) {
  const job = record(b).job;
  if (!job) return el.replaceChildren();
  const active = tasks.active?.key === keyOf(b);
  const state =
    job.done === b.pages
      ? '已下载'
      : active
        ? '下载中'
        : tasks.includes(b)
          ? '等待中'
          : job.error || '已暂停';
  const chunk = active && tasks.active.progress;
  const progress = h('progress', '');
  progress.max = b.pages;
  progress.value = job.done;
  const mb = (v) => (v / 1048576).toFixed(2) + ' MB';
  const bytes = chunk && chunk.received;
  const transfer = bytes
    ? text(
        chunk.total > 0
          ? Math.min(100, Math.floor((100 * bytes) / chunk.total)) +
              '% · ' +
              mb(bytes) +
              ' / ' +
              mb(chunk.total)
          : '已收 ' + mb(bytes),
        chunk.speed > 0 &&
          (chunk.speed < 1048576 ? Math.round(chunk.speed / 1024) + ' KB/s' : mb(chunk.speed) + '/s'),
      )
    : '';
  el.replaceChildren(
    progress,
    h(
      'small',
      job.error ? 'problem' : 'muted',
      text(
        state,
        job.done + ' / ' + b.pages,
        job.original ? '原图优先' : '标准',
        transfer,
        moving.has(keyOf(b))
          ? '正在移动…'
          : job.storage === 'external'
            ? '自选目录'
            : job.storage === 'new'
              ? active && '准备目录中'
              : '插件目录',
      ),
    ),
  );
}
function jobActions(b, container) {
  const j = record(b).job;
  if (!j) return;
  const pending = tasks.includes(b);
  container.replaceChildren(
    btn('阅读', 'book', () => read(b, record(b).page || 1), 'outline'),
    j.done === b.pages
      ? btn('Asako', 'native', () => native(new Book(b), record(b).page || 1), 'primary')
      : btn(
          pending ? '暂停' : j.error ? '重试' : '继续',
          pending ? 'pause' : 'play',
          () => (pending ? tasks.pause(b) : tasks.add(b)),
          'outline',
        ),
    ...(j.storage !== 'new' ? [btn('', 'folder', () => openBookFolder(b), 'outline', '打开所在目录')] : []),
    ...(j.done === b.pages
      ? [
          ...(j.storage === 'external'
            ? []
            : [btn('', 'move', () => moveBook(b), 'move-download', '移动到下载目录')]),
          btn('', 'refresh', (e) => repairBook(b, e.currentTarget), '', '检查并补全缺页'),
        ]
      : []),
    ...(pending && tasks.active?.key !== keyOf(b)
      ? [
          btn(
            '',
            'up',
            () => {
              tasks.pause(b);
              tasks.add(b, true);
            },
            '',
            '优先下载',
          ),
        ]
      : []),
    btn(
      '',
      'trash',
      () =>
        confirm(
          j.storage === 'external' ? '移除下载记录？' : '删除本书的下载？',
          j.storage === 'external'
            ? '只移除插件中的任务和缓存，不删除自选目录里的图片。可用 Asako 直接打开它们。'
            : '会移除插件内的图片缓存和离线文件。自选目录里的图片、收藏、阅读进度和书签不变。',
          j.storage === 'external' ? '移除记录' : '删除',
          async () => {
            tasks.pause(b);
            await invoke({ op: 'remove', prefix: keyOf(b) });
            patchBook(b, { job: null });
            draw();
          },
        ),
      '',
      '删除下载',
    ),
  );
  if (moving.has(keyOf(b))) {
    for (const button of container.querySelectorAll('button')) button.disabled = true;
  }
}
function downloadUpdate(b, progressOnly) {
  const el = $('#progress-' + keyOf(b));
  if (el) updateJob(b, el);
  if (progressOnly) return;
  const controls = $('#job-' + keyOf(b));
  if (controls) jobActions(b, controls);
  const count = $('.badge');
  if (count) count.textContent = tasks.queue.length + Number(!!tasks.active) || '';
  if (here?.feed === 'downloads' && !here.book) {
    const all = $('.heading button');
    if (all) {
      const active = !!tasks.active || tasks.queue.length > 0;
      all.replaceChildren(icon(active ? 'pause' : 'play'), active ? '全部暂停' : '继续未完成');
      all.onclick = () => {
        for (const { item, job } of allBooks())
          if (job && job.done < item.pages) active ? tasks.pause(item) : tasks.add(item);
        draw();
      };
    }
  }
  const act = $('#download-book');
  if (act && here.book && keyOf(b) === keyOf(here.book)) downloadLabel(b, act);
}
function downloadLabel(b, act) {
  const job = record(b).job;
  const done = job?.done === b.pages;
  const label = done ? '已下载' : job ? '管理下载' : '下载';
  act.replaceChildren(icon(done ? 'tick' : 'down'), label);
  act.title = job ? '下载管理' : '下载到默认目录';
  act.setAttribute('aria-label', label);
  act.nextElementSibling.hidden = !!job;
}
function downloadButton(b) {
  // 默认和「另存为」只在入队前的选址步骤不同。选址成功才创建任务，
  // 不临时切换全局设置，避免同时启动的其他书被下载到错误的目录。
  const act = btn('下载', null, () => start(false), 'outline');
  act.id = 'download-book';
  const more = btn('', 'caret', null, 'outline', '更多下载选项');
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-expanded', 'false');
  const save = btn('另存为…', 'folder', () => start(true));
  save.setAttribute('role', 'menuitem');
  const menu = h('div', 'download-menu', save);
  menu.popover = 'auto';
  menu.id = 'download-options';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', '下载选项');
  more.setAttribute('aria-controls', menu.id);
  const group = h('div', 'download-split', act, more, menu);
  const close = () => {
    if (menu.matches(':popover-open')) menu.hidePopover();
  };
  // 用浏览器的触发按钮处理二次点击与点外关闭；若手动切换，点箭头时
  // 浏览器会先在 pointerdown 关菜单、随后 click 又将它重新打开。
  more.popoverTargetElement = menu;
  menu.onbeforetoggle = (e) => {
    more.setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState === 'open') requestAnimationFrame(position);
  };
  function position() {
    if (!menu.matches(':popover-open')) return;
    const r = group.getBoundingClientRect();
    const top = r.bottom + 6;
    menu.style.left =
      Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth)) + 'px';
    menu.style.top =
      (top + menu.offsetHeight < innerHeight - 8 ? top : Math.max(8, r.top - menu.offsetHeight - 6)) + 'px';
    save.focus({ preventScroll: true });
  }
  more.onkeydown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      menu.showPopover();
    }
  };
  menu.onkeydown = (e) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.stopPropagation();
      close();
      more.focus({ preventScroll: true });
    }
  };
  const { signal } = scope;
  page.addEventListener('scroll', close, { signal });
  window.addEventListener('resize', close, { signal });
  signal.addEventListener('abort', close, { once: true });
  function start(choose) {
    close();
    if (record(b).job) return go(path('downloads'));
    return attempt(async () => {
      const original = prefs.original;
      more.disabled = true;
      try {
        if (choose) {
          const dir = await invoke(
            { op: 'chooseBookDir', prefix: keyOf(b), original },
            { timeoutMs: 300000 },
          );
          if (!dir) return;
          if (record(b).job) return toast('这本书已在下载列表中');
        }
        tasks.add(b, false, original);
        toast('已加入下载队列');
        if (!$('#progress-' + keyOf(b))) act.closest('.synopsis')?.append(jobLine(b));
      } finally {
        more.disabled = false;
      }
    }, act);
  }
  downloadLabel(b, act);
  return group;
}

// 插件阅读器与原生图集共用书页索引。已收齐的本地图集无需解析任何 /s/。
function read(item, start = 1) {
  const book = new Book(item);
  restoreFocus = document.activeElement;
  $('#notice').classList.remove('show');
  here.scroll = page.scrollTop;
  shell.hidden = true;
  reader.hidden = false;
  scope?.abort();
  stopReading = openReader({
    root: reader,
    title: titleOf(item),
    pages: item.pages,
    start,
    settings: prefs,
    load: (n, opts) => book.load(n, opts),
    preview: (n, opts) => book.preview(n, opts),
    saveSettings: configure,
    progress: (n) => remember(item, n),
    bookmarks: record(item).marks || [],
    toggleBookmark: (n) => toggleMark(item, n),
    native: (p) => native(book, p),
    close: () => {
      stopReading();
      stopReading = null;
      reader.hidden = true;
      shell.hidden = false;
      draw();
      (restoreFocus?.isConnected ? restoreFocus : page).focus({ preventScroll: true });
    },
  });
}
// 1.5 起 SDK 提供 readAsset 方法和图集归属协议。图集本身不要求 SharedBuffer；
// 1.4 的动态动作则会拒绝多余的 gallery_id。
const ownedGalleries = typeof window.asako?.readAsset === 'function';
const nativeGalleries = new Map();
function rememberNative(item, n) {
  if (!prefs.history) return;
  remember(item, n);
  page.dispatchEvent(new CustomEvent('native-page', { detail: { key: keyOf(item), n } }));
}
window.chrome?.webview?.addEventListener('message', ({ data: m }) => {
  if (m?.type !== 'gallery_progress' && m?.type !== 'gallery_closed') return;
  // 宿主会通知同一扩展的多个视图。只认本标签成功打开的图集，分段页码从 1 换回全书。
  const g = nativeGalleries.get(m.galleryId);
  if (!g || m.count !== g.count || !Number.isInteger(m.page) || m.page < 1 || m.page > g.count) return;
  if (m.type === 'gallery_closed') nativeGalleries.delete(m.galleryId);
  const n = g.start + m.page - 1;
  // 旧标签在原位关闭时，不覆盖另一个标签或内置阅读器写入的新进度。
  if (g.page === n) return;
  g.page = n;
  rememberNative(g.item, n);
});
function native(book, page) {
  const b = book.item;
  const offline = record(b).job?.done === b.pages;
  // 动态回调只绑定宿主会话，不能继承此标签的临时 Cookie 或给原图入口手填 Cookie。
  const dynamic =
    context?.capabilities?.dynamic_gallery === true &&
    !isManual() &&
    !book.id.original &&
    !book.external &&
    b.pages <= 10000;
  const heading = offline ? '用 Asako 打开整本' : '用 Asako 看图器打开';
  const start = input('起始页', String(page), 'number');
  start.min = 1;
  start.max = b.pages;
  const spans = { 1: '1 页', 3: '3 页', 5: '5 页', 10: '10 页' };
  if (dynamic) spans.all = '整本 · 按需加载';
  const span = select(spans, dynamic ? 'all' : prefs.nativeSize);
  const hint = dynamic
    ? ownedGalleries
      ? '翻页时优先读取本地缓存，缺页才联网。'
      : '整本模式翻到哪页才加载哪页。分段打开可优先使用已缓存的图片。'
    : (book.external
        ? '这本书还没下完，会优先读取自选目录中的图片。'
        : isManual()
          ? '临时 Cookie 只在本标签有效。'
          : book.id.original
            ? '已开启优先原图。'
            : '') + '在线每次最多打开 10 页，下载完成后可打开整本。';
  const content = h(
    'div',
    'stack',
    h('strong', '', titleOf(b)),
    row('起始页', start),
    !offline && row('在线打开', span),
    !offline && h('p', 'muted', hint),
  );
  const open = btn(
    '打开',
    'native',
    () =>
      attempt(async () => {
        if (!start.value || !start.validity.valid) throw Error('请输入 1 到 ' + b.pages + ' 之间的页码。');
        const n = +start.value;
        const busy = spin('正在准备图集…');
        content.append(busy);
        try {
          const id = ownedGalleries ? crypto.randomUUID().replaceAll('-', '') : null;
          const result = await book.native(n, signal, span.value, id);
          if (signal.aborted) return;
          dismiss();
          // 宿主会在 reply 前发出起始页。确认打开成功后记一次，后续靠事件推进。
          if (id && result && !offline && !result.offline)
            nativeGalleries.set(id, { item: summary(b), page: n, start: result.start, count: result.count });
          rememberNative(b, n);
          const next = result?.start + result?.count;
          if (here.book && (here.nativeNext || next <= b.pages)) {
            here.nativeNext = next <= b.pages ? next : undefined;
            if (!stopReading) draw();
          }
        } finally {
          busy.remove();
        }
      }, open),
    'primary',
  );
  const signal = modal(heading, content, [btn('取消', null, dismiss), open]);
  if (offline) open.click();
}
async function drawDetail(r, signal) {
  const item = r.book;
  if (!r.data) {
    page.append(spin('正在载入画廊…'));
    try {
      r.data = r.offline ? item : await api(item.site).detail(item, 0, signal);
    } catch (e) {
      if (signal.aborted) return;
      const error = failure(e);
      if (item.pages && record(item).item)
        error.append(btn('从本地缓存阅读', 'book', () => read(item, record(item).page || 1), 'outline'));
      return page.replaceChildren(error);
    }
  }
  if (signal.aborted) return;
  const b = r.data,
    service = api(b.site),
    rec = record(b);
  const art = cover(b);
  let at = rec.page || 1;
  const resumeLabel = () => (at > 1 ? '继续阅读 · ' + at : '开始阅读');
  const main = btn(resumeLabel(), 'book', () => read(b, at), 'primary');
  const jump = input('跳到页码', at, 'number');
  jump.min = 1;
  jump.max = b.pages;
  const nativeOpen = btn(
    'Asako 看图',
    'native',
    () => native(new Book(b), at),
    'outline',
    '用 Asako 看图器打开',
  );
  // 只改续读控件，不因后台翻页重建详情、重载预览或覆盖正在输入的跳页值。
  page.addEventListener(
    'native-page',
    ({ detail: { key, n } }) => {
      if (key !== keyOf(b) || n === at) return;
      if (jump.value === String(at)) jump.value = n;
      at = n;
      main.title = resumeLabel();
      main.setAttribute('aria-label', main.title);
      main.replaceChildren(icon('book'), main.title);
    },
    { signal },
  );
  const header = h(
    'div',
    'synopsis',
    h('div', 'eyebrow', text(names[b.site], category(b.category), lang(b.language), b.posted?.slice(0, 10))),
    h('h1', '', titleOf(b)),
    b.titleJpn && b.title !== b.titleJpn && h('p', 'subline', prefs.japanese ? b.title : b.titleJpn),
    b.uploader && btn(b.uploader, 'user', () => search('uploader:"' + b.uploader + '"', true), 'link'),
    h(
      'div',
      'metrics',
      info('页数', b.pages),
      b.size && info('文件大小', b.size),
      b.rating > 0 && info('评分', text(b.rating.toFixed(2), b.ratingCount && b.ratingCount + ' 人')),
      b.favoriteCount != null && info('收藏人数', b.favoriteCount),
    ),
    buttons(
      main,
      nativeOpen,
      favoriteButton(b),
      downloadButton(b),
      btn('', 'more', () => moreActions(b), 'outline', '更多操作'),
    ),
    rec.job && jobLine(b),
  );
  if (r.nativeNext)
    header.append(
      btn('在 Asako 打开下一组 · ' + r.nativeNext, 'next', () => native(new Book(b), r.nativeNext), 'link'),
    );
  const tabs = h('div', 'tabs'),
    content = h('div', 'tab-body');
  const jumpTo = () => {
    if (jump.value && jump.validity.valid) read(b, +jump.value);
    else jump.reportValidity();
  };
  jump.onkeydown = (e) => {
    if (e.key === 'Enter') jumpTo();
  };
  const items = h(
    'div',
    'details',
    h('div', 'summary', art, header),
    buttons(
      btn('复制链接', 'link', () => copy(galleryURL(b.site, b)), 'link'),
      r.offline &&
        btn(
          '载入在线详情',
          'refresh',
          () => {
            r.offline = false;
            refresh();
          },
          'link',
        ),
      h('div', 'spacer'),
      jump,
      btn('跳页', 'arrow', jumpTo, 'outline'),
    ),
  );
  if (b.updates?.length)
    items.append(
      h(
        'div',
        'updates',
        '已有新版',
        ...b.updates.map((u) => btn(u.title || '查看新版', 'next', () => details(u), 'link')),
      ),
    );
  if (b.parent) items.append(btn('查看上一版', 'history', () => details(b.parent), 'link'));
  if (b.tags?.length)
    items.append(h('div', 'tags', ...b.tags.map((tag) => btn(tag, null, () => tagActions(b, tag), 'chip'))));
  const sections = r.offline ? ['页面预览', '书签'] : ['页面预览', '书签', '评论', '磁力'];
  let sectionScope;
  const show = async (section) => {
    r.section = section;
    tabs.replaceChildren(
      ...sections.map((s) =>
        btn(
          text(
            s,
            (s === '评论' && b.comments?.length) ||
              (s === '书签' && rec.marks?.length) ||
              (s === '磁力' && b.torrentCount) ||
              '',
          ),
          null,
          () => show(s),
          s === section ? 'current' : '',
        ),
      ),
    );
    sectionScope?.abort();
    sectionScope = new AbortController();
    content.replaceChildren();
    if (section === '页面预览') renderPreview(r, b, content, AbortSignal.any([signal, sectionScope.signal]));
    if (section === '书签') {
      if (!rec.marks?.length)
        content.append(empty('mark', '暂无书签', '阅读时按 B，或点击工具栏上的书签图标。'));
      else
        content.append(
          buttons(...rec.marks.map((p) => btn('第 ' + p + ' 页', 'mark', () => read(b, p), 'outline'))),
        );
    }
    if (section === '评论') renderComments(b, content);
    if (section === '磁力') {
      content.append(spin());
      try {
        const files = await service.torrents(b, signal);
        if (signal.aborted || r.section !== section) return;
        content.replaceChildren(
          ...(files.length
            ? files.map((f) =>
                h(
                  'div',
                  'entry',
                  h('strong', '', f.title),
                  btn('复制磁力', 'link', () => copy(f.magnet), 'outline'),
                ),
              )
            : [empty('link', '暂无磁力链接')]),
        );
      } catch (e) {
        if (!signal.aborted && r.section === section) content.replaceChildren(failure(e));
      }
    }
  };
  items.append(tabs, content);
  page.replaceChildren(items);
  show(sections.includes(r.section) ? r.section : sections[0]);
  page.scrollTop = r.scroll || 0;
}
function renderPreview(r, b, content, signal) {
  const body = h('div', 'previews');
  content.replaceChildren(body);
  const book = r.offline ? new Book(b) : null;
  const pages = new Set();
  function append(items) {
    const size = pages.size;
    for (const x of items) {
      if (pages.has(x.page)) continue;
      pages.add(x.page);
      const button = h('button', 'preview', cover(x, true), h('span', '', x.page));
      button.title = '阅读第 ' + x.page + ' 页';
      button.onclick = () => read(b, x.page);
      body.append(button);
    }
    return pages.size - size;
  }
  if (book) {
    // 下载管理中的完整画册不请求目录页，按需使用本地书页生成小图。
    const addLocal = (count) => {
      const offset = pages.size;
      return append(
        Array.from({ length: Math.min(count, b.pages - offset) }, (_, i) => {
          const n = offset + i + 1;
          return { page: n, local: (s) => book.preview(n, { signal: s }) };
        }),
      );
    };
    addLocal(r.localShown || 32);
    autoAppend(
      content,
      signal,
      () => pages.size < b.pages,
      () => {
        const added = addLocal(32);
        r.localShown = pages.size;
        return added;
      },
      '预览',
    );
    return;
  }
  b.batchLength ??= b.previews.length;
  b.previewGroups ??= 1;
  append(b.previews);
  autoAppend(
    content,
    signal,
    () => b.previewGroups < b.previewPages && pages.size < b.pages,
    async () => {
      const detail = await api(b.site).detail(b, b.previewGroups, signal);
      signal.throwIfAborted();
      const fresh = detail.previews.filter((x) => !pages.has(x.page));
      if (!fresh.length) throw Error('站点未返回新的预览，请重试。');
      b.previews.push(...fresh);
      b.previewGroups++;
      return append(fresh);
    },
    '预览',
  );
}

function requireLogin(action) {
  if (!me.loggedIn) return account();
  return action();
}
// 收藏列表有些版式不标注具体分组，但其中的每一项都属于当前账号。
// 历史、离线书目与旧版分组都不是收藏凭据，不能据此点亮心形。
function isFavorite(b) {
  return me.loggedIn && (b.favcat != null || (!here.book && here.feed === 'favorites'));
}
function favoriteFlag(art, b) {
  art.querySelector('.flag')?.remove();
  // 收藏夹里的每一本都已收藏，不用相同的图标遮住所有封面。
  if (here.feed !== 'favorites' && isFavorite(b)) art.append(h('span', 'flag', icon('heart', 14)));
}
function favoriteButton(b, art) {
  const saved = isFavorite(b);
  const style = art ? 'option' : saved ? 'active' : 'outline';
  const button = btn(saved ? '已收藏' : '收藏', 'heart', () => favorite(b, art), 'cloud-favorite ' + style);
  button.setAttribute('aria-pressed', String(saved));
  button.title = saved ? text('管理云端收藏', b.favName) : '加入云端收藏';
  return button;
}
// 同一画廊可能同时出现在搜索、关注更新与详情的返回栈中。只在内存中同步
// 站点已确认的状态，不复制备注、持久化分组，或让每张卡片各发一次查询。
function syncFavorite(b, { favcat, favNames }, art) {
  const favName = favcat == null ? '' : favNames[favcat] || '收藏夹 ' + favcat;
  const same = (item) => item?.gid === b.gid && item.token === b.token;
  const sync = (item) => {
    if (same(item)) Object.assign(item, { favcat, favName });
  };
  sync(b);
  for (const r of [here, ...stack]) {
    if (r.book) {
      sync(r.book);
      sync(r.data);
    } else r.data?.items?.forEach(sync);
  }
  // 保留跳页输入、预览图、滚动位置和正在补全的卡片，只替换收藏控件。
  if (same(here.data)) $('#page .synopsis .cloud-favorite')?.replaceWith(favoriteButton(here.data));
  if (art?.isConnected) favoriteFlag(art, b);
}
function favorite(b, art) {
  requireLogin(async () => {
    const owner = me;
    const service = api(b.site);
    const signal = modal('云端收藏', spin('读取收藏夹…'));
    try {
      const info = await service.favoriteInfo(b, signal);
      if (signal.aborted) return;
      // 也处理从网页版改过分组、打开后没有再按保存的情况。
      syncFavorite(b, info, art);
      const names = Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [i, info.favNames[i] || '收藏夹 ' + i]),
      );
      const choice = select(names, info.favcat ?? 0);
      const note = h('textarea', 'input');
      note.placeholder = '收藏备注';
      note.value = info.note;
      note.maxLength = 200;
      const save = async (cat) => {
        // 写入后不自动重发。即使窗口在途中被关闭，也让站点处理完本次操作，
        // 但绝不把迟到的回执写进另一本画廊或另一账号的界面。
        const pending = modal('云端收藏', spin('正在提交并核对收藏状态…'));
        const expected = cat === -1 ? null : cat;
        try {
          await service.favorite(b, cat, note.value);
          if (me !== owner) return;
          // 已提交的操作即使关了弹窗也要回读；不将上次的分组作为站点回执。
          if (!isManual()) put('favorite-change', crypto.randomUUID());
          for (const r of stack) if (!r.book && r.feed === 'favorites') delete r.data;
          const saved = await service.favoriteInfo({ ...b, favcat: null });
          if (me !== owner) return;
          syncFavorite(b, saved, art);
          if (!here.book && here.feed === 'favorites') {
            here.scroll = page.scrollTop;
            delete here.data;
            if (!stopReading) draw();
          }
          if (pending.aborted) return;
          dismiss();
          toast(
            saved.favcat !== expected
              ? '收藏状态与预期不同，请重新检查收藏夹。'
              : cat === -1
                ? '已取消云端收藏'
                : '已更新云端收藏',
          );
        } catch (e) {
          if (pending.aborted) return;
          modal('未能确认收藏状态', h('p', 'muted', errorText(e)), [
            btn('关闭', null, dismiss),
            btn('重新查看', 'refresh', () => favorite(b, art), 'primary'),
          ]);
        }
      };
      modal('云端收藏', h('div', 'stack', row('收藏夹', choice), note), [
        info.favcat != null &&
          btn(
            '取消收藏',
            'trash',
            () =>
              modal('取消云端收藏？', h('p', 'muted', titleOf(b)), [
                btn('取消', null, dismiss),
                btn('移除', null, () => save(-1), 'danger'),
              ]),
            'danger',
          ),
        btn('保存', 'tick', (e) => attempt(() => save(+choice.value), e.currentTarget), 'primary'),
      ]);
    } catch (e) {
      if (!signal.aborted) {
        dismiss();
        toast(errorText(e));
      }
    }
  });
}
function moreActions(b) {
  const service = api(b.site);
  const rate = () =>
    requireLogin(() => {
      const stars = select(
        Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['v' + i, (i + 1) / 2 + ' 星'])),
        'v7',
      );
      modal('为画廊评分', row('我的评分', stars), [
        btn(
          '提交评分',
          'star',
          (e) =>
            attempt(async () => {
              const value = await service.rate(b, (+stars.value.slice(1) + 1) / 2);
              Object.assign(b, value);
              dismiss();
              draw();
              toast('评分已提交');
            }, e.currentTarget),
          'primary',
        ),
      ]);
    });
  modal(
    '更多操作',
    h(
      'div',
      'stack',
      btn(
        '从头阅读',
        'book',
        () => {
          dismiss();
          read(b);
        },
        'option',
      ),
      btn('评分', 'star', rate, 'option'),
      btn(
        '访问统计',
        'rank',
        (e) =>
          attempt(async () => {
            const data = await service.stats(b);
            modal('访问统计', h('p', '', '总访问量：' + data.visits.toLocaleString()));
          }, e.currentTarget),
        'option',
      ),
      btn(
        '切换到 ' + names[b.site === 'ex' ? 'eh' : 'ex'] + ' 查看',
        'open',
        () => {
          dismiss();
          details({ site: b.site === 'ex' ? 'eh' : 'ex', gid: b.gid, token: b.token });
        },
        'option',
      ),
      btn(
        '在新标签打开',
        'add',
        () => {
          if (isManual()) return toast('临时 Cookie 仅在本标签生效。');
          dismiss();
          chrome.webview.postMessage({
            type: 'new_view',
            view: 'library',
            data: { url: galleryURL(b.site, b) },
          });
        },
        'option',
      ),
      btn(
        '以相同标题搜索',
        'search',
        () => {
          dismiss();
          search(
            titleOf(b)
              .replace(/\[.*?\]|\(.*?\)/g, ' ')
              .trim(),
            true,
          );
        },
        'option',
      ),
    ),
  );
}
function tagActions(b, tag) {
  const action = (label, symbol, fn) =>
    btn(
      label,
      symbol,
      (e) => {
        const button = e.currentTarget;
        requireLogin(() =>
          attempt(async () => {
            await fn();
            dismiss();
            toast('已提交');
          }, button),
        );
      },
      'option',
    );
  const service = api(b.site);
  modal(
    '标签',
    h(
      'div',
      'stack',
      h('strong', '', tag),
      btn(
        '精确搜索',
        'search',
        () => {
          dismiss();
          search(toTag(tag), true);
        },
        'option',
      ),
      btn(
        isSavedTag(tag) ? '取消收藏标签' : '收藏标签',
        'pin',
        () => {
          dismiss();
          toggleSavedTag(tag);
        },
        'option',
      ),
      ruleButton('blockedTags', tag, '此标签'),
      action('加入关注标签', 'watch', () => service.addTag(tag)),
      action('在站点隐藏', 'blind', () => service.addTag(tag, true)),
      action('投赞成票', 'up', () => service.voteTag(b, tag, true)),
      action('投反对票', 'caret', () => service.voteTag(b, tag, false)),
    ),
  );
}
async function renderTags(r, body, signal) {
  const service = api('eh');
  body.append(spin());
  const tags = await service.myTags(signal);
  if (signal.aborted) return;
  const field = input('输入完整标签，如 language:chinese');
  const add = (hidden) => (e) =>
    attempt(async () => {
      if (!field.value.trim()) throw Error('请先填写标签');
      await service.addTag(field.value.trim(), hidden);
      refresh();
    }, e.currentTarget);
  body.replaceChildren(
    buttons(field, btn('关注', 'watch', add(false), 'primary'), btn('隐藏', 'blind', add(true), 'outline')),
    h('small', 'muted', '这里管理账号的默认标签组。'),
    ...tags.map((t) =>
      h(
        'div',
        'entry',
        btn(t.tag, 'tag', () => search(toTag(t.tag), true), 'link'),
        h('span', 'muted', text(t.watched ? '关注中' : null, t.hidden ? '已隐藏' : null, '权重 ' + t.weight)),
        btn(
          '',
          'trash',
          () =>
            confirm('移除该标签？', t.tag, '移除', async () => {
              await service.removeTag(t.id);
              refresh();
            }),
          '',
          '移除',
        ),
      ),
    ),
  );
}
function renderComments(b, content) {
  const service = api(b.site);
  const post = () =>
    requireLogin(() => {
      const edit = h('textarea', 'input');
      edit.placeholder = '输入公开评论';
      edit.rows = 6;
      edit.maxLength = 5000;
      modal('发表评论', h('div', 'stack', h('small', 'muted', '将使用当前账号公开发布。'), edit), [
        btn(
          '发布',
          null,
          (e) =>
            attempt(async () => {
              await service.comment(b, edit.value);
              dismiss();
              refresh();
              toast('已发布');
            }, e.currentTarget),
          'primary',
        ),
      ]);
    });
  content.append(buttons(btn('写评论', 'add', post, 'outline')));
  const rules = compileRules(prefs);
  const comments = b.comments.filter((c) => !rules.comment(c));
  if (comments.length < b.comments.length)
    content.append(
      btn('已隐藏 ' + (b.comments.length - comments.length) + ' 条评论', 'blind', blockPanel, 'link'),
    );
  for (const c of comments) {
    const score = h('span', 'score', c.score);
    const vote = (up) => (e) => {
      const el = e.currentTarget;
      requireLogin(() =>
        attempt(async () => {
          c.score = await service.voteComment(b, c.id, up);
          score.textContent = c.score;
        }, el),
      );
    };
    content.append(
      h(
        'article',
        'comment',
        h(
          'div',
          'bar',
          h('strong', '', c.author || '匿名'),
          h('small', 'muted', c.date),
          h('div', 'spacer'),
          c.id > 0 &&
            buttons(btn('', 'up', vote(true), '', '赞成'), score, btn('', 'caret', vote(false), '', '反对')),
        ),
        h('p', '', c.text),
      ),
    );
  }
  if (!b.comments.length) content.append(empty('book', '还没有评论'));
}

// 登录信息只从输入控件发送到指定的 Rhai 操作。论坛持久会话由宿主处理，
// 手动 Cookie 只保存在此标签页闭包中，不借 localStorage 向新标签复制。
function setSession(result, raw = '') {
  resetMetadata();
  tasks.pauseAll();
  sessionCookie(raw, result.member);
  me = result;
  stack = [];
  if (here?.book) here.book = summary(here.book);
  if (!raw) put('session-change', crypto.randomUUID());
}
function logout() {
  confirm(
    '清除本地会话？',
    '清除论坛会话和临时 Cookie，不影响收藏、离线文件和个人设置。请同时关闭已打开的原生图集。',
    '清除会话',
    async () => {
      setSession(await invoke({ op: 'logout' }));
      go(path('history'), true);
    },
  );
}
function account() {
  if (!me.loggedIn) return signin();
  const quota = h(
    'p',
    'muted',
    isManual() ? '当前使用临时 Cookie，关闭此标签后失效。' : '使用宿主保存的论坛会话。',
  );
  modal(
    '账号',
    h(
      'div',
      'stack',
      row('会员编号', h('strong', '', me.member)),
      row('ExHentai', h('span', '', me.ex ? '已提供 igneous' : '未提供 igneous')),
      quota,
      btn(
        '检查账号与图片配额',
        'refresh',
        (e) =>
          attempt(async () => {
            const data = await api('eh').quota();
            quota.textContent = data
              ? '已用配额：' + data.used + ' / ' + data.total
              : '站点未提供配额，请检查会话和网络。';
          }, e.currentTarget),
        'option',
      ),
      btn('更新临时 Cookie', 'user', () => signin('cookie'), 'option'),
    ),
    [btn('退出登录', null, logout, 'danger'), btn('完成', null, dismiss, 'primary')],
  );
}
// 登录窗口由宿主独立创建。只依据 init 的能力标记开放入口，不能用版本号猜测，
// 也不尝试从系统浏览器或远程页面读 Cookie。旧版的 open_url 仅用于手动登录。
async function webLogin(signal) {
  // 只翻译宿主的固定错误码，不展示远端正文或带参数的验证网址。
  const messages = {
    unsupported: '此环境未启用网页登录，请更新 AsakoView 和 WebView2。',
    unavailable: '无法使用登录窗口，请确认插件数据目录可写。',
    busy: '已有登录或其他请求正在处理，请稍后再试。',
    inactive: '请切回 ASV-Hentai 后重新打开登录窗口。',
    profile_failed: '无法创建临时登录目录，请检查磁盘空间和写入权限。',
    window_failed: '未能创建登录窗口，请切回 ASV-Hentai 后重试。',
    proxy_unsupported: '登录窗口无法使用当前代理，请在「设置 → 网络和代理」检查连接方式。',
    certificate_error: '论坛证书校验失败，已停止登录。请检查网络和系统时间。',
    browser_failed: '无法打开登录窗口，请检查 WebView2 运行环境。',
    authentication_failed: '登录窗口无法完成网络认证，请检查代理设置。',
    navigation_blocked: '登录页跳转到了许可范围以外的地址，已停止登录。',
    navigation_failed:
      '论坛登录页未能打开。请检查网络与代理；若遇验证页闪退，请更新到 AsakoView 1.5.0 或更高版本。',
    commit_failed: '保存登录状态失败，请检查插件数据目录是否可写。',
    Timeout: '网页登录超时。若验证页一直没有变化，请先检查网络和代理，再重新打开登录窗口。',
  };
  let done;
  try {
    done = await invoke({ op: 'web_login' }, { signal, timeoutMs: 300000 });
  } catch (e) {
    if (signal.aborted || e.message === 'cancelled') throw e;
    throw Error(messages[e.message] || '网页登录没有完成，请重新打开登录窗口。');
  }
  signal.throwIfAborted();
  if (done?.ok !== true) throw Error('网页登录尚未完成。');
  // 等宿主提交之后再读状态，不将“窗口已打开”或“已通过验证”当作登录成功。
  return invoke({ op: 'status', cookie: '' }, { signal });
}
function signin(mode = supportsWebLogin ? 'web' : 'password') {
  const web = mode === 'web',
    cookieMode = mode === 'cookie';
  const name = input('论坛用户名'),
    password = input('论坛密码', '', 'password'),
    cookie = input('粘贴 Cookie', '', 'password');
  password.autocomplete = 'new-password';
  cookie.autocomplete = 'new-password';
  const methods = [
    ...(supportsWebLogin ? [['web', '网页登录']] : []),
    ['password', '账号密码'],
    ['cookie', 'Cookie'],
  ];
  const content = h(
    'div',
    'stack',
    !me.loggedIn &&
      h(
        'div',
        'login-methods',
        ...methods.map(([key, label]) => {
          const b = btn(label, null, () => key !== mode && signin(key), key === mode ? 'active' : '');
          b.setAttribute('aria-pressed', String(key === mode));
          return b;
        }),
      ),
  );
  if (web) {
    content.append(
      h('div', 'login-origin', icon('user', 21), h('strong', '', 'forums.e-hentai.org')),
      h(
        'p',
        'muted',
        '验证页可能会自动刷新，请稍候。进入论坛后登录，想在重启后保持登录请勾选「记住我」。成功后窗口自动关闭，无需复制 Cookie。',
      ),
    );
  } else if (cookieMode) {
    content.append(
      cookie,
      h(
        'p',
        'muted',
        me.loggedIn && !isManual()
          ? '使用当前论坛账号时，可只填 igneous=值 来补充 Ex 会话。临时 Cookie 仅在此标签有效。'
          : '请填入 ipb_member_id=编号; ipb_pass_hash=值。Ex 可追加 igneous=值。仅在此标签有效。',
      ),
      btn('在系统浏览器打开论坛', 'open', () => attempt(() => invoke({ op: 'forum' })), 'option'),
      h('small', 'muted', '系统浏览器不会自动同步登录状态。请勿向他人发送 Cookie。'),
    );
  } else {
    content.append(
      name,
      password,
      h('p', 'muted', '使用论坛账号登录。AsakoView 加密保存登录状态，不保存密码。'),
    );
  }
  const reset = !me.loggedIn && btn('清除本地会话', null, logout, 'link reset-login');
  const label = web ? '打开登录窗口' : cookieMode ? '载入 Cookie' : '登录';
  const submit = btn(
    label,
    null,
    () =>
      attempt(async () => {
        problem('');
        const raw = cookieMode ? cookie.value.trim() : '';
        if (cookieMode && !raw) throw Error('请填写 Cookie。');
        if (mode === 'password' && (!name.value.trim() || !password.value)) {
          throw Error('请填写论坛用户名和密码。');
        }
        // 同一时刻只允许一种登录方式。取消按钮、Esc 和关窗都会中止本次调用。
        content.inert = true;
        if (reset) reset.disabled = true;
        submit.textContent = web ? '等待网页登录…' : '正在登录…';
        try {
          let result;
          if (web) {
            result = await webLogin(signal);
          } else {
            const data = cookieMode
              ? { op: 'status', cookie: raw }
              : { op: 'login', username: name.value.trim(), password: password.value };
            password.value = '';
            cookie.value = '';
            result = await invoke(data, { signal });
          }
          if (signal.aborted) return;
          if (!result?.loggedIn) throw Error('未识别到完整的登录信息。');
          setSession(result, raw);
          dismiss();
          navigation();
          refresh();
          toast(cookieMode ? '已载入临时 Cookie，请在账号中检查配额。' : '已登录');
        } catch (e) {
          if (signal.aborted || (web && e.message === 'cancelled')) return;
          if (errorText(e).startsWith('论坛要求网页验证')) {
            throw Error(
              supportsWebLogin
                ? '论坛要求网页验证。请切换到「网页登录」，在官方页面完成验证。'
                : '论坛要求网页验证。此版 AsakoView 不支持内置登录窗，请切换到「Cookie」使用系统浏览器。',
            );
          }
          throw e;
        } finally {
          content.inert = false;
          if (reset) reset.disabled = false;
          submit.textContent = label;
        }
      }, submit),
    'primary',
  );
  const signal = modal(me.loggedIn ? '更新临时 Cookie' : '登录 E-Hentai', content, [
    reset,
    btn('取消', null, dismiss),
    submit,
  ]);
  // dialog 关闭后节点仍存在。未提交就取消或切换方式时也要清空输入。
  signal.addEventListener(
    'abort',
    () => {
      name.value = password.value = cookie.value = '';
    },
    { once: true },
  );
  for (const el of [name, password, cookie])
    el.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) submit.click();
    };
  (web ? submit : cookieMode ? cookie : name).focus();
}
function network() {
  const mode = select(
    { system: '跟随系统', direct: '直连', custom: '自定义代理' },
    !prefs.proxy ? 'system' : prefs.proxy === 'direct' ? 'direct' : 'custom',
  );
  const addr = input('http://127.0.0.1:7890', mode.value === 'custom' ? prefs.proxy : '');
  mode.onchange = () => {
    addr.hidden = mode.value !== 'custom';
  };
  mode.onchange();
  modal(
    '网络设置',
    h(
      'div',
      'stack',
      row('连接方式', mode),
      addr,
      h('p', 'muted', '仅影响本扩展。自定义代理支持 HTTP 或 HTTPS CONNECT，不含账号、密码和路径。'),
    ),
    [
      btn('取消', null, dismiss),
      btn(
        '保存',
        'tick',
        (e) =>
          attempt(() => {
            const proxy =
              mode.value === 'system' ? '' : mode.value === 'direct' ? 'direct' : addr.value.trim();
            if (mode.value === 'custom') {
              if (!/^https?:\/\/[^\s/?#@\\]+$/i.test(proxy) || !URL.canParse(proxy))
                throw Error('请填写完整的代理地址，不含口令和路径。');
            }
            configure({ proxy });
            dismiss();
            if (here) refresh();
          }, e.currentTarget),
        'primary',
      ),
    ],
  );
}
function clearHistory(includeSearch = false) {
  for (const r of allBooks()) if (r.seen) patchBook(r.item, { seen: null, page: null });
  if (includeSearch) put('search', null);
  draw();
}
function settings() {
  const openedAt = here;
  const opt = (key, values) =>
    select(values, prefs[key], (v) => configure({ [key]: typeof prefs[key] === 'number' ? Number(v) : v }));
  const flag = (key, t) => check(t, prefs[key], (v) => configure({ [key]: v }));
  const usage = h('span', '', '正在统计…');
  const pagesUsed = h('span', '', '正在统计…');
  pageUsage()
    .then(({ count, bytes }) => {
      pagesUsed.textContent = count + ' 页，约 ' + (bytes / 1048576).toFixed(1) + ' MB，不含主动下载';
    })
    .catch(() => {
      pagesUsed.textContent = '当前无法统计本地书页';
    });
  coverUsage()
    .then(({ count, bytes }) => {
      usage.textContent = count + ' 张，约 ' + (bytes / 1048576).toFixed(1) + ' MB';
    })
    .catch(() => {
      usage.textContent = '当前无法统计本地封面';
    });
  const clear = () =>
    confirm(
      '清除临时图片？',
      '会清除封面和在线阅读缓存。下载管理中的作品（包括未完成的任务）会保留。',
      '清理',
      async () => {
        resetScope();
        resetMetadata();
        await clearCache();
        toast('已清理缓存');
        draw();
      },
    );
  const content = h(
    'div',
    'preferences',
    group(
      '站点与账号',
      siteButtons(),
      buttons(
        btn('账号与图片配额', 'user', account, 'outline'),
        btn('网络和代理', 'settings', network, 'outline'),
        btn('全局屏蔽', 'blind', blockPanel, 'outline'),
      ),
    ),
    group(
      '书库',
      row(
        '打开时显示',
        opt('start', {
          home: '最新发布',
          popular: '热门',
          favorites: '云端收藏',
          watched: '关注更新',
          history: '阅读历史',
          downloads: '下载管理',
        }),
      ),
      row('封面尺寸', opt('size', { 145: '小', 174: '中', 210: '大' })),
      flag('japanese', '优先使用日文标题'),
      flag('suggest', '输入时向站点查询标签建议'),
    ),
    group(
      '阅读',
      row('默认排版', opt('layout', { single: '单页', double: '双页', strip: '条漫' })),
      row('适应方式', opt('fit', { contain: '整页', width: '适宽', actual: '原始大小' })),
      row('画布', opt('paper', { dark: '深色', light: '浅色', theme: '跟随主题' })),
      row(
        '预读',
        opt(
          'preload',
          Object.fromEntries(Array.from({ length: 31 }, (_, i) => [i, i ? i + ' 页' : '不预读'])),
        ),
        '较大的预读范围会增加流量和站点配额消耗',
      ),
      row(
        '原生图集分段大小',
        opt('nativeSize', { 1: '每次 1 页', 3: '每次 3 页', 5: '每次 5 页', 10: '每次 10 页' }),
      ),
      flag('rtl', '从右向左翻页'),
      flag('soloCover', '双页时单独显示封面'),
      flag('original', '优先原图（需要权限，可能消耗更多配额）'),
    ),
    group('下载路径', downloadLocation()),
    group(
      '隐私与存储',
      flag('history', '记录阅读与搜索历史'),
      flag('hidden', '隐藏封面和预览图'),
      allBooks().some((r) => r.shelf) &&
        btn(
          '查看旧版收藏记录',
          'history',
          () => {
            dismiss();
            go(path('shelf'));
          },
          'option',
        ),
      row(
        '在线阅读缓存',
        opt('cacheMB', {
          256: '256 MB',
          512: '512 MB',
          1024: '1 GB',
          2048: '2 GB',
          4096: '4 GB',
          8192: '8 GB',
          16384: '16 GB',
          32768: '32 GB',
          65536: '64 GB',
        }),
        pagesUsed,
      ),
      row(
        '封面与预览缓存',
        opt('coverMB', {
          16: '16 MB',
          32: '32 MB',
          64: '64 MB',
          128: '128 MB',
          256: '256 MB',
          512: '512 MB',
          1024: '1 GB',
          2048: '2 GB',
          4096: '4 GB',
        }),
        usage,
      ),
      buttons(
        btn('清除缓存', 'trash', clear, 'outline'),
        btn(
          '清空历史',
          'history',
          () =>
            confirm('清空阅读和搜索历史？', '下载、收藏和书签不受影响。', '清空', () => clearHistory(true)),
          'outline',
        ),
      ),
    ),
  );
  modal(
    '设置',
    content,
    [
      h('small', 'muted', 'ASV-Hentai 1.5.1 · 推荐 AsakoView 1.6.0+'),
      h('div', 'spacer'),
      btn('完成', 'tick', dismiss, 'primary'),
    ],
    true,
  );
  $('#dialog').addEventListener(
    'close',
    () => {
      trimCache();
      // 设置中直接切站或退出时，路由已重建页面，无需取消新请求再加载一次。
      if (here !== openedAt) return;
      toolbar();
      draw();
    },
    { once: true },
  );
}

document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.search')) closeSuggestions();
  if (!e.target.closest('#rail, .hamburger')) shell.classList.remove('expanded');
});
document.addEventListener('keydown', (e) => {
  if (!here || stopReading || $('#dialog').open || e.isComposing) return;
  if (e.key === 'Escape') {
    if ($('.download-menu:popover-open')) return;
    if (pop) closeSuggestions();
    else if (shell.classList.contains('expanded')) shell.classList.remove('expanded');
    else previous();
    return;
  }
  if (e.target.matches('input,textarea,select')) return;
  if (e.key === '/' || (e.ctrlKey && e.key === 'f')) {
    e.preventDefault();
    $('#query').focus();
    $('#query').select();
  }
  if ((e.altKey && e.key === 'ArrowLeft') || e.key === 'Backspace') {
    e.preventDefault();
    previous();
  }
  if (e.key === 'F5') {
    e.preventDefault();
    refresh();
  }
});
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.name !== 'AbortError') toast(errorText(e.reason));
});
window.addEventListener('storage', async (e) => {
  if (e.key === 'shiori.1.quick' && here) navigation();
  // 同账号的其他标签页只接收变更通知。重新从各自的登录会话取数据，
  // 不经 localStorage 传递画廊、分组、备注或会员号，临时会话独立。
  if (e.key === 'shiori.1.favorite-change' && here && me.loggedIn && !isManual()) {
    invalidateCatalog();
    for (const r of [here, ...stack]) {
      if (r.book) r.book = summary(r.book);
      if (r.book || !local(r.feed)) delete r.data;
    }
    if (!stopReading && (here.book || !local(here.feed))) {
      here.scroll = page.scrollTop;
      draw();
    }
    return;
  }
  if (e.key === 'shiori.1.prefs' && here) {
    // 不接管另一窗口的站点和滚动状态。只让“全局”规则与历史隐私立即同步。
    const saved = get('prefs', {});
    const keys = [...Object.keys(ruleFields), 'blockEnabled', 'blockLocal'];
    const changed = keys.some((k) => prefs[k] !== saved[k]);
    prefs.history = saved.history !== false;
    if (changed) {
      for (const key of keys) prefs[key] = saved[key];
      if (!stopReading && !here.book) {
        here.scroll = page.scrollTop;
        draw();
      }
    }
  }
  // 只广播一个随机的变更标记，既不共享临时 Cookie，也不存储会员号码。
  if (e.key !== 'shiori.1.session-change' || !here) return;
  resetMetadata();
  tasks.pauseAll();
  scope?.abort();
  dismiss();
  sessionCookie('');
  if (stopReading) {
    stopReading();
    stopReading = null;
    reader.hidden = true;
    shell.hidden = false;
  }
  stack = [];
  me = {};
  go(path('history'), true);
  await attempt(async () => {
    me = await invoke({ op: 'status' });
    sessionCookie('', me.member);
    navigation();
  });
  toast('登录状态已改变，下载已暂停。');
});
const context = await window.ready;
const supportsWebLogin = context?.capabilities?.web_login === true;
if (!context) {
  document.body.prepend(
    empty(
      'book',
      '请在 AsakoView 1.3.2 或更新版本中使用',
      '在「设置 → 插件与 Mod → 本地插件」导入 ZIP 并启用。',
    ),
  );
} else {
  await attempt(async () => {
    me = await invoke({ op: 'status' });
    sessionCookie('', me.member);
  });
  const launch = parseGalleryURL(context.launch?.url);
  // 旧版的「打开时显示我的收藏」改指当前账号，不改写书目和分组。
  if (prefs.start === 'shelf') configure({ start: 'favorites' });
  // 启动链接优先；普通打开直接恢复用户选定的起始页与默认分类。
  shell.hidden = false;
  if (launch) {
    chrome.webview.postMessage({ type: 'set_title', title: names[launch.site] + ' · ' + launch.gid });
    stack.push(path('home'));
    go({ feed: 'home', site: launch.site, book: launch }, true);
  } else go(path(prefs.start));
}
