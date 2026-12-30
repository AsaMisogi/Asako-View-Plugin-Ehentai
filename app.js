import { setLanguage, htmlLocale } from './i18n.js';
import { tr } from './messages.js';
import { accountError } from './errors.js';
import { parseGalleryURL, galleryURL } from './site.js';
import { filters, filterSummary, snapshot, sameSearch, editGalleryFilters } from './search.js';
import { openReader } from './reader.js';
import {
  favoriteFolder, favoriteTools, usesPostedOrder, favoriteItems, favoriteDate,
  folderPicker, extraFolders, saveExtraFolders, extraFavorites,
} from './favorites.js';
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
  invalidateCover,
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
  errorReason,
  attempt,
  problem,
  dismiss,
  modalOwner,
  modal,
  confirm,
} from './ui.js';

const shell = $('#shell'),
  page = $('#page'),
  rail = $('#rail'),
  bar = $('#toolbar'),
  reader = $('#reader');
const names = { eh: 'E-Hentai', ex: 'ExHentai' };
const pageCount = (n) => (n === 1 ? tr('1 页') : tr('{0} 页', n));
// 只在初始化和切换语言时重建标题。路由、搜索掩码和站点分类键始终不变。
let feeds, categories;
let languagePending = false;
function localize() {
  languagePending = false;
  setLanguage(prefs.uiLanguage);
  feeds = {
    home: [tr('最新发布'), 'home'],
    popular: [tr('热门'), 'fire'],
    toplist: [tr('排行榜'), 'rank'],
    watched: [tr('关注更新'), 'watch'],
    favorites: [tr('云端收藏'), 'heart'],
    shelf: [tr('旧版收藏记录'), 'history'],
    history: [tr('阅读历史'), 'history'],
    marks: [tr('书签'), 'mark'],
    downloads: [tr('下载管理'), 'down'],
    tags: [tr('关注标签'), 'tag'],
  };
  categories = [
    [2, 'Doujinshi', tr('同人志')],
    [4, 'Manga', tr('漫画')],
    [8, 'Artist CG', tr('画师 CG')],
    [16, 'Game CG', tr('游戏 CG')],
    [512, 'Western', tr('西方')],
    [256, 'Non-H', tr('非成人')],
    [32, 'Image Set', tr('图集')],
    [64, 'Cosplay', tr('角色扮演')],
    [128, 'Asian Porn', tr('亚洲真人')],
    [1, 'Misc', tr('其他')],
  ];
}
const category = (value) =>
  categories.find(([, en]) => en.toLowerCase() === value?.toLowerCase())?.[2] || value;
const lang = (value) =>
  ({
    chinese: tr('中文'),
    english: tr('英语'),
    japanese: tr('日语'),
    korean: tr('韩语'),
    spanish: tr('西班牙语'),
  })[value?.toLowerCase()] || value;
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
  picker.setAttribute('aria-label', tr('画廊站点'));
  for (const [code, label] of Object.entries(names)) {
    const active = code === current();
    const button = btn(
      label,
      null,
      () => {
        if (code === current()) return;
        dismiss();
        changeSite(code);
      },
      active ? 'active' : '',
      tr('切换到 {0}', label),
    );
    button.setAttribute('aria-pressed', String(active));
    button.dataset.site = code;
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
// 控件只有一份。切路由时只比对状态；语言切换也不拆掉正在输入的顶栏和滚动区。
const feedButtons = new Map();
const compact = matchMedia('(max-width: 810px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function labelButton(b, label, hint = label) {
  if (label && b.lastChild?.nodeType === Node.TEXT_NODE && b.lastChild.data !== label)
    b.lastChild.data = label;
  if (b.title !== hint) {
    b.title = hint;
    b.setAttribute('aria-label', hint);
  }
}
function drawer(open, animate = true) {
  const toggle = bar.querySelector('.hamburger');
  if (!toggle) return;
  const wasOpen = shell.classList.contains('expanded');
  if (animate && open === wasOpen) return;
  // 只有用户主动开关才允许位移动画；首次跨断点时先撤掉过渡。
  shell.classList.toggle('drawer-motion', animate);
  shell.classList.toggle('expanded', open);
  toggle.setAttribute('aria-expanded', String(open));
  rail.inert = compact.matches && !open;
  if (open) rail.querySelector('.switch').focus({ preventScroll: true });
  else if (wasOpen && compact.matches) toggle.focus({ preventScroll: true });
}
compact.addEventListener('change', () => drawer(false, false));
function buildRail() {
  const site = btn(
    '',
    null,
    () => {
      modal(
        tr('选择站点'),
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
          h('p', 'muted', tr('ExHentai 仅对有访问权限的账号开放。')),
        ),
        [btn(tr('账号设置'), 'user', account)],
      );
    },
    'switch',
    tr('切换 E / Ex 站点'),
  );
  site.replaceChildren(brand(), icon('caret', 16));
  const list = h('div', 'rail-items');
  const add = (ids) =>
    ids.forEach((id) => {
      const [name, symbol] = feeds[id];
      const b = btn(name, symbol, () => go(path(id)));
      feedButtons.set(id, b);
      if (id === 'downloads') {
        const total = tasks.queue.length + Number(!!tasks.active);
        b.append(h('span', 'badge', total || ''));
      }
      list.append(b);
    });
  add(['home', 'popular', 'toplist', 'watched', 'favorites']);
  list.append(h('p', 'section-label', tr('我的书架')));
  add(['history', 'marks', 'downloads', 'tags']);
  list.append(
    btn(tr('搜索历史'), 'search', () => searchHub()),
    btn(tr('标签收藏'), 'pin', () => searchHub('tags')),
    btn(tr('全局屏蔽'), 'blind', blockPanel),
  );

  list.append(
    h(
      'div',
      'section-label quick-header',
      tr('快捷搜索'),
      btn(tr('管理'), null, () => searchHub('quick'), 'link', tr('管理快捷搜索')),
    ),
  );
  let quiet;
  list.addEventListener(
    'scroll',
    () => {
      list.classList.add('scrolling');
      clearTimeout(quiet);
      quiet = setTimeout(() => list.classList.remove('scrolling'), 700);
    },
    { passive: true },
  );
  rail.append(
    site,
    siteButtons(),
    list,
    h(
      'div',
      'rail-footer',
      btn(h('span', 'ellipsis'), 'user', account, '', tr('登录')),
      btn('', 'settings', settings, '', tr('设置')),
    ),
  );
}
// 快捷项身份由检索条件而非名称决定。按目标顺序插入/移动，未变化的按钮保留焦点。
const shortcutNodes = new Map();
function patchShortcuts() {
  const list = rail.querySelector('.rail-items');
  const top = list.scrollTop;
  let cursor = list.querySelector('.quick-header').nextElementSibling;
  const keep = new Set();
  for (const s of stored()) {
    const key = s.tag ? 'tag:' + s.tag.toLowerCase() : JSON.stringify(snapshot(s));
    if (keep.has(key)) continue;
    keep.add(key);
    let b = shortcutNodes.get(key);
    if (!b) {
      b = btn('', s.tag ? 'tag' : 'pin', null, 'shortcut');
      b.append(h('span', 'ellipsis'));
      shortcutNodes.set(key, b);
    }
    b.onclick = () => runShortcut(s);
    const label = shortcutTitle(s);
    if (b.lastChild.textContent !== label) b.lastChild.textContent = label;
    b.setAttribute('aria-label', label);
    b.title = shortcutDetail(s) || label;
    if (cursor !== b) list.insertBefore(b, cursor);
    else cursor = cursor.nextElementSibling;
  }
  for (const [key, b] of shortcutNodes) {
    if (keep.has(key)) continue;
    b.remove();
    shortcutNodes.delete(key);
  }
  list.scrollTop = top;
  const pin = $('.pin-search');
  if (pin) syncPin(pin, here);
}
// 只有用户明确保存的本地别名才按会员号写入；不持久化论坛返回值或密码登录名。
const aliasKey = () => 'alias.' + me.member;
function localAlias() {
  const value = me.loggedIn && get(aliasKey());
  return typeof value === 'string' ? value : '';
}
const accountName = () => me.name || me.homeName || '';

// 名称只作纯文本展示。辅助技术始终读出按钮用途，完整名称与编号留给悬停提示。
function accountLabel() {
  const button = rail.querySelector('.rail-footer button');
  const name = me.loggedIn ? localAlias() || accountName() || tr('已登录') : tr('登录');
  if (button.lastChild.textContent !== name) button.lastChild.textContent = name;
  button.title = me.loggedIn ? name + ' · #' + me.member : name;
  button.setAttribute('aria-label', me.loggedIn ? tr('管理账号') : tr('登录'));
}
function navigation(relabel = false) {
  const first = !rail.firstChild;
  if (first) buildRail();
  const list = rail.querySelector('.rail-items');
  const picker = rail.querySelector('.site-selector');
  const brandSite = rail.querySelector('.identity small');
  if (brandSite.textContent !== names[current()]) brandSite.textContent = names[current()];
  for (const b of picker.children) {
    const code = b.dataset.site,
      active = code === current();
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
    if (relabel) labelButton(b, names[code], tr('切换到 {0}', names[code]));
  }
  accountLabel();
  if (relabel) {
    labelButton(rail.querySelector('.switch'), '', tr('切换 E / Ex 站点'));
    labelButton(rail.querySelector('.rail-footer .square'), '', tr('设置'));
    picker.setAttribute('aria-label', tr('画廊站点'));
    list.querySelector('p').textContent = tr('我的书架');
    const quick = list.querySelector('.quick-header');
    quick.firstChild.data = tr('快捷搜索');
    labelButton(quick.lastChild, tr('管理'), tr('管理快捷搜索'));
    let prev = quick;
    for (const name of ['全局屏蔽', '标签收藏', '搜索历史']) {
      prev = prev.previousElementSibling;
      labelButton(prev, tr(name));
    }
  }
  if (first || relabel) patchShortcuts();
  for (const [id, b] of feedButtons) {
    if (relabel) {
      b.childNodes[1].data = feeds[id][0];
      labelButton(b, '', feeds[id][0]);
    }
    const active = here.feed === id && (!here.query || id === 'favorites');
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  const position = () => {
    const active = list.querySelector('[aria-current]');
    if (active && list.clientWidth)
      list.style.setProperty('--nav-y', active.offsetTop + (active.offsetHeight - 18) / 2 + 'px');
    list.classList.toggle('has-current', !!active);
  };
  position();
  if (first) {
    new ResizeObserver(position).observe(list);
    requestAnimationFrame(() => list.classList.add('tracked'));
  }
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
const shortcutTitle = (s) => s.name || s.tag || s.query || filterSummary(s, categories) || tr('全部画廊');
const shortcutDetail = (s) =>
  text(s.name && (s.tag || s.query), s.feed === 'watched' && tr('关注更新'), filterSummary(s, categories));
function submitSearch(r, preserveDraft = false) {
  closeSuggestions();
  // 分类与重置只改变已提交的检索，不是提交搜索框里尚未完成的草稿。
  if (!preserveDraft) draft = false;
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
function applyFilters(route, preserveDraft = false) {
  put('filters.' + route.feed, filters(route));
  submitSearch({ ...path(route.feed), ...route }, preserveDraft);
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
  patchShortcuts();
}
function syncPin(button, route) {
  const fixed = pinned(route);
  labelButton(button, fixed ? tr('取消固定') : tr('固定搜索'));
  button.setAttribute('aria-pressed', String(fixed));
}
function pinButton(r) {
  const b = btn(
    tr('固定搜索'),
    'pin',
    () => {
      const fixed = pinned(r);
      const list = stored().filter((s) => !sameSearch(s, r));
      if (!fixed) list.unshift(snapshot(r));
      updateShortcuts(list);
      toast(fixed ? tr('已取消固定') : tr('已保存到快捷搜索'));
    },
    'outline pin-search',
  );
  syncPin(b, r);
  return b;
}
const isSavedTag = (tag) => pinned({ tag });
function toggleSavedTag(tag) {
  const added = !isSavedTag(tag);
  const list = stored().filter((s) => !sameSearch(s, { tag }));
  if (added) list.unshift({ tag, query: toTag(tag) });
  updateShortcuts(list);
  toast(added ? tr('已加入标签收藏') : tr('已取消收藏标签'));
}
function searchHub(tab = 'history') {
  closeSuggestions();
  drawer(false);
  const labels = { history: tr('搜索历史'), quick: tr('快捷搜索'), tags: tr('标签收藏') };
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
    modal(tags ? tr('取消收藏标签？') : tr('删除快捷搜索？'), h('p', 'muted', shortcutTitle(s)), [
      btn(tr('取消'), null, again),
      btn(
        tr('删除'),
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
    const field = input(tr('显示名称'), shortcutTitle(s));
    field.maxLength = 80;
    const save = btn(
      tr('保存'),
      'tick',
      () => {
        const name = field.value.trim();
        if (!name) return problem(tr('请输入名称。'));
        updateShortcuts(stored().map((x) => (sameSearch(x, s) ? { ...x, name } : x)));
        again();
      },
      'primary',
    );
    field.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) save.click();
    };
    modal(
      tr('重命名'),
      h('div', 'stack', field, h('small', 'muted', s.tag || s.query || filterSummary(s, categories))),
      [btn(tr('取消'), null, again), save],
    );
    field.select();
  };
  const fill = (s) => {
    dismiss();
    const field = $('#query');
    field.value = tags ? [field.value.trim(), s.query].filter(Boolean).join(' ') : s.query;
    draft = true;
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
          btn('', tags ? 'add' : 'arrow', () => fill(s), '', tags ? tr('追加到搜索框') : tr('填入搜索框')),
        !history &&
          btn(
            '',
            'up',
            () => {
              updateShortcuts([s, ...stored().filter((x) => !sameSearch(x, s))]);
              searchHub(tab);
            },
            '',
            tr('移到顶部'),
          ),
        !history && btn(tr('重命名'), null, () => rename(s), 'link'),
        btn('', history ? 'close' : 'trash', () => remove(s), '', history ? tr('删除此记录') : tr('删除')),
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
            ? tr('暂无搜索历史')
            : tr('已关闭历史记录，旧记录不会在这里显示。')
          : tags
            ? tr('在详情页点击标签，选择收藏，就能在这里再次搜索。')
            : tr('搜索或筛选画廊后，点击「固定搜索」保存当前条件。'),
      ),
    );
  const footer = [];
  if (history && get('search', []).length)
    footer.push(
      btn(
        tr('清空搜索历史'),
        'trash',
        () => {
          modal(tr('清空搜索历史？'), h('p', 'muted', tr('阅读历史、快捷搜索和标签收藏都会保留。')), [
            btn(tr('取消'), null, again),
            btn(
              tr('清空'),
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
  const signal = modal(tr('搜索管理'), h('div', 'stack search-hub', tabs, list), footer, true);
  trackStrip(tabs, signal)((i) => Object.keys(labels)[i] === tab);
}
function suggestions(field, remote = false) {
  // 连续输入时沿用同一浮层，只换内容，避免每击键都重新触发入场动画。
  clearTimeout(tipTimer);
  searchTip?.abort();
  const q = field.value.trim();
  const match = (s) => s.toLowerCase().includes(q.toLowerCase());
  const tip = (pop ??= h('div', 'suggestions'));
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
  tip.replaceChildren(
    entries,
    h(
      'div',
      'suggestion-actions',
      btn(tr('搜索历史'), 'history', () => searchHub()),
      btn(tr('快捷搜索'), 'pin', () => searchHub('quick')),
      btn(tr('标签收藏'), 'tag', () => searchHub('tags')),
    ),
  );
  if (!tip.isConnected) field.parentElement.append(tip);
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
      if (!control.signal.aborted && tip.isConnected)
        for (const tag of tags.slice(0, 7))
          add(tag, 'tag', () => search(q.slice(0, -part.length) + toTag(tag)));
    } catch {
      /* 补全是可选增强，失败后仍可用回车搜索。 */
    }
  }, 400);
}
// 只在明确提交或没有草稿的路由同步时写 value。即使写回相同值也可能移动 IME 选区。
let composing = false,
  draft = false;

// 书库与阅读器共用本标签的显示状态。宿主回传的是目标值而非“再切一次”，
// 主题更新或收到本次操作的回声时不重复播放动画，也不抢走输入框焦点。
let linked = false, collapsed = false;
let exitCorner, pageMotion;
function setBars(hidden, fromHost = false) {
  if (collapsed === hidden) return;
  collapsed = hidden;
  if (hidden) {
    closeSuggestions();
    drawer(false);
    if (bar.contains(document.activeElement)) page.focus({ preventScroll: true });
  }
  bar.inert = hidden;
  // 只在切换时测量一次正文位移，包含浏览器滚动锚定造成的抵消量。
  // 反向连点从当前可见位置继续，不逐帧改边距或重排全部封面。
  const first = !shell.hidden && !reduced.matches && page.firstElementChild;
  const from = first && first.getBoundingClientRect().top;
  pageMotion?.cancel();
  shell.classList.toggle('bars-hidden', hidden);
  if (first) {
    const dy = from - first.getBoundingClientRect().top;
    if (dy) pageMotion = page.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
      { duration: 185, easing: getComputedStyle(bar).getPropertyValue('--ease-out') });
  }
  if (exitCorner) exitCorner.hidden = !hidden || !document.fullscreenElement;
  reader.dispatchEvent(new CustomEvent('bars', { detail: hidden }));
  if (linked && !fromHost)
    chrome.webview.postMessage({ type: 'view_bars', collapsed: hidden });
}
function syncFullscreen() {
  const full = !!document.fullscreenElement;
  exitCorner.hidden = !full || !collapsed;
  for (const b of document.querySelectorAll('button.fullscreen')) {
    b.replaceChildren(icon(full ? 'restore' : 'fullscreen'));
    labelButton(b, '', full ? tr('退出全屏 (Esc)') : tr('进入全屏 (Shift+F)'));
    b.setAttribute('aria-pressed', String(full));
  }
}
async function toggleFullscreen() {
  try {
    // 全屏的对象是文档根而非阅读器。关书、打开弹窗和换路由都无需退全屏。
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast(tr('当前无法进入全屏，请在单个窗格中重试。'));
  }
}
function bindView(context) {
  linked = context.capabilities?.view_controls === true;
  let immersive = false, beforeImmersive = false;
  const port = chrome.webview;
  const register = () => port.postMessage({ type: 'view_bars', collapsed });
  if (linked) {
    collapsed = !!context.barsCollapsed;
    // 工具栏隐藏后仍保留退出路径。鼠标靠近右上角或键盘聚焦才显形，
    // 不在漫画上常驻图标；触屏没有悬停，直接显示。
    exitCorner = btn('', 'restore', toggleFullscreen, 'fullscreen exit-corner');
    exitCorner.hidden = true;
    document.body.append(exitCorner);
    register();
    // 初始化可能横跨一次切签。后台挂载不能修改窗口，回来后重新认领当前视图。
    window.addEventListener('asako:active', () => {
      if (window.asako.active) register();
    });
    document.addEventListener('fullscreenchange', () => {
      syncFullscreen();
      port.postMessage({ type: 'view_fullscreen' });
    });
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey ||
          e.target.closest('input, textarea, select, [contenteditable]') || $('#dialog').open) return;
      if (e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (!e.repeat) toggleFullscreen();
      }
    }, true);
  }
  const apply = (data) => {
    if (typeof data.immersive === 'boolean' && immersive !== data.immersive) {
      // F10 改的是窗口模式，不是工具栏。进出时主动同步一次目标值，让模式内
      // 的 F11 从实际显示状态反转；普通 context 回声只落地，不再回发。
      immersive = data.immersive;
      if (immersive) beforeImmersive = collapsed;
      setBars(immersive || beforeImmersive);
    } else if (linked && typeof data.barsCollapsed === 'boolean') {
      setBars(data.barsCollapsed, true);
    }
  };
  apply(window.asakoContext || context);
  port.addEventListener('message', ({ data }) => {
    if (data.type === 'context') apply(data);
    if (data.type === 'exit_fullscreen' && document.fullscreenElement) {
      toggleFullscreen();
      if (data.reason === 'split') toast(tr('当前无法进入全屏，请在单个窗格中重试。'));
    }
  });
}
function hideCovers() {
  configure({ hidden: !prefs.hidden });
  images.syncPrivacy();
  toolbar();
}
function buildToolbar() {
  const field = input('', '', 'search');
  field.id = 'query';
  field.maxLength = 512;
  field.onfocus = () => suggestions(field);
  // WebView2 没有可靠的 oncompositionstart 属性，必须注册组合事件本身；
  // 开始组词就撤销上个词的远端防抖，即便暂时还没收到下一次 input。
  field.addEventListener('compositionstart', () => {
    composing = draft = true;
    clearTimeout(tipTimer);
    searchTip?.abort();
  });
  field.addEventListener('compositionend', () => {
    composing = false;
    if (document.activeElement === field) suggestions(field, true);
  });
  field.oninput = (e) => {
    draft = field.value !== (here.book ? '' : here.query || '');
    suggestions(field, !composing && !e.isComposing);
  };
  const holder = h(
    'div',
    'search',
    field,
    btn('', 'history', () => searchHub(), 'search-log', tr('历史与快捷搜索')),
    btn('', 'filter', () => filterPanel(field.value), 'filters', tr('筛选与分区')),
    btn('', 'search', () => search(field.value), 'run-search', tr('搜索')),
  );
  holder.onkeydown = (e) => {
    if (e.isComposing || composing) return;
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
  const menu = btn('', 'menu', () => drawer(!shell.classList.contains('expanded')), 'hamburger');
  menu.setAttribute('aria-controls', 'rail');
  const reload = btn(
    '',
    'refresh',
    () => {
      const svg = reload.firstChild;
      if (!reduced.matches) {
        svg.getAnimations().forEach((a) => a.cancel());
        svg.animate([{ transform: 'rotate(-180deg)' }, { transform: 'rotate(0)' }], {
          duration: 330,
          easing: 'cubic-bezier(.16,.8,.28,1)',
        });
      }
      refresh();
    },
    'reload',
  );
  const display = btn(
    '',
    null,
    () => {
      configure({ view: prefs.view === 'grid' ? 'list' : 'grid' });
      const cards = page.querySelector('.cards');
      if (cards) {
        cards.classList.replace(prefs.view === 'grid' ? 'list' : 'grid', prefs.view);
        // 历史两种布局共用书键和封面，不重新初始化搜索框、输入法或图片观察器。
        if (here.feed === 'history') {
          for (const el of cards.children) el.classList.toggle('book-row', prefs.view === 'list');
          if (!reduced.matches) cards.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 130 });
        }
      }
      toolbar();
    },
    'display',
  );
  const privacy = btn('', null, hideCovers, 'privacy');
  for (const control of [display, privacy]) {
    control.onmousedown = (e) => {
      if (document.activeElement === field) e.preventDefault();
    };
  }
  bar.append(menu, btn('', 'back', previous, 'back'), reload, holder, h('div', 'spacer'), privacy, display);
  if (linked) bar.append(btn('', 'fullscreen', toggleFullscreen, 'fullscreen'));
  bar.append(btn('', 'up', () => setBars(true), 'collapse-bars'));
  const show = btn('', 'caret', () => setBars(false), 'restore-bars');
  $('#desk').append(show);
  shell.classList.toggle('bars-hidden', collapsed);
  bar.inert = collapsed;
  drawer(false, false);
  page.addEventListener('scroll', syncScroll, { passive: true });
}
function syncScroll() {
  bar.classList.toggle('scrolled', page.scrollTop > 4);
}
function toolbar(route = false) {
  if (!bar.firstChild) buildToolbar();
  const field = $('#query');
  if (route) {
    closeSuggestions();
    const value = here.book ? '' : here.query || '';
    if (!draft && !composing && document.activeElement !== field && field.value !== value)
      field.value = value;
  }
  const favorite = here.feed === 'favorites' && !here.book;
  field.placeholder = favorite ? tr('在当前云端收藏夹中搜索') : tr('搜索标题、标签或粘贴画廊链接');
  field.setAttribute('aria-label', field.placeholder);
  const filtering = favorite
    ? here.favcat != null
    : !!filterSummary(searchFilters(here.feed === 'watched' && !here.book ? 'watched' : 'home'), categories);
  bar.querySelector('.filters').classList.toggle('chosen', filtering);
  bar.querySelector('.back').disabled = !stack.length;
  for (const [selector, label] of [
    ['.hamburger', tr('导航菜单')],
    ['.back', tr('返回')],
    ['.reload', tr('重新载入')],
    ['.search-log', tr('历史与快捷搜索')],
    ['.filters', tr('筛选与分区')],
    ['.run-search', tr('搜索')],
  ])
    labelButton(bar.querySelector(selector), '', label);
  const toggle = (selector, pressed, symbol, hint) => {
    const b = bar.querySelector(selector);
    if (b.getAttribute('aria-pressed') !== String(pressed)) {
      b.setAttribute('aria-pressed', String(pressed));
      b.replaceChildren(icon(symbol));
    }
    labelButton(b, '', hint);
  };
  toggle(
    '.privacy',
    prefs.hidden,
    prefs.hidden ? 'blind' : 'eye',
    prefs.hidden ? tr('显示封面与预览') : tr('隐藏封面与预览'),
  );
  const grid = prefs.view === 'grid';
  bar.querySelector('.display').hidden = !!here.book || ['marks', 'downloads', 'tags'].includes(here.feed);
  toggle('.display', !grid, grid ? 'list' : 'grid', grid ? tr('切换到列表') : tr('切换到网格'));
  labelButton(bar.querySelector('.collapse-bars'), '', tr('收起工具栏 (F)'));
  labelButton($('.restore-bars'), '', tr('展开工具栏 (F)'));
  if (linked) syncFullscreen();
}
function filterPanel(q) {
  closeSuggestions();
  if (here.feed === 'favorites' && !here.book) {
    const list = { all: tr('全部收藏夹') };
    for (let i = 0; i < 10; i++) list['f' + i] = here.data?.favNames?.[i] || tr('收藏夹 {0}', i);
    const fav = select(list, here.favcat != null ? 'f' + here.favcat : 'all');
    const query = input(tr('搜索收藏夹'), q, 'search');
    query.maxLength = 512;
    return modal(
      tr('筛选云端收藏'),
      h(
        'div',
        'stack',
        row(tr('收藏夹'), fav),
        query,
        h('small', 'muted', tr('限定范围：title: 标题、tag: 标签、comment: 评论、favnote: 收藏备注。')),
      ),
      [
        btn(
          tr('应用筛选'),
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
  drawer(false);
  navigation();
  toolbar(true);
  return draw();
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
// 路由拥有页面，阅读器仅暂停页面。仅真正离开路由时销毁观察器和已经解码的 URL。
function resetScope() {
  scope?.abort();
  scope = new AbortController();
  images = imagePool(scope.signal);
  return scope.signal;
}

// 宿主的 thumb 具有固定低优先级。在入口再分「眼前」和「一屏内」两队，
// 缓冲区最多占一个名额；滑远立即撤销订阅，不把整个长列表塞入宿主队列。
function imagePool(signal) {
  const sources = new Map(),
    visible = new Set(),
    near = new Set(),
    retained = new Set();
  let paused = false,
    frame = 0,
    running = 0,
    warming = 0;
  function release(s) {
    s.task?.abort();
    s.task = null;
    if (s.object) URL.revokeObjectURL(s.object);
    s.object = null;
    s.img.className = '';
    s.img.removeAttribute('src');
    retained.delete(s);
  }
  function queue() {
    if (!frame && !paused && !signal.aborted) frame = requestAnimationFrame(drain);
  }
  function drain() {
    frame = 0;
    if (paused || signal.aborted || prefs.hidden) return;
    for (const group of [visible, near]) {
      const buffer = group === near;
      for (const s of group) {
        if (running >= 5 || (buffer && warming)) return;
        if (!s.box.isConnected || s.object || s.task || s.retry) continue;
        show(s, buffer);
      }
    }
  }
  // 重试按钮保持为 tile 内独立的键盘命中区，事件不冒泡到阅读或详情入口。
  function failure(s) {
    const retry = (s.retry = h('span', 'thumb-retry', icon('refresh', 15), tr('重试')));
    retry.setAttribute('role', 'button');
    retry.setAttribute('aria-label', tr('重试图片'));
    retry.tabIndex = 0;
    retry.onclick = async (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (retry.hasAttribute('aria-busy')) return;
      retry.setAttribute('aria-busy', 'true');
      try {
        if (s.url) await invalidateCover(s.url);
        if (signal.aborted || s.retry !== retry || !s.box.isConnected) return;
        retry.remove();
        s.retry = null;
        queue();
      } catch (error) {
        retry.removeAttribute('aria-busy');
        if (retry.isConnected) toast(errorText(error));
      }
    };
    retry.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        retry.click();
      }
    };
    s.box.append(retry);
  }
  async function show(s, buffer) {
    const task = (s.task = new AbortController());
    ++running;
    if (buffer) ++warming;
    const start = performance.now();
    try {
      const blob = await s.load(task.signal);
      if (task.signal.aborted || !s.box.isConnected) return;
      if (!blob) throw Error(tr('暂时没有预览'));
      s.img.src = s.object = URL.createObjectURL(blob);
      await s.img.decode();
      if (task.signal.aborted) return;
      // 同帧命中的内存图直接显像，冷图只在实际解码完成后播放合成层淡入。
      s.img.className = performance.now() - start < 16 ? 'ready hot' : 'ready';
    } catch {
      if (task.signal.aborted) return;
      release(s);
      if (s.box.isConnected) failure(s);
    } finally {
      if (s.task === task) s.task = null;
      --running;
      if (buffer) --warming;
      queue();
    }
  }
  const watch = (group, rootMargin) =>
    new IntersectionObserver(
      (entries) => {
        if (paused || signal.aborted || prefs.hidden) return;
        for (const { target, isIntersecting } of entries) {
          const s = sources.get(target);
          if (!s) continue;
          if (isIntersecting) {
            group.add(s);
            retained.delete(s);
          } else {
            group.delete(s);
            if (near.has(s) || visible.has(s)) continue;
            if (s.task) release(s);
            else if (s.object) retained.add(s);
          }
        }
        // 已解码图片短距离回滚不重载，超过上限才归还最远的 ObjectURL。
        while (retained.size > 120) release(retained.values().next().value);
        queue();
      },
      { root: page, rootMargin },
    );
  const front = watch(visible, '0px'),
    buffer = watch(near, '360px 0px');
  function mount(s) {
    if (!s.load || prefs.hidden) return;
    if (!s.img.parentNode) s.box.append(s.img);
    if (paused) return;
    front.observe(s.box);
    buffer.observe(s.box);
  }
  function forget(root) {
    for (const box of root.querySelectorAll('.cover')) {
      const s = sources.get(box);
      if (!s) continue;
      front.unobserve(box);
      buffer.unobserve(box);
      near.delete(s);
      visible.delete(s);
      release(s);
      sources.delete(box);
    }
  }
  function pause() {
    paused = true;
    cancelAnimationFrame(frame);
    frame = 0;
    front.disconnect();
    buffer.disconnect();
    visible.clear();
    near.clear();
    for (const s of sources.values()) if (s.task) release(s);
  }
  signal.addEventListener(
    'abort',
    () => {
      pause();
      for (const s of sources.values()) release(s);
      sources.clear();
    },
    { once: true },
  );
  return {
    add(box, url, load) {
      const img = h('img', '');
      img.alt = '';
      img.decoding = 'async';
      const s = { box, url, load, img };
      sources.set(box, s);
      mount(s);
    },
    forget,
    pause,
    resume() {
      paused = false;
      for (const s of sources.values()) mount(s);
    },
    syncPrivacy() {
      pause();
      for (const s of sources.values()) {
        release(s);
        s.img.remove();
        s.retry?.remove();
        s.retry = null;
        s.box.firstChild.replaceWith(icon(prefs.hidden ? 'blind' : 'book', 25));
      }
      this.resume();
    },
  };
}
function cover(item, preview = false) {
  const box = h('div', 'cover', icon(prefs.hidden ? 'blind' : 'book', 25));
  if (preview && item.width && item.height) box.style.aspectRatio = item.width + '/' + item.height;
  const url = preview ? item.thumb : item.cover;
  const load = preview
    ? item.local || ((signal) => previewBlob(item, signal))
    : (signal) => thumb(url, signal);
  images.add(box, url, url || item.local ? load : null);
  return box;
}

// 同一个哨兵负责列表和预览；只允许一个在途请求。离开页面、切换预览标签
// 或进入阅读器会终止旧链。过滤后连续空页、服务器重复游标不能形成请求风暴。
function autoAppend(container, signal, more, append, label) {
  if (!more()) return;
  const end = h('div', 'stream-end muted');
  end.setAttribute('role', 'status');
  container.append(end);
  let pending,
    paused = false,
    manual = false,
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
    if (pending || paused || signal.aborted || !end.isConnected || !more()) return;
    const task = (pending = new AbortController());
    const active = AbortSignal.any([signal, task.signal]);
    manual = false;
    stop();
    end.replaceChildren(spin(tr('载入更多{0}…', label)));
    try {
      const added = await append(active);
      if (active.aborted || !end.isConnected) return;
      if (!more()) {
        end.textContent = tr('已加载全部{0}', label);
        return;
      }
      skipped = added ? 0 : skipped + 1;
      if (skipped >= 3) {
        manual = true;
        end.replaceChildren(
          tr('连续多页没有可显示的内容'),
          btn(
            tr('继续查找'),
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
      if (active.aborted || !end.isConnected) return;
      manual = true;
      end.replaceChildren(h('span', '', errorText(e)), btn(tr('重试'), 'refresh', load, 'outline'));
    } finally {
      if (pending === task) pending = null;
    }
  }
  // 暂停可以反复发生。保留游标、手动重试和连续空页保护，恢复时重新判断是否触底。
  page.addEventListener(
    'suspend',
    () => {
      paused = true;
      stop();
      pending?.abort();
      pending = null;
    },
    { signal },
  );
  page.addEventListener(
    'resume',
    () => {
      paused = false;
      if (!manual && more()) observer.observe(end);
    },
    { signal },
  );
  observer.observe(end);
}
// 先呈现已掌握的信息，后台只补列表缺失的字段。启用标签屏蔽时，未核对的
// 卡片用等宽占位，不挂载图片、不提前下载，避免被屏蔽的封面短暂闪现。
function paintGallery(r, heading, tools, body, signal) {
  const rules = compileRules(prefs);
  const favorites = r.feed === 'favorites';
  // 本机分组没有站点收藏时间，在相应收藏夹置顶标明来源。两类卡片共用屏蔽、
  // 加载和去重流程；后续云端页不能把同一本书重复插入列表。
  const localPins = favorites ? extraFavorites(me.member, r) : [];
  const pending = new Set();
  const loaded = new Map();
  const visited = new Set(r.data.visited || []);
  const count = h('span', 'count');
  const notice = h('div', 'list-notice');
  const cards = h('div', 'cards ' + prefs.view);
  const rows = new Map();
  let hidden = 0;
  // 观察卡片而非封面：开启隐图或尚待标签核对的占位也能进入高优先批次。
  const visibleBooks = new Set(),
    books = new WeakMap(),
    failed = new Set();
  const visibility = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const b = books.get(target);
        if (!b || rows.get(b) !== target) continue;
        if (isIntersecting) visibleBooks.add(b);
        else visibleBooks.delete(b);
      }
    },
    { root: page },
  );
  signal.addEventListener('abort', () => visibility.disconnect(), { once: true });
  function track(b, tile) {
    rows.set(b, tile);
    books.set(tile, b);
    visibility.observe(tile);
  }
  function supplement(missing) {
    if (!missing.length) return;
    // 等首轮布局和滚动恢复后再取可见集；后续批次由 hydrate 实时重排。
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (signal.aborted) return;
        hydrate(missing, api(r.site), signal, update, {
          visible: (b) => visibleBooks.has(b),
          priority: 1,
        }).catch(() => {
          if (!signal.aborted)
            update(
              missing.filter((b) => pending.has(b)),
              new Map(),
            );
        });
      }),
    );
  }
  function retryFailed() {
    const missing = [...failed];
    failed.clear();
    for (const b of missing) {
      pending.add(b);
      if (rules.needsTags) {
        const tile = ghostTile();
        rows.get(b).replaceWith(tile);
        track(b, tile);
      }
    }
    status();
    supplement(missing);
  }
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
      const tile = rules.needsTags && pending.has(b) ? ghostTile() : galleryTile(b);
      track(b, tile);
      fragment.append(tile);
    }
    cards.append(fragment);
    status();
    supplement(missing);
    return rows.size - before;
  }
  function status() {
    count.textContent = String(rows.size - (rules.needsTags ? pending.size + failed.size : 0));
    notice.replaceChildren();
    if (hidden) notice.append(btn(tr('已屏蔽 {0} 项', hidden), 'blind', blockPanel, 'link'));
    if (pending.size && rules.needsTags)
      notice.append(h('small', 'muted', tr('核对标签中 · {0}', pending.size)));
    if (failed.size)
      notice.append(
        btn(
          rules.needsTags ? tr('{0} 项未核对，暂时隐藏 · 重试', failed.size) : tr('补全页数失败 · 重试'),
          'refresh',
          retryFailed,
          'link',
        ),
      );
    message.replaceChildren();
    if (!rows.size && !failed.size && !r.data.next)
      message.append(
        empty(
          'search',
          hidden ? tr('本页内容已全部屏蔽') : tr('没有匹配的画廊'),
          hidden ? tr('可在全局屏蔽里调整规则。') : tr('试试其他关键词，或调整筛选与屏蔽规则。'),
          hidden
            ? btn(tr('全局屏蔽'), 'blind', blockPanel, 'outline')
            : btn(tr('调整筛选'), 'filter', () => filterPanel(r.query || ''), 'outline'),
        ),
      );
  }
  function update(batch, found) {
    if (signal.aborted) return;
    // 先记下可见的真实卡片及其屏幕位置。补全发布日期后可能插入更早的作品，
    // 不以底部哨兵为锚，否则升序时会连带触发下一页。
    let anchor, y;
    if (favorites && page.scrollTop > 0) {
      // Set 的顺序是进入视口的时刻，不是几何顺序。跳过被磨砂顶栏盖住的上一行。
      const edge = bar.getBoundingClientRect().bottom;
      for (const b of visibleBooks) {
        const node = rows.get(b);
        if (!node?.matches('button')) continue;
        const rect = node.getBoundingClientRect();
        if (rect.bottom <= edge || rect.top >= innerHeight) continue;
        if (!anchor || Math.abs(rect.top - edge) < Math.abs(y - edge)) {
          anchor = node;
          y = rect.top;
        }
      }
    }
    for (const b of batch) {
      pending.delete(b);
      const old = rows.get(b);
      if (!old) continue;
      if (!found.has(b)) {
        failed.add(b);
        if (rules.needsTags) {
          // 只留位置标记，重试成功后仍插回原位，绝不泄露未经核对的图。
          const marker = document.createComment('pending');
          visibility.unobserve(old);
          visibleBooks.delete(b);
          old.replaceWith(marker);
          rows.set(b, marker);
        }
      } else if (rules.gallery(b)) {
        visibility.unobserve(old);
        visibleBooks.delete(b);
        images.forget(old);
        old.remove();
        rows.delete(b);
        hidden++;
      } else if (rules.needsTags) {
        const tile = galleryTile(b);
        visibility.unobserve(old);
        old.replaceWith(tile);
        track(b, tile);
      } else {
        // 不重建已经显示的图片，避免网络慢时读者看到二次闪烁。
        const art = old.querySelector('.cover');
        if (b.pages && !art.querySelector('.pages')) art.append(h('span', 'pages', pageCount(b.pages)));
        old.title = old.querySelector('.caption strong').textContent = titleOf(b);
        old.querySelector('.by:not(.ellipsis)').textContent = favorites
          ? text(favoriteDate(b, record(b)), b.uploader)
          : text(b.uploader, b.posted);
        readingProgress(art, b, record(b).page);
        old.querySelector('.meta .ellipsis').textContent = text(category(b.category), lang(b.language));
        old.querySelector('.by.ellipsis').textContent = b.tags.slice(0, 5).join('   ');
      }
    }
    if (favorites && usesPostedOrder(r)) reorder(false);
    status();
    if (anchor?.isConnected) page.scrollTop += anchor.getBoundingClientRect().top - y;
  }
  append(favorites ? [...localPins, ...favoriteItems(r)] : r.data.items);
  const reorder = (reset = true) => {
    // 已合并的收藏始终参与排序。用节点移动而非重建保住封面、事件和补全任务。
    let cursor = cards.firstChild;
    for (const b of [...localPins, ...favoriteItems(r, loaded)]) {
      const tile = rows.get(b);
      if (!tile) continue;
      const date = tile.querySelector?.('.by:not(.ellipsis)');
      if (date && reset) {
        const value = text(favoriteDate(b, record(b)), b.uploader);
        if (date.textContent !== value) date.textContent = value;
      }
      if (cursor !== tile) cards.insertBefore(tile, cursor);
      else cursor = cursor.nextSibling;
    }
    if (reset) page.scrollTop = 0;
  };
  // 首批可能由 missingMetadata 直接补上日期；仅按发布日期排序时需要校正。
  if (favorites && usesPostedOrder(r)) reorder(false);
  const refreshOrder = favorites && favoriteTools(r, tools, { go, draw, stack, signal, reorder });
  // 与站点返回的原始游标绑定，不能用排序后的首尾画廊号计算页码。
  const data = r.data;
  autoAppend(
    body,
    signal,
    () => !!data.next,
    async (active) => {
      const url = data.next;
      if (visited.has(url)) throw Error(tr('站点重复返回了翻页地址，请刷新列表。'));
      const next = await api(r.site).list({ feed: r.feed, url }, active);
      active.throwIfAborted();
      if (favorites && data.favoriteOrder !== next.favoriteOrder)
        throw Error(tr('站点排序已变化，请刷新收藏列表。'));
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
    tr('画廊'),
  );
}
function detailTitle() {
  if (here.book) return tr('画廊详情');
  if (here.query) return here.feed === 'favorites' ? tr('云端收藏 · 搜索结果') : tr('搜索结果');
  return feeds[here.feed][0];
}
// 分区和分类共用一根底标。只在选项变化/容器改宽时量几何；滚动只切换两侧渐隐。
function trackStrip(strip, signal) {
  const edges = () => {
    strip.classList.toggle('fade-left', strip.scrollLeft > 1);
    strip.classList.toggle('fade-right', strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1);
  };
  function position(animate) {
    const target = strip.querySelector('.current');
    if (!target || !strip.clientWidth) return;
    const x = target.offsetLeft,
      width = target.offsetWidth;
    strip.style.setProperty('--tab-x', x + 'px');
    strip.style.setProperty('--tab-w', width);
    const left = x - strip.scrollLeft;
    if (left < 14 || left + width > strip.clientWidth - 14)
      strip.scrollTo({
        left: x - (strip.clientWidth - width) / 2,
        behavior: animate && !reduced.matches ? 'smooth' : 'instant',
      });
    edges();
    strip.classList.add('tracked');
  }
  const observer = new ResizeObserver(() => position(false));
  observer.observe(strip);
  signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
  strip.addEventListener('scroll', edges, { passive: true, signal });
  return (selected) => {
    Array.from(strip.children).forEach((b, i) => {
      const on = selected(i);
      b.classList.toggle('current', on);
      b.setAttribute('aria-pressed', String(on));
    });
    position(strip.classList.contains('tracked'));
  };
}

// 列表三段骨架只建一次。切分类只替换数据区和上下文工具，不取下分类节点。
let listing;
function listFrame() {
  const title = h('h1');
  const heading = h('div', 'heading', title);
  const cats = h('div', 'cats');
  const tools = h('div', 'tools', cats);
  const body = h('div', 'body');
  const choose = (mask) => applyFilters({ ...snapshot(here), exclude: mask }, true);
  cats.append(
    btn(tr('全部'), null, () => choose(0)),
    ...categories.map(([id, en, label]) => btn(label, null, () => choose(1023 ^ id), '', en)),
  );
  return { heading, tools, body, title, cats, select: trackStrip(cats) };
}
function clearList() {
  const { heading, tools, body, title, cats } = listing;
  heading.replaceChildren(title);
  tools.className = 'tools';
  for (const el of Array.from(tools.children)) if (el !== cats) el.remove();
  body.replaceChildren();
  body.removeAttribute('aria-busy');
}
async function draw() {
  const signal = resetScope(),
    r = here;
  delete r.invalidated;
  page.scrollTop = 0;
  syncScroll();
  shell.style.setProperty('--card', prefs.size + 'px');
  if (r.book) {
    // 列表外框会跨路由复用，不能让已离开的长列表仍被 body 或工具按钮闭包持有。
    if (listing?.heading.isConnected) clearList();
    return drawDetail(r, signal);
  }
  const { heading, tools, body, title } = (listing ??= listFrame());
  if (!heading.isConnected) page.replaceChildren(heading, tools, body);
  title.textContent = detailTitle();
  clearList();
  feedTools(r, heading, tools);
  if (!me.loggedIn && ['favorites', 'watched', 'tags'].includes(r.feed)) {
    body.append(
      empty(
        'user',
        tr('登录后查看{0}', feeds[r.feed][0]),
        tr('使用 E-Hentai 论坛账号，或导入自己的 Cookie。'),
        btn(tr('登录'), 'user', account, 'primary'),
      ),
    );
    return;
  }
  let delay;
  try {
    if (local(r.feed)) renderLocal(r, heading, tools, body);
    else if (r.feed === 'tags') await renderTags(r, body, signal);
    else {
      if (!r.data) {
        // 目录缓存也经 Promise 返回。不要为这些同帧完成的读取创建骨架或播放动画。
        body.setAttribute('aria-busy', 'true');
        delay = setTimeout(() => {
          if (!signal.aborted) skeleton(body);
        }, 80);
        const data = await api(r.site).list(r, signal);
        if (signal.aborted) return;
        r.data = data;
      }
      paintGallery(r, heading, tools, body, signal);
    }
    if (!signal.aborted) {
      page.scrollTop = r.scroll || 0;
      syncScroll();
    }
  } catch (e) {
    if (!signal.aborted) body.replaceChildren(failure(e));
  } finally {
    clearTimeout(delay);
    if (!signal.aborted) body.removeAttribute('aria-busy');
  }
}
function ghostTile() {
  const tile = h(
    'div',
    'tile ghost',
    h('div', 'cover'),
    h('div', 'caption', h('strong', '', h('i'), h('i')), h('div', 'meta', h('i'))),
  );
  tile.setAttribute('aria-hidden', 'true');
  return tile;
}
function skeleton(body) {
  // 与真实卡片共用 grid-template 和标题行高，只绘制一屏加一行。
  const cards = h('div', 'cards skeleton ' + prefs.view, ghostTile());
  body.append(cards);
  const columns = prefs.view === 'list' ? 1 : getComputedStyle(cards).gridTemplateColumns.split(' ').length;
  const height = cards.firstChild.offsetHeight || 140;
  const count = columns * (Math.ceil(page.clientHeight / height) + 1);
  for (let i = 1; i < count; i++) cards.append(ghostTile());
  return cards;
}
function failure(e) {
  if (errorReason(e).startsWith('ExHentai 未确认访问权限')) {
    return empty(
      'user',
      me.loggedIn ? tr('当前账号暂时无法访问 ExHentai') : tr('登录后访问 ExHentai'),
      me.loggedIn
        ? tr('请确认账号具有 Ex 权限。如需补充 igneous，请在账号中更新临时 Cookie。')
        : tr('请登录有访问权限的论坛账号，或返回 E-Hentai 浏览公开画廊。'),
      btn(me.loggedIn ? tr('管理账号') : tr('登录'), 'user', account, 'primary'),
      btn(tr('返回 E-Hentai'), 'back', () => changeSite('eh'), 'outline'),
    );
  }
  return empty(
    'alert',
    tr('暂时无法载入'),
    errorText(e),
    btn(tr('重试'), 'refresh', refresh, 'primary'),
    btn(tr('网络设置'), 'settings', network, 'outline'),
    btn(tr('账号'), 'user', account, 'outline'),
  );
}
function feedTools(r, heading, tools) {
  const { cats, select } = listing;
  // 只有这两个入口支持 f_cats。收藏和排行榜保留原有分组/时间协议，不能附加伪筛选。
  cats.hidden = !['home', 'watched'].includes(r.feed);
  if (r.feed === 'favorites' && me.loggedIn) {
    tools.classList.add('favorite-tools');
    tools.append(favoriteFolder(r, go));
  }
  if (!cats.hidden) {
    if (r.query || filterSummary(r, categories)) heading.append(h('div', 'spacer'), pinButton(r));
    const mask = r.exclude || 0;
    select((i) => (i ? !!mask && !(mask & categories[i - 1][0]) : !mask));
    const summary = filterSummary(r, categories, false);
    if (summary)
      tools.append(btn(summary, 'filter', () => filterPanel(r.query || ''), 'active filter-summary'));
    if (summary || mask)
      tools.append(
        btn(
          tr('重置筛选'),
          'refresh',
          () => applyFilters({ feed: r.feed, query: r.query || '', exclude: 0 }, true),
          'link',
        ),
      );
  }
  if (r.feed === 'toplist')
    tools.append(
      ...Object.entries({ day: tr('日榜'), month: tr('月榜'), year: tr('年榜'), all: tr('总榜') }).map(
        ([k, v]) =>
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
  if (item.pages) art.append(h('span', 'pages', pageCount(item.pages)));
  favoriteFlag(art, item);
  readingProgress(art, item, r.page);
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
  drawer(false);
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
          tr('全部取消'),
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
    editor.setAttribute('aria-label', tr('{0}屏蔽规则', name));
    editor.placeholder = tr('每行一个{0}', name);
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
      return problem(tr('请填写画廊编号，每行一个数字。'));
    }
    for (const key of Object.keys(ruleFields)) draft[key] = rulesOf(draft[key]).join('\n');
    configure(draft);
    dismiss();
    if (!here.book) here.scroll = page.scrollTop;
    draw();
    toast(draft.blockEnabled ? tr('全局屏蔽规则已保存') : tr('已暂停全局屏蔽，规则已保留'));
  };
  modal(
    tr('全局屏蔽'),
    h(
      'div',
      'stack rule-panel',
      check(tr('在 E-Hentai 和 ExHentai 启用本地屏蔽'), draft.blockEnabled, (v) => (draft.blockEnabled = v)),
      tabs,
      hint,
      editor,
      blocked,
      check(tr('也过滤历史、书签和旧版记录'), draft.blockLocal, (v) => (draft.blockLocal = v)),
      h('small', 'muted', tr('命中任意一条即隐藏，不删除数据。下载管理不受影响。')),
    ),
    [btn(tr('取消'), null, dismiss), btn(tr('保存规则'), 'tick', save, 'primary')],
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
    remove
      ? tr('已取消屏蔽')
      : prefs.blockEnabled === false
        ? tr('规则已保存，全局屏蔽已暂停')
        : tr('已加入全局屏蔽'),
  );
}
function ruleButton(key, value, label) {
  const exists = rulesOf(prefs[key]).includes(rulesOf(value)[0]);
  return btn(
    exists ? tr('取消屏蔽{0}', label) : tr('屏蔽{0}', label),
    exists ? 'eye' : 'blind',
    () => toggleRule(key, value),
    'option',
  );
}
function bookMenu(b, art) {
  modal(
    tr('画廊操作'),
    h(
      'div',
      'stack',
      h('strong', '', titleOf(b)),
      btn(
        tr('查看详情'),
        'book',
        () => {
          dismiss();
          details(b);
        },
        'option',
      ),
      favoriteButton(b, art),
      ruleButton('blockedIds', b.gid, tr('此画廊')),
      b.category && ruleButton('blockedCategories', b.category, tr('分类「{0}」', category(b.category))),
      b.uploader && ruleButton('blockedUploaders', b.uploader, tr('此上传者')),
      btn(tr('复制画廊链接'), 'link', () => copy(galleryURL(b.site, b)), 'option'),
    ),
  );
}
async function copy(value) {
  await attempt(async (owner) => {
    await invoke({ op: 'copy', text: value });
    if (owner.aborted) return;
    dismiss();
    toast(tr('已复制'));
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
      tools.append(btn(tr('已屏蔽 {0} 项', before - list.length), 'blind', blockPanel, 'link'));
  }
  const count = h('span', 'count', list.length);
  head.append(count);
  const when = (x) => (key === 'shelf' ? x.added : key === 'job' ? x.job.since : x.seen);
  list.sort((a, b) => (when(b) || 0) - (when(a) || 0));
  if (key === 'job') tools.append(downloadLocation());
  function noBooks() {
    const instructions = {
      history: tr('开始阅读后，进度会保存在这里。'),
      shelf: tr('没有可显示的旧版记录，请检查屏蔽规则。'),
      downloads: tr('在画廊详情中下载整本，断网后也能阅读。'),
      marks: tr('在阅读中按 B 给当前页加书签。'),
    };
    body.append(
      empty(
        feeds[r.feed][1],
        tr('这里还没有内容'),
        instructions[r.feed],
        btn(tr('浏览画廊'), 'book', () => go(path('home')), 'primary'),
      ),
    );
  }
  if (!list.length) return noBooks();
  if (key === 'seen')
    head.append(
      h('div', 'spacer'),
      btn(
        tr('清空历史'),
        'trash',
        () => confirm(tr('清空阅读历史？'), tr('收藏、书签和离线文件都会保留。'), tr('清空'), clearHistory),
        'outline',
      ),
    );
  if (key === 'job') {
    const all = btn(
      tr('全部暂停'),
      'pause',
      () => {
        const pause = !!tasks.active || !!tasks.queue.length;
        for (const { item } of list) {
          const job = record(item).job;
          if (job && job.done < item.pages && !moving.has(keyOf(item)))
            pause ? tasks.pause(item) : tasks.add(item);
        }
      },
      'outline all-jobs',
    );
    head.append(h('div', 'spacer'), all);
    syncAllJobs(all);
    tools.append(h('small', 'muted', tr('切换标签时暂停新请求，返回后继续。重开扩展可手动续传。')));
  }
  if (key === 'shelf') {
    // 旧版分组仅用于找回书目；不把本机记录当作已收藏，也不擅自写入账号。
    tools.append(h('small', 'muted', tr('旧记录不会自动上传。想保存到云端，请在画廊详情中点「收藏」。')));
    const groups = [...new Set(list.map((v) => v.shelf))];
    if (!groups.includes(r.group)) r.group = null;
    for (const g of [null, ...groups])
      tools.append(
        btn(
          g || tr('全部'),
          null,
          (e) => {
            r.group = g;
            for (const button of tools.querySelectorAll('.shelf-filter'))
              button.classList.toggle('active', button === e.currentTarget);
            show();
          },
          'shelf-filter ' + (g === r.group ? 'active' : ''),
        ),
      );
  }
  const filter = input(tr('在此查找'), r.term || '', 'search');
  tools.append(filter);
  // 把可搜索文本折叠一次。输入、分组和移除共用一份有序索引，保留交集里的行和图片。
  const rows = new Map();
  const host = key === 'shelf' || key === 'seen' ? galleryList([]) : body;
  if (host !== body) body.append(host);
  const none = empty('search', tr('没找到相关画廊'), tr('请换个关键词。'));
  for (const row of list) {
    const { item } = row;
    row.id = keyOf(item);
    row.index = [item.title, item.titleJpn, item.uploader, ...(item.tags || [])].join(' ').toLowerCase();
  }
  const { signal } = scope;
  function remove(row, animate = false) {
    const el = rows.get(row.id);
    list = list.filter((v) => v !== row);
    count.textContent = String(list.length);
    if (!el) return;
    rows.delete(row.id);
    images.forget(el);
    const finish = () => {
      el.remove();
      if (signal.aborted) return;
      if (list.length) show();
      else {
        head.querySelector('button')?.remove();
        filter.remove();
        none.remove();
        noBooks();
      }
    };
    if (!animate || reduced.matches) return finish();
    el.inert = true;
    el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(10px)' }], {
      duration: 130,
      easing: 'ease-out',
    }).finished.then(finish, finish);
  }
  function makeRow(row) {
    const { item: b } = row;
    if (key === 'shelf') return galleryTile(b);
    const art = cover(b);
    const actions = buttons(btn(tr('阅读'), 'book', () => read(b, row.page || 1), 'outline'));
    if (key === 'seen') {
      // 详情、续读、移除是三个独立按钮，避免嵌套交互控件或误触详情。
      art.append(h('span', 'pages', pageCount(b.pages)));
      const caption = h(
        'div', 'caption row-body',
        h('strong', 'row-title', titleOf(b)),
        h('div', 'meta', h('span', 'ellipsis', category(b.category)), h('time')),
        h('small', 'muted'),
      );
      const open = h('button', 'tile', art, caption);
      open.title = titleOf(b);
      open.onclick = () => details(b, record(b).job?.done === b.pages);
      actions.append(btn('', 'close', () => {
        patchBook(b, { page: null, seen: null });
        remove(row, true);
      }, '', tr('移除历史')));
      const el = h('div', 'history-item', open, actions);
      el.classList.toggle('book-row', prefs.view === 'list');
      updateRow(row, el);
      return el;
    }
    const title = btn(titleOf(b), null, () => details(b, record(b).job?.done === b.pages), 'row-title');
    art.onclick = title.onclick;
    const box = h('div', 'row-body', title, h('small', 'muted'));
    if (key === 'marks') box.append(buttons());
    if (key === 'job') {
      box.append(jobLine(b));
      actions.id = 'job-' + row.id;
      jobActions(b, actions);
    }
    const el = h('div', 'book-row', art, box, actions);
    updateRow(row, el);
    return el;
  }
  function updateRow(row, el) {
    const { item: b, page: at, seen, marks } = row;
    const art = el.querySelector('.cover');
    readingProgress(art, b, at);
    if (key === 'shelf') return;
    const stamp = seen && new Date(seen).toLocaleString(htmlLocale(), { hour12: false });
    el.querySelector('.row-body > small').textContent = text(names[b.site], pageCount(b.pages), stamp);
    if (key === 'seen') {
      const time = el.querySelector('time');
      time.textContent = new Date(seen).toLocaleDateString(htmlLocale());
      time.title = stamp;
    }
    if (key !== 'job') labelButton(el.lastChild.firstChild, at ? tr('续读 {0}', at) : tr('阅读'));
    if (key === 'marks') patchMarks(el.querySelector('.row-body .actions'), b, marks, 'active');
  }
  function show() {
    if (signal.aborted || !list.length) return;
    const q = (r.term || '').trim().toLowerCase();
    const found = list.filter((v) => (!r.group || r.group === v.shelf) && v.index.includes(q));
    const keep = new Set(found.map((v) => v.id));
    for (const [id, el] of rows) {
      if (keep.has(id)) continue;
      images.forget(el);
      el.remove();
      rows.delete(id);
    }
    if (!found.length) return body.append(none);
    none.remove();
    let cursor = host.firstChild;
    for (const row of found) {
      let el = rows.get(row.id);
      if (!el) {
        el = makeRow(row);
        rows.set(row.id, el);
      }
      if (el === cursor) cursor = cursor.nextSibling;
      else host.insertBefore(el, cursor);
    }
  }
  // 阅读器与原生图集走同一个局部补丁，列表位置不因阅读时间变化而重排。
  page.addEventListener(
    'book-change',
    ({ detail }) => {
      const row = list.find((v) => v.id === detail.key);
      if (!row) return;
      const saved = record(row.item);
      if ((key === 'marks' && !saved.marks?.length) || (key === 'job' && !saved.job)) return remove(row);
      row.page = saved.page;
      row.seen = saved.seen;
      row.marks = saved.marks;
      if (rows.has(row.id)) updateRow(row, rows.get(row.id));
    },
    { signal },
  );
  let frame,
    editing = false;
  function schedule() {
    if (editing || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (editing || signal.aborted) return;
      r.term = filter.value;
      show();
    });
  }
  filter.addEventListener('compositionstart', () => {
    editing = true;
  });
  filter.addEventListener('compositionend', () => {
    editing = false;
    schedule();
  });
  filter.oninput = (e) => {
    if (!e.isComposing) schedule();
  };
  show();
}
// 目录值由脚本保存和验证；网页只提交动作与画廊编号，不能拼接路径或执行命令。
function downloadLocation() {
  const box = h('div', 'download-location');
  const pathLabel = h('span', 'folder-path', tr('正在读取下载路径…'));
  const hint = h('small', 'muted');
  const controls = buttons();
  box.append(h('span', 'muted', tr('默认位置')), pathLabel, controls, hint);
  const change = async (op) => {
    for (const b of controls.children) b.disabled = true;
    try {
      const dir = await invoke({ op }, { timeoutMs: 300000 });
      if (!dir) return;
      pathLabel.textContent = dir.path;
      pathLabel.title = dir.path;
      box.dataset.custom = String(dir.custom);
      hint.textContent = dir.custom
        ? tr('新下载按书名建文件夹，直接在这里保存和阅读。更改路径不会移动已有下载。')
        : tr('新下载保存在插件目录。可选择默认文件夹，也可以在下载按钮旁选「另存为」。');
      controls.replaceChildren(
        btn(tr('选择文件夹'), 'folder', () => change('chooseDownloadDir'), 'outline'),
        btn(tr('打开目录'), 'open', () => attempt(() => invoke({ op: 'openDir' })), 'link'),
        ...(dir.custom ? [btn(tr('恢复默认'), null, () => change('resetDownloadDir'), 'link')] : []),
      );
    } catch (e) {
      if (op === 'downloadDir') {
        pathLabel.textContent = tr('无法读取下载目录');
        controls.replaceChildren(btn(tr('重试'), 'refresh', () => change(op), 'outline'));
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
    if (count === b.pages) return toast(tr('本机文件完整，共 {0} 页', count));
    patchBook(b, { job: { ...job, done: count } });
    tasks.add(b);
    toast(tr('已加入队列，补全缺少的 {0} 页', b.pages - count));
  }, button);
}
// 只在用户确认后迁移旧版或默认目录里的书。新的下载从第一页起直写，
// 不经过这个操作。移动期间不允许删除任务或再启动同一本书。
function moveBook(b) {
  const key = keyOf(b);
  const book = new Book(b);
  return attempt(async (owner) => {
    const dir = await invoke({ op: 'downloadDir' });
    if (owner.aborted) return;
    if (!dir.custom) throw Error(tr('请先选择下载文件夹。'));
    const move = btn(
      tr('移动'),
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
            toast(tr('现在直接从这里阅读：{0}', result.path));
          } finally {
            moving.delete(key);
            downloadUpdate(b);
          }
        }, e.currentTarget),
      'primary',
    );
    modal(
      tr('移动这本书？'),
      h(
        'div',
        'stack',
        h('strong', '', titleOf(b)),
        h('span', 'folder-path', dir.path),
        h('p', 'muted', tr('移动后直接从目标文件夹阅读，不再保留插件内的原件。请先关闭正在看这本书的窗口。')),
        !record(b).job?.storage &&
          h('p', 'muted', tr('如果旧版另存过这本书，请选当时的上级目录。只有内容一致才会合并。')),
      ),
      [btn(tr('取消'), null, dismiss), move],
    );
  });
}
function jobLine(b) {
  const el = h('div', 'job', h('progress'), h('small', 'muted', ' '));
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
      ? tr('已下载')
      : active
        ? tr('下载中')
        : tasks.includes(b)
          ? tr('等待中')
          : job.error
            ? errorText(job.error)
            : tr('已暂停');
  const chunk = active && tasks.active.progress;
  const [progress, status] = el.children;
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
          : tr('已收 {0}', mb(bytes)),
        chunk.speed > 0 &&
          (chunk.speed < 1048576 ? Math.round(chunk.speed / 1024) + ' KB/s' : mb(chunk.speed) + '/s'),
      )
    : '';
  status.className = job.error ? 'problem' : 'muted';
  status.firstChild.data = text(
    state,
    job.done + ' / ' + b.pages,
    job.original ? tr('原图优先') : tr('标准'),
    transfer,
    moving.has(keyOf(b))
      ? tr('正在移动…')
      : job.storage === 'external'
        ? tr('自选目录')
        : job.storage === 'new'
          ? active && tr('准备目录中')
          : tr('插件目录'),
  );
  progress.setAttribute('aria-label', state);
}
function jobActions(b, container) {
  const j = record(b).job;
  if (!j) return;
  const pending = tasks.includes(b);
  // 完成一页不是任务状态变更。同一状态的动作和键盘焦点不必重新创建。
  const state = [
    j.done === b.pages,
    j.storage,
    !!j.error,
    pending,
    tasks.active?.key === keyOf(b),
    moving.has(keyOf(b)),
  ].join(':');
  if (container.dataset.state === state) return;
  container.dataset.state = state;
  container.replaceChildren(
    btn(tr('阅读'), 'book', () => read(b, record(b).page || 1), 'outline'),
    j.done === b.pages
      ? btn('Asako', 'native', () => native(new Book(b), record(b).page || 1), 'primary')
      : btn(
          pending ? tr('暂停') : j.error ? tr('重试') : tr('继续'),
          pending ? 'pause' : 'play',
          () => (pending ? tasks.pause(b) : tasks.add(b)),
          'outline',
        ),
    ...(j.storage !== 'new'
      ? [btn('', 'folder', () => openBookFolder(b), 'outline', tr('打开所在目录'))]
      : []),
    ...(j.done === b.pages
      ? [
          ...(j.storage === 'external'
            ? []
            : [btn('', 'move', () => moveBook(b), 'move-download', tr('移动到下载目录'))]),
          btn('', 'refresh', (e) => repairBook(b, e.currentTarget), '', tr('检查并补全缺页')),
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
            tr('优先下载'),
          ),
        ]
      : []),
    btn(
      '',
      'trash',
      () =>
        confirm(
          j.storage === 'external' ? tr('移除下载记录？') : tr('删除本书的下载？'),
          j.storage === 'external'
            ? tr('只移除插件中的任务和缓存，不删除自选目录里的图片。可用 Asako 直接打开它们。')
            : tr('会移除插件内的图片缓存和离线文件。自选目录里的图片、收藏、阅读进度和书签不变。'),
          j.storage === 'external' ? tr('移除记录') : tr('删除'),
          async () => {
            tasks.pause(b);
            await invoke({ op: 'remove', prefix: keyOf(b) });
            patchBook(b, { job: null });
            bookChanged(b);
          },
        ),
      '',
      tr('删除下载'),
    ),
  );
  if (moving.has(keyOf(b))) {
    for (const button of container.querySelectorAll('button')) button.disabled = true;
  }
}
// 下载字节通知可在一帧内到达多次，只读最新样本，不替换 progress 和文本节点。
// 暂停/继续等状态切换同步生效，防止按钮在下一帧前响应过期动作。
const pendingJobs = new Map();
let jobFrame;
function syncAllJobs(button) {
  if (!button) return;
  const active = !!tasks.active || tasks.queue.length > 0;
  const title = active ? tr('全部暂停') : tr('继续未完成');
  if (button.title === title) return;
  button.firstChild.replaceWith(icon(active ? 'pause' : 'play'));
  labelButton(button, title);
}
function downloadUpdate(b, progressOnly) {
  const key = keyOf(b);
  if (progressOnly) {
    pendingJobs.set(key, b);
    if (!jobFrame)
      jobFrame = requestAnimationFrame(() => {
        jobFrame = 0;
        for (const [id, item] of pendingJobs) {
          const el = $('#progress-' + id);
          if (el) updateJob(item, el);
        }
        pendingJobs.clear();
      });
    return;
  }
  pendingJobs.delete(key);
  const el = $('#progress-' + key);
  if (el) updateJob(b, el);
  const controls = $('#job-' + key);
  if (controls) jobActions(b, controls);
  const count = $('.badge');
  if (count) count.textContent = tasks.queue.length + Number(!!tasks.active) || '';
  syncAllJobs($('.all-jobs'));
  const act = $('#download-book');
  if (act && here.book && key === keyOf(here.book)) downloadLabel(b, act);
}
function downloadLabel(b, act) {
  const job = record(b).job;
  const done = job?.done === b.pages;
  const label = done ? tr('已下载') : job ? tr('管理下载') : tr('下载');
  if (act.getAttribute('aria-label') === label && act.firstElementChild) return;
  act.replaceChildren(icon(done ? 'tick' : 'down'), label);
  act.title = job ? tr('下载管理') : tr('下载到默认目录');
  act.setAttribute('aria-label', label);
  act.nextElementSibling.hidden = !!job;
}
function downloadButton(b) {
  // 默认和「另存为」只在入队前的选址步骤不同。选址成功才创建任务，
  // 不临时切换全局设置，避免同时启动的其他书被下载到错误的目录。
  const act = btn(tr('下载'), null, () => start(false), 'outline');
  act.id = 'download-book';
  const more = btn('', 'caret', null, 'outline', tr('更多下载选项'));
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-expanded', 'false');
  const save = btn(tr('另存为…'), 'folder', () => start(true));
  save.setAttribute('role', 'menuitem');
  const menu = h('div', 'download-menu', save);
  menu.popover = 'auto';
  menu.id = 'download-options';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', tr('下载选项'));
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
          if (record(b).job) return toast(tr('这本书已在下载列表中'));
        }
        tasks.add(b, false, original);
        toast(tr('已加入下载队列'));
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
function readingProgress(art, item, at) {
  const old = art.querySelector('.progress');
  if (!at || !item.pages) return old?.remove();
  const progress = old || h('i', 'progress');
  progress.style.width = Math.min(100, (100 * at) / item.pages) + '%';
  if (!old) art.append(progress);
}
// 书签按页号复用；关书时保留仍然存在的触发按钮，便于焦点精确归还。
function patchMarks(host, b, marks, style) {
  const old = new Map(Array.from(host.children, (el) => [+el.dataset.page, el]));
  let next = host.firstChild;
  for (const n of marks) {
    const el = old.get(n) || btn(tr('第 {0} 页', n), 'mark', () => read(b, n), style);
    el.dataset.page = n;
    if (el === next) next = next.nextSibling;
    else host.insertBefore(el, next);
    old.delete(n);
  }
  for (const el of old.values()) el.remove();
}
function bookChanged(item) {
  page.dispatchEvent(new CustomEvent('book-change', { detail: { key: keyOf(item) } }));
}
function read(item, start = 1) {
  const book = new Book(item);
  restoreFocus = document.activeElement;
  $('#notice').classList.remove('show');
  here.scroll = page.scrollTop;
  // 只借走绘制面。暂停观察器和追加请求，但保留 DOM、已解码封面和路由控制器。
  images.pause();
  page.dispatchEvent(new Event('suspend'));
  shell.hidden = true;
  reader.hidden = false;
  stopReading = openReader({
    root: reader,
    collapsed,
    setBars,
    fullscreen: linked ? btn('', 'fullscreen', toggleFullscreen, 'fullscreen') : null,
    title: titleOf(item),
    pages: item.pages,
    start,
    settings: prefs,
    load: (n, opts) =>
      book.load(n, opts).catch((e) => {
        // 阅读器只识别取消信号，其余错误在交付用户前翻译，不能用译文判断登录状态。
        if (e.name === 'AbortError') throw e;
        throw Error(errorText(e));
      }),
    preview: (n, opts) => book.preview(n, opts),
    stage: (n, opts) => book.stage(n, opts),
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
      page.scrollTop = here.scroll;
      if (languagePending) refreshLanguage();
      else if (here.invalidated) draw();
      else {
        bookChanged(item);
        page.scrollTop = here.scroll;
        syncScroll();
        images.resume();
        page.dispatchEvent(new Event('resume'));
      }
      (restoreFocus?.isConnected ? restoreFocus : page).focus({ preventScroll: true });
    },
  });
  if (linked) syncFullscreen();
}
// 1.5 起 SDK 提供 readAsset 方法和图集归属协议。图集本身不要求 SharedBuffer；
// 1.4 的动态动作则会拒绝多余的 gallery_id。
const ownedGalleries = typeof window.asako?.readAsset === 'function';
const nativeGalleries = new Map();
function rememberNative(item, n) {
  if (!prefs.history) return;
  remember(item, n);
  bookChanged(item);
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
  const heading = offline ? tr('用 Asako 打开整本') : tr('用 Asako 看图器打开');
  const start = input(tr('起始页'), String(page), 'number');
  start.min = 1;
  start.max = b.pages;
  const spans = { 1: tr('1 页'), 3: tr('3 页'), 5: tr('5 页'), 10: tr('10 页') };
  if (dynamic) spans.all = tr('整本 · 按需加载');
  const span = select(spans, dynamic ? 'all' : prefs.nativeSize);
  const hint = dynamic
    ? ownedGalleries
      ? tr('翻页时优先读取本地缓存，缺页才联网。')
      : tr('整本模式翻到哪页才加载哪页。分段打开可优先使用已缓存的图片。')
    : (book.external
        ? tr('这本书还没下完，会优先读取自选目录中的图片。')
        : isManual()
          ? tr('临时 Cookie 只在本标签有效。')
          : book.id.original
            ? tr('已开启优先原图。')
            : '') + tr('在线每次最多打开 10 页，下载完成后可打开整本。');
  const content = h(
    'div',
    'stack',
    h('strong', '', titleOf(b)),
    row(tr('起始页'), start),
    !offline && row(tr('在线打开'), span),
    !offline && h('p', 'muted', hint),
  );
  const open = btn(
    tr('打开'),
    'native',
    () =>
      attempt(async () => {
        if (!start.value || !start.validity.valid) throw Error(tr('请输入 1 到 {0} 之间的页码。', b.pages));
        const n = +start.value;
        const busy = spin(tr('正在准备图集…'));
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
            bookChanged(b);
          }
        } finally {
          busy.remove();
        }
      }, open),
    'primary',
  );
  const signal = modal(heading, content, [btn(tr('取消'), null, dismiss), open]);
  if (offline) open.click();
}
// Hero 的封面、主标题、指标与页签在路由切换这一帧就位。网络只补字段，
// 不允许在尚未取得完整的页码索引时启动阅读、下载或账号写操作。
function heroMetrics(b) {
  return [
    info(tr('页数'), b.pages || '—'),
    b.size && info(tr('文件大小'), b.size),
    b.rating > 0 && info(tr('评分'), text(b.rating.toFixed(2), b.ratingCount && tr('{0} 人', b.ratingCount))),
    b.favoriteCount != null && info(tr('收藏人数'), b.favoriteCount),
  ].filter(Boolean);
}
async function drawDetail(r, signal) {
  const item = r.book;
  if (r.offline) r.data = item;
  const first = r.data || item;
  const eyebrow = (b) => text(names[b.site], category(b.category), lang(b.language), b.posted?.slice(0, 10));
  let art = cover(first);
  const meta = h('div', 'eyebrow', eyebrow(first));
  const title = h('h1', '', titleOf(first));
  const metrics = h('div', 'metrics', heroMetrics(first));
  const actions = buttons();
  const header = h('div', 'synopsis', meta, title, metrics, actions);
  const hero = h('div', 'summary', art, header);
  const tabs = h('div', 'tabs'),
    content = h('div', 'tab-body');
  const items = h('div', 'details', hero, tabs, content);
  const sections = r.offline ? ['页面预览', '书签'] : ['页面预览', '书签', '评论', '磁力'];
  if (!sections.includes(r.section)) r.section = sections[0];
  let render;
  const buttonsByTab = sections.map((name) =>
    btn(tr(name), null, () => {
      if (r.section === name) return;
      r.section = name;
      activate((i) => sections[i] === name);
      render?.();
    }),
  );
  tabs.append(...buttonsByTab);
  page.replaceChildren(items);
  const activate = trackStrip(tabs, signal);
  activate((i) => sections[i] === r.section);
  if (!r.data) {
    items.setAttribute('aria-busy', 'true');
    const wait = btn(tr('正在载入画廊…'), 'book', null, 'outline');
    wait.disabled = true;
    actions.append(wait);
    try {
      const result = await api(item.site).detail(item, 0, signal);
      if (signal.aborted) return;
      r.data = result;
    } catch (e) {
      if (signal.aborted) return;
      const error = failure(e);
      if (item.pages && record(item).item)
        error.append(btn(tr('从本地缓存阅读'), 'book', () => read(item, record(item).page || 1), 'outline'));
      actions.remove();
      tabs.remove();
      return content.replaceChildren(error);
    } finally {
      items.removeAttribute('aria-busy');
    }
  }
  const b = r.data,
    rec = record(b);
  if (b.cover !== first.cover) {
    images.forget(hero);
    const next = cover(b);
    art.replaceWith(next);
    art = next;
  }
  meta.textContent = eyebrow(b);
  title.textContent = titleOf(b);
  metrics.replaceChildren(...heroMetrics(b));
  if (b.titleJpn && b.title !== b.titleJpn)
    metrics.before(h('p', 'subline', prefs.japanese ? b.title : b.titleJpn));
  if (b.uploader)
    metrics.before(btn(b.uploader, 'user', () => search('uploader:"' + b.uploader + '"', true), 'link'));
  let at = rec.page || 1;
  const resumeLabel = () => (at > 1 ? tr('继续阅读 · {0}', at) : tr('开始阅读'));
  const main = btn(resumeLabel(), 'book', () => read(b, at), 'primary');
  const jump = input(tr('跳到页码'), at, 'number');
  jump.min = 1;
  jump.max = b.pages;
  const jumpTo = () => {
    if (jump.value && jump.validity.valid) read(b, +jump.value);
    else jump.reportValidity();
  };
  jump.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) jumpTo();
  };
  const nativeOpen = btn(
    tr('Asako 看图'),
    'native',
    () => native(new Book(b), at),
    'outline',
    tr('用 Asako 看图器打开'),
  );
  actions.replaceChildren(
    main,
    nativeOpen,
    favoriteButton(b),
    downloadButton(b),
    btn('', 'more', () => moreActions(b), 'outline', tr('更多操作')),
  );
  if (rec.job) header.append(jobLine(b));
  const next = btn(' ', 'next', () => native(new Book(b), r.nativeNext), 'link');
  header.append(next);
  tabs.before(
    buttons(
      btn(tr('复制链接'), 'link', () => copy(galleryURL(b.site, b)), 'link'),
      r.offline &&
        btn(
          tr('载入在线详情'),
          'refresh',
          () => {
            r.offline = false;
            refresh();
          },
          'link',
        ),
      h('div', 'spacer'),
      jump,
      btn(tr('跳页'), 'arrow', jumpTo, 'outline'),
    ),
  );
  if (b.updates?.length)
    tabs.before(
      h(
        'div',
        'updates',
        tr('已有新版'),
        ...b.updates.map((u) => btn(u.title || tr('查看新版'), 'next', () => details(u), 'link')),
      ),
    );
  if (b.parent) tabs.before(btn(tr('查看上一版'), 'history', () => details(b.parent), 'link'));
  if (b.tags?.length)
    tabs.before(h('div', 'tags', ...b.tags.map((tag) => btn(tag, null, () => tagActions(b, tag), 'chip'))));

  const marks = buttons();
  function reflect(saved) {
    if (jump.value === String(at)) jump.value = saved.page || 1;
    at = saved.page || 1;
    labelButton(main, resumeLabel());
    readingProgress(art, b, saved.page);
    next.hidden = !r.nativeNext;
    if (r.nativeNext) labelButton(next, tr('在 Asako 打开下一组 · {0}', r.nativeNext));
    sections.forEach((name, i) => {
      const count = { 评论: b.comments?.length, 书签: saved.marks?.length, 磁力: b.torrentCount }[name];
      labelButton(buttonsByTab[i], text(tr(name), count || ''));
    });
    activate((i) => sections[i] === r.section);
    if (r.section === '书签') {
      patchMarks(marks, b, saved.marks || [], 'outline');
      if (!marks.childElementCount)
        content.replaceChildren(empty('mark', tr('暂无书签'), tr('阅读时按 B，或点击工具栏上的书签图标。')));
      else if (!marks.isConnected) content.replaceChildren(marks);
    }
  }
  page.addEventListener(
    'book-change',
    ({ detail }) => {
      if (detail.key === keyOf(b)) reflect(record(b));
    },
    { signal },
  );
  // 取消保证旧请求不再占槽，代号保证即使底层不可取消，A→B→A 的第一个 A
  // 也无法命中新分区。标签切换还要回收旧预览的 URL，而不是等离开详情页。
  let sectionScope,
    tabEpoch = 0;
  render = async () => {
    const epoch = ++tabEpoch;
    sectionScope?.abort();
    sectionScope = new AbortController();
    const active = AbortSignal.any([signal, sectionScope.signal]);
    images.forget(content);
    content.replaceChildren();
    if (r.section === '页面预览') return renderPreview(r, b, content, active);
    if (r.section === '书签') return reflect(record(b));
    if (r.section === '评论') return renderComments(b, content);
    content.append(spin());
    try {
      const files = await api(b.site).torrents(b, active);
      if (active.aborted || epoch !== tabEpoch) return;
      content.replaceChildren(
        ...(files.length
          ? files.map((f) =>
              h(
                'div',
                'entry',
                h('strong', '', f.title),
                btn(tr('复制磁力'), 'link', () => copy(f.magnet), 'outline'),
              ),
            )
          : [empty('link', tr('暂无磁力链接'))]),
      );
    } catch (e) {
      if (!active.aborted && epoch === tabEpoch)
        content.replaceChildren(
          empty('alert', tr('暂时无法载入'), errorText(e), btn(tr('重试'), 'refresh', render, 'outline')),
        );
    }
  };
  reflect(rec);
  render();
  page.scrollTop = r.scroll || 0;
  syncScroll();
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
      button.title = tr('阅读第 {0} 页', x.page);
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
      tr('预览'),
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
    async (active) => {
      const detail = await api(b.site).detail(b, b.previewGroups, active);
      active.throwIfAborted();
      const fresh = detail.previews.filter((x) => !pages.has(x.page));
      if (!fresh.length) throw Error(tr('站点未返回新的预览，请重试。'));
      b.previews.push(...fresh);
      b.previewGroups++;
      return append(fresh);
    },
    tr('预览'),
  );
}

function requireLogin(action) {
  if (!me.loggedIn) return account();
  return action();
}
// 收藏列表有些版式不标注具体分组，但其中的每一项都属于当前账号。
// 历史、离线书目与旧版分组都不是收藏凭据，不能据此点亮心形。
function isFavorite(b) {
  return me.loggedIn && (b.favcat != null || (!here.book && here.feed === 'favorites' && !b.localFavorite));
}
function favoriteFlag(art, b) {
  art.querySelector('.flag')?.remove();
  if (here.feed === 'favorites' && b.localFavorite)
    return art.append(h('span', 'flag local-favorite', tr('本机')));
  // 收藏夹里的每一本都已收藏，不用相同的图标遮住所有封面。
  if (here.feed !== 'favorites' && isFavorite(b)) art.append(h('span', 'flag', icon('heart', 14)));
}
function favoriteButton(b, art) {
  const saved = isFavorite(b);
  const style = art ? 'option' : saved ? 'active' : 'outline';
  const edit = () => favorite(b, art);
  const button = btn(
    saved ? tr('已收藏') : b.localFavorite ? tr('管理分组') : tr('收藏'),
    'heart',
    saved || b.localFavorite ? edit : (e) => favorite(b, art, e.currentTarget),
    'cloud-favorite ' + style,
  );
  button.setAttribute('aria-pressed', String(saved));
  button.oncontextmenu = (e) => {
    e.preventDefault();
    if (!button.disabled) edit();
  };
  // 默认名称随界面语言变化。站点返回的自定义名称（包括看似默认的名称）始终原样展示。
  const folder = b.favName || (b.favcat != null ? tr('收藏夹 {0}', b.favcat) : '');
  button.title = saved || b.localFavorite
    ? text(tr('管理云端收藏'), folder)
    : tr('左键收藏到 0 号夹，右键选择收藏夹');
  const group = h('div', 'favorite-action', button);
  if (saved && folder) {
    const count = extraFolders(me.member, b).length;
    const label = h('span', 'ellipsis', folder);
    const hint = btn(label, null, edit, 'favorite-location', tr('修改收藏夹：{0}', folder));
    if (count) hint.append(h('span', '', '+' + count));
    hint.append(icon('caret', 14));
    group.append(hint);
  }
  return group;
}
// 只在内存里同步站点确认的状态；不把备注或云端位置写进书架。
function syncFavorite(b, { favcat, favNames }, art, quick) {
  const favName = favcat == null ? '' : favNames[favcat] || '';
  const same = (item) => item?.site === b.site && item.gid === b.gid && item.token === b.token;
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
  // 只替换对应书目的收藏控件，保留跳页输入、预览图和滚动位置。
  if (same(here.data)) $('#page .synopsis .favorite-action')?.replaceWith(favoriteButton(here.data));
  if (art?.isConnected) {
    favoriteFlag(art, b);
    if (quick?.isConnected) quick.closest('.favorite-action').replaceWith(favoriteButton(b, art));
  }
}

function favoriteEditor(b, info, extras, save) {
  const note = h('textarea', 'input');
  note.placeholder = tr('收藏备注');
  note.setAttribute('aria-label', note.placeholder);
  note.value = info.note;
  note.maxLength = 200;
  const submit = btn(tr('保存'), 'tick', () => save(choice.value(), note.value), 'primary');
  const choice = folderPicker(info, extras, submit);
  // 云端原件可能已从网站移除，仍需保留清理本机分组的入口。
  const localOnly = info.favcat == null;
  const remove = () => modal(
    localOnly ? tr('移除本机分组') : tr('取消云端收藏？'),
    h('div', 'stack', h('p', 'muted', titleOf(b)),
      extras.length > 0 && h('p', '', tr('将同时从所有本机分组中移除。'))),
    [btn(tr('取消'), null, dismiss), btn(tr('移除'), null, () => save([-1]), 'danger')],
  );
  modal(tr('云端收藏'), h('div', 'stack', choice.content, note), [
    (!localOnly || extras.length > 0) &&
      btn(localOnly ? tr('移除本机分组') : tr('取消收藏'), 'trash', remove, 'danger'),
    submit,
  ], true);
}

const pendingFavorites = new Set();
// 写入一旦发出便不自动重发。即使关闭了弹窗也要完成核对；只有账号没变，
// 且确实收到期望的云端位置，才能把本次勾选持久化。只改本机分组不重写云端。
async function saveFavorite({ b, art, owner, service, info, key, quick, signal }, [cat, ...others], note) {
  if (me !== owner) return;
  const pending = quick ? signal : modal(tr('云端收藏'), spin(tr('正在提交并核对收藏状态…')));
  const expected = cat === -1 ? null : cat;
  const write = expected !== info.favcat || (cat !== -1 && note !== info.note);
  let saved = info, warning;
  pendingFavorites.add(key);
  try {
    if (write) {
      await service.favorite(b, cat, note);
      if (me !== owner) return;
      saved = await service.favoriteInfo({ ...b, favcat: null });
      if (me !== owner) return;
    }
    if (saved.favcat === expected) {
      try {
        saveExtraFolders(owner.member, b, others);
      } catch {
        warning = tr('云端已确认，但本机分组未能保存，请检查存储空间。');
      }
    } else warning = tr('收藏状态与预期不同，请重新检查收藏夹。');
  } catch (e) {
    if (pending.aborted || me !== owner || (quick && !quick.isConnected)) return;
    return modal(tr('未能确认收藏状态'), h('p', 'muted', errorText(e)), [
      btn(tr('关闭'), null, dismiss),
      btn(tr('重新查看'), 'refresh', () => favorite(b, art), 'primary'),
    ]);
  } finally {
    pendingFavorites.delete(key);
    // 即使回读失败，旧列表也不再可信。等本机分组落盘后再通知其它标签。
    if (me === owner && write) {
      for (const r of stack) if (!r.book && r.feed === 'favorites') delete r.data;
      if (!isManual()) {
        try {
          put('favorite-change', crypto.randomUUID());
        } catch {
          warning ||= tr('收藏状态已更新，请手动刷新其他标签页。');
        }
      }
    }
  }
  syncFavorite(b, saved, art, quick);
  if (!here.book && here.feed === 'favorites') {
    here.scroll = page.scrollTop;
    if (write) delete here.data;
    if (stopReading) here.invalidated = true;
    else draw();
  }
  if (pending.aborted) return;
  if (!quick) dismiss();
  toast(warning || (cat === -1 && write ? tr('已取消云端收藏') : tr('已更新收藏夹')));
}

function favorite(b, art, quick) {
  requireLogin(async () => {
    const owner = me;
    const key = owner.member + '.' + keyOf(b);
    if (pendingFavorites.has(key)) return toast(tr('正在提交并核对收藏状态…'));
    const service = api(b.site);
    // 一键收藏不弹窗、不抢焦点。先核对一次：列表可能缺少收藏标记，或者另一台
    // 设备刚刚改过分组；不能直接用 0 和空备注覆盖已有收藏。
    const signal = quick ? modalOwner() : modal(tr('云端收藏'), spin(tr('读取收藏夹…')));
    if (quick) {
      pendingFavorites.add(key);
      quick.disabled = true;
      quick.setAttribute('aria-busy', 'true');
    }
    try {
      const info = await service.favoriteInfo(b, quick ? undefined : signal);
      if (me !== owner || (!quick && signal.aborted)) return;
      const extras = extraFolders(owner.member, { ...b, favcat: info.favcat });
      const save = (folders, note) =>
        saveFavorite({ b, art, owner, service, info, key, quick, signal }, folders, note);
      if (quick && info.favcat == null)
        return await save([0, ...extras.filter((i) => i !== 0)], info.note);
      if (info.favcat !== b.favcat) invalidateCatalog();
      syncFavorite(b, info, art, quick);
      if (!quick) favoriteEditor(b, info, extras, save);
    } catch (e) {
      if (me !== owner || signal.aborted) return;
      if (quick && $('#dialog').open) return problem(errorText(e));
      dismiss();
      toast(errorText(e));
    } finally {
      if (quick) {
        pendingFavorites.delete(key);
        quick.disabled = false;
        quick.removeAttribute('aria-busy');
      }
    }
  });
}
function moreActions(b) {
  const service = api(b.site);
  const rate = () =>
    requireLogin(() => {
      const stars = select(
        Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['v' + i, tr('{0} 星', (i + 1) / 2)])),
        'v7',
      );
      modal(tr('为画廊评分'), row(tr('我的评分'), stars), [
        btn(
          tr('提交评分'),
          'star',
          (e) =>
            attempt(async (owner) => {
              const value = await service.rate(b, (+stars.value.slice(1) + 1) / 2);
              if (owner.aborted) return;
              Object.assign(b, value);
              dismiss();
              if (here.data === b) $('.metrics')?.replaceChildren(...heroMetrics(b));
              toast(tr('评分已提交'));
            }, e.currentTarget),
          'primary',
        ),
      ]);
    });
  modal(
    tr('更多操作'),
    h(
      'div',
      'stack',
      btn(
        tr('从头阅读'),
        'book',
        () => {
          dismiss();
          read(b);
        },
        'option',
      ),
      btn(tr('评分'), 'star', rate, 'option'),
      btn(
        tr('访问统计'),
        'rank',
        (e) =>
          attempt(async (owner) => {
            const data = await service.stats(b);
            if (owner.aborted) return;
            modal(tr('访问统计'), h('p', '', tr('总访问量：{0}', data.visits.toLocaleString(htmlLocale()))));
          }, e.currentTarget),
        'option',
      ),
      btn(
        tr('切换到 {0} 查看', names[b.site === 'ex' ? 'eh' : 'ex']),
        'open',
        () => {
          dismiss();
          details({ site: b.site === 'ex' ? 'eh' : 'ex', gid: b.gid, token: b.token });
        },
        'option',
      ),
      btn(
        tr('在新标签打开'),
        'add',
        () => {
          if (isManual()) return toast(tr('临时 Cookie 仅在本标签生效。'));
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
        tr('以相同标题搜索'),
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
          attempt(async (owner) => {
            await fn();
            if (owner.aborted) return;
            dismiss();
            toast(tr('已提交'));
          }, button),
        );
      },
      'option',
    );
  const service = api(b.site);
  modal(
    tr('标签'),
    h(
      'div',
      'stack',
      h('strong', '', tag),
      btn(
        tr('精确搜索'),
        'search',
        () => {
          dismiss();
          search(toTag(tag), true);
        },
        'option',
      ),
      btn(
        isSavedTag(tag) ? tr('取消收藏标签') : tr('收藏标签'),
        'pin',
        () => {
          dismiss();
          toggleSavedTag(tag);
        },
        'option',
      ),
      ruleButton('blockedTags', tag, tr('此标签')),
      action(tr('加入关注标签'), 'watch', () => service.addTag(tag)),
      action(tr('在站点隐藏'), 'blind', () => service.addTag(tag, true)),
      action(tr('投赞成票'), 'up', () => service.voteTag(b, tag, true)),
      action(tr('投反对票'), 'caret', () => service.voteTag(b, tag, false)),
    ),
  );
}
async function renderTags(r, body, signal) {
  const service = api('eh');
  body.append(spin());
  const tags = await service.myTags(signal);
  if (signal.aborted) return;
  const field = input(tr('输入完整标签，如 language:chinese'));
  const add = (hidden) => (e) =>
    attempt(async () => {
      if (!field.value.trim()) throw Error(tr('请先填写标签'));
      await service.addTag(field.value.trim(), hidden);
      if (!signal.aborted) refresh();
    }, e.currentTarget);
  body.replaceChildren(
    buttons(
      field,
      btn(tr('关注'), 'watch', add(false), 'primary'),
      btn(tr('隐藏'), 'blind', add(true), 'outline'),
    ),
    h('small', 'muted', tr('这里管理账号的默认标签组。')),
    ...tags.map((t) =>
      h(
        'div',
        'entry',
        btn(t.tag, 'tag', () => search(toTag(t.tag), true), 'link'),
        h(
          'span',
          'muted',
          text(t.watched ? tr('关注中') : null, t.hidden ? tr('已隐藏') : null, tr('权重 {0}', t.weight)),
        ),
        btn(
          '',
          'trash',
          () =>
            confirm(tr('移除该标签？'), t.tag, tr('移除'), async () => {
              await service.removeTag(t.id);
              if (!signal.aborted) refresh();
            }),
          '',
          tr('移除'),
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
      edit.placeholder = tr('输入公开评论');
      edit.rows = 6;
      edit.maxLength = 5000;
      modal(tr('发表评论'), h('div', 'stack', h('small', 'muted', tr('将使用当前账号公开发布。')), edit), [
        btn(
          tr('发布'),
          null,
          (e) =>
            attempt(async (owner) => {
              await service.comment(b, edit.value);
              if (owner.aborted) return;
              dismiss();
              refresh();
              toast(tr('已发布'));
            }, e.currentTarget),
          'primary',
        ),
      ]);
    });
  content.append(buttons(btn(tr('写评论'), 'add', post, 'outline')));
  const rules = compileRules(prefs);
  const comments = b.comments.filter((c) => !rules.comment(c));
  if (comments.length < b.comments.length)
    content.append(
      btn(tr('已隐藏 {0} 条评论', b.comments.length - comments.length), 'blind', blockPanel, 'link'),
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
          h('strong', '', c.author || tr('匿名')),
          h('small', 'muted', c.date),
          h('div', 'spacer'),
          c.id > 0 &&
            buttons(
              btn('', 'up', vote(true), '', tr('赞成')),
              score,
              btn('', 'caret', vote(false), '', tr('反对')),
            ),
        ),
        h('p', '', c.text),
      ),
    );
  }
  if (!b.comments.length) content.append(empty('book', tr('还没有评论')));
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
    tr('清除本地会话？'),
    tr('清除论坛会话和临时 Cookie，不影响收藏、离线文件和个人设置。请同时关闭已打开的原生图集。'),
    tr('清除会话'),
    async () => {
      setSession(await invoke({ op: 'logout' }));
      go(path('history'), true);
    },
  );
}
// 资料回退和配额共用同一次主站请求。只合并进行中的请求，不缓存 HTML 或旧配额。
// 后台最多尝试一次回退；用户主动检查时重新取值，论坛和主站互不阻塞。
function readHome(owner, signal) {
  if (!owner.homeTask || owner.homeSignal?.aborted) {
    owner.homeTried = true;
    owner.homeSignal = signal;
    const task = api('eh').accountHome(owner.member, signal)
      .then(({ name, quota }) => {
        if (me === owner && !signal?.aborted && name) {
          owner.homeName = name;
          accountLabel();
        }
        return { quota };
      })
      .catch((error) => ({ error: accountError(error) }))
      .finally(() => {
        if (owner.homeTask === task) {
          delete owner.homeTask;
          delete owner.homeSignal;
        }
      });
    owner.homeTask = task;
  }
  return owner.homeTask;
}

function loadProfile(refresh = false) {
  const owner = me;
  if (!owner.loggedIn || !owner.member || (owner.profiled && !refresh)) return;
  if (!owner.profileTask) {
    owner.profileTask = invoke({ op: 'profile' }, { priority: 2, timeoutMs: 35000 })
      .then((result) => {
        if (owner !== me) return;
        // 缺失或不匹配的会员号不是“昵称为空”，不得用主站请求掩盖身份不符。
        if (!result) return { message: accountError('请求未完成，请重试或检查扩展版本。') };
        if (result.member !== owner.member) return { message: accountError('登录账号已改变，请重新打开扩展') };
        if (!result.name) throw Error('论坛资料页中未找到这个会员的名称。');
        owner.name = result.name;
        owner.profiled = true;
        accountLabel();
      })
      .catch(async (error) => {
        if (owner !== me) return;
        // 密码登录的已知用户名优先于主站链接。刷新失败也保留上次成功的名称。
        const reason = errorReason(error);
        if (!owner.name && !owner.homeTried && reason !== '登录账号已改变，请重新打开扩展')
          await readHome(owner);
        return {
          verification: reason.startsWith('论坛要求 Cloudflare 验证'),
          message: accountError(error),
        };
      })
      .finally(() => { delete owner.profileTask; });
  }
  return owner.profileTask;
}

function quotaText(data) {
  if (data?.total) return tr('已用配额：{0} / {1}', data.used, data.total);
  switch (data?.state) {
    case 'ip-normal': return tr('图片配额按 IP 计算，当前未受限。站点不显示用量数字。');
    case 'ip-restricted': return tr('当前 IP 请求过多，只能查看低分辨率图片。请稍后再试。');
    case 'ip': return tr('图片配额按 IP 计算，站点未列出账号用量。');
    case 'unlimited': return tr('图片配额：无限制');
    case 'missing': return errorText('主站返回的页面没有 Image Limits，请在 E-Hentai 的 My Home 确认登录状态。');
    case 'cost-only': return tr('用户中心只列出了重置费用，没有显示图片用量。');
    default: return tr('无法识别配额内容，请在 E-Hentai 的 My Home → Image Limits 核对。');
  }
}

// 别名只改变本机显示。编辑时不改变登录资料，也不把输入交给宿主或站点。
function aliasEditor(owner, render) {
  const field = input(tr('本地显示名'), localAlias());
  field.autocomplete = 'off';
  field.maxLength = 48;
  const editor = h('div', 'stack');
  function save(value) {
    if (owner !== me || !editor.isConnected) return;
    if (/(?:ipb_member_id|ipb_pass_hash|igneous|cf_clearance)\s*=/i.test(value))
      return problem(tr('请填写显示名，不要填写 Cookie。'));
    try {
      put(aliasKey(), value || null);
    } catch {
      return problem(tr('无法保存显示名，请检查本机存储空间。'));
    }
    accountLabel();
    render();
  }
  field.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) save(field.value.trim());
  };
  editor.append(
    field,
    h('small', '', tr('按会员编号保存在本机，不会发送给站点。')),
    buttons(
      btn(tr('保存'), null, () => save(field.value.trim()), 'primary'),
      btn(tr('取消'), null, render),
      !!localAlias() && btn(tr('清空'), null, () => save(''), 'link'),
    ),
  );
  return editor;
}

function account() {
  if (!me.loggedIn) return signin();
  const current = me;
  const name = h('strong', 'account-name', accountName() || tr('正在读取…'));
  const notice = h('p', 'muted');
  notice.setAttribute('role', 'status');
  const alias = h('div', 'stack');
  const open = btn(tr('在浏览器查看论坛资料'), 'open', (e) => attempt(async (owner) => {
    problem('');
    try {
      await invoke({ op: 'openProfile' }, { signal: owner });
    } catch (error) {
      if (!owner.aborted) problem(accountError(error));
    }
  }, e.currentTarget), 'link');
  notice.hidden = open.hidden = true;
  const quota = h(
    'p',
    'muted',
    isManual() ? tr('当前使用临时 Cookie，关闭此标签后失效。') : tr('使用宿主保存的论坛会话。'),
  );
  quota.setAttribute('role', 'status');
  const signal = modal(
    tr('账号'),
    h(
      'div',
      'stack',
      row(tr('用户名 / 名称'), name),
      row(tr('会员编号'), h('strong', '', me.member)),
      row('ExHentai', h('span', '', me.ex ? tr('已提供 igneous') : tr('未提供 igneous'))),
      notice,
      alias,
      quota,
      btn(
        tr('检查账号与图片配额'),
        'refresh',
        (e) =>
          attempt(async (owner) => {
            problem('');
            quota.className = 'muted';
            quota.textContent = tr('正在检查图片配额…');
            const home = readHome(current, owner);
            updateName(true);
            const result = await home;
            if (owner.aborted || current !== me) return;
            if (accountName()) name.textContent = accountName();
            quota.className = !result.quota || result.quota.state === 'missing' ? 'problem' : '';
            quota.textContent = result.error ? tr('图片配额：{0}', result.error) : quotaText(result.quota);
          }, e.currentTarget),
        'option',
      ),
      btn(tr('更新临时 Cookie'), 'user', () => signin('cookie'), 'option'),
    ),
    [btn(tr('退出登录'), null, logout, 'danger'), btn(tr('完成'), null, dismiss, 'primary')],
  );
  function showAlias() {
    problem('');
    const aliasName = localAlias();
    const edit = btn(aliasName ? tr('修改本地显示名') : tr('设置本地显示名'), null, () => {
      const editor = aliasEditor(current, showAlias);
      alias.replaceChildren(editor);
      editor.querySelector('input').focus();
    }, 'link');
    alias.replaceChildren(h('div', 'actions', edit, open));
    if (aliasName) alias.prepend(row(tr('本地显示名'), h('strong', 'account-name', aliasName)));
  }
  async function updateName(refresh) {
    if (refresh) {
      if (!accountName()) name.textContent = tr('正在读取…');
      notice.hidden = open.hidden = true;
    }
    const issue = await loadProfile(refresh);
    if (signal.aborted || me !== current) return;
    name.textContent = accountName() || (issue?.verification ? tr('需网页验证') : tr('暂未获取'));
    notice.hidden = open.hidden = !issue;
    notice.textContent = !issue ? '' : issue.verification ? issue.message : tr('论坛昵称：{0}', issue.message);
  }
  showAlias();
  window.addEventListener('storage', (e) => {
    if (e.key === 'shiori.1.' + aliasKey() && !alias.querySelector('input')) showAlias();
  }, { signal });
  updateName(false);
}
// 登录窗口由宿主独立创建。只依据 init 的能力标记开放入口，不能用版本号猜测，
// 也不尝试从系统浏览器或远程页面读 Cookie。旧版的 open_url 仅用于手动登录。
async function webLogin(signal) {
  // 只翻译宿主的固定错误码，不展示远端正文或带参数的验证网址。
  const messages = {
    unsupported: tr('此环境未启用网页登录，请更新 AsakoView 和 WebView2。'),
    unavailable: tr('无法使用登录窗口，请确认插件数据目录可写。'),
    busy: tr('已有登录或其他请求正在处理，请稍后再试。'),
    inactive: tr('请切回 ASV-Hentai 后重新打开登录窗口。'),
    profile_failed: tr('无法创建临时登录目录，请检查磁盘空间和写入权限。'),
    window_failed: tr('未能创建登录窗口，请切回 ASV-Hentai 后重试。'),
    proxy_unsupported: tr('登录窗口无法使用当前代理，请在「设置 → 网络和代理」检查连接方式。'),
    certificate_error: tr('论坛证书校验失败，已停止登录。请检查网络和系统时间。'),
    browser_failed: tr('无法打开登录窗口，请检查 WebView2 运行环境。'),
    authentication_failed: tr('登录窗口无法完成网络认证，请检查代理设置。'),
    navigation_blocked: tr('登录页跳转到了许可范围以外的地址，已停止登录。'),
    navigation_failed: tr(
      '论坛登录页未能打开。请检查网络与代理；若遇验证页闪退，请更新到 AsakoView 1.5.0 或更高版本。',
    ),
    commit_failed: tr('保存登录状态失败，请检查插件数据目录是否可写。'),
    Timeout: tr('网页登录超时。若验证页一直没有变化，请先检查网络和代理，再重新打开登录窗口。'),
  };
  let done;
  try {
    done = await invoke({ op: 'web_login' }, { signal, timeoutMs: 300000 });
  } catch (e) {
    if (signal.aborted || e.message === 'cancelled') throw e;
    throw Error(messages[e.message] || tr('网页登录没有完成，请重新打开登录窗口。'));
  }
  signal.throwIfAborted();
  if (done?.ok !== true) throw Error(tr('网页登录尚未完成。'));
  // 等宿主提交之后再读状态，不将“窗口已打开”或“已通过验证”当作登录成功。
  return invoke({ op: 'status', cookie: '' }, { signal });
}
function signin(mode = supportsWebLogin ? 'web' : 'password') {
  const web = mode === 'web',
    cookieMode = mode === 'cookie';
  const name = input(tr('论坛用户名')),
    password = input(tr('论坛密码'), '', 'password'),
    cookie = input(tr('粘贴 Cookie'), '', 'password');
  password.autocomplete = 'new-password';
  cookie.autocomplete = 'new-password';
  const methods = [
    ...(supportsWebLogin ? [['web', tr('网页登录')]] : []),
    ['password', tr('账号密码')],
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
        tr(
          '验证页可能会自动刷新，请稍候。进入论坛后登录，想在重启后保持登录请勾选「记住我」。成功后窗口自动关闭，无需复制 Cookie。',
        ),
      ),
    );
  } else if (cookieMode) {
    content.append(
      cookie,
      h(
        'p',
        'muted',
        me.loggedIn && !isManual()
          ? tr('使用当前论坛账号时，可只填 igneous=值 来补充 Ex 会话。临时 Cookie 仅在此标签有效。')
          : tr('请填入 ipb_member_id=编号; ipb_pass_hash=值。Ex 可追加 igneous=值。仅在此标签有效。'),
      ),
      btn(tr('在系统浏览器打开论坛'), 'open', () => attempt(() => invoke({ op: 'forum' })), 'option'),
      h('small', 'muted', tr('系统浏览器不会自动同步登录状态。请勿向他人发送 Cookie。')),
    );
  } else {
    content.append(
      name,
      password,
      h('p', 'muted', tr('使用论坛账号登录。AsakoView 加密保存登录状态，不保存密码。')),
    );
  }
  const reset = !me.loggedIn && btn(tr('清除本地会话'), null, logout, 'link reset-login');
  const label = web ? tr('打开登录窗口') : cookieMode ? tr('载入 Cookie') : tr('登录');
  const submit = btn(
    label,
    null,
    () =>
      attempt(async () => {
        problem('');
        const raw = cookieMode ? cookie.value.trim() : '';
        if (cookieMode && !raw) throw Error(tr('请填写 Cookie。'));
        if (mode === 'password' && (!name.value.trim() || !password.value)) {
          throw Error(tr('请填写论坛用户名和密码。'));
        }
        // 同一时刻只允许一种登录方式。取消按钮、Esc 和关窗都会中止本次调用。
        content.inert = true;
        if (reset) reset.disabled = true;
        submit.textContent = web ? tr('等待网页登录…') : tr('正在登录…');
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
          if (!result?.loggedIn) throw Error(tr('未识别到完整的登录信息。'));
          setSession(result, raw);
          dismiss();
          navigation();
          toolbar();
          refresh();
          loadProfile();
          toast(cookieMode ? tr('已载入临时 Cookie，请在账号中检查配额。') : tr('已登录'));
        } catch (e) {
          if (signal.aborted || (web && e.message === 'cancelled')) return;
          if (errorReason(e).startsWith('论坛要求网页验证')) {
            throw Error(
              supportsWebLogin
                ? tr('论坛要求网页验证。请切换到「网页登录」，在官方页面完成验证。')
                : tr('论坛要求网页验证。此版 AsakoView 不支持内置登录窗，请切换到「Cookie」使用系统浏览器。'),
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
  const signal = modal(me.loggedIn ? tr('更新临时 Cookie') : tr('登录 E-Hentai'), content, [
    reset,
    btn(tr('取消'), null, dismiss),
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
    { system: tr('跟随系统'), direct: tr('直连'), custom: tr('自定义代理') },
    !prefs.proxy ? 'system' : prefs.proxy === 'direct' ? 'direct' : 'custom',
  );
  const addr = input('http://127.0.0.1:7890', mode.value === 'custom' ? prefs.proxy : '');
  mode.onchange = () => {
    addr.hidden = mode.value !== 'custom';
  };
  mode.onchange();
  modal(
    tr('网络设置'),
    h(
      'div',
      'stack',
      row(tr('连接方式'), mode),
      addr,
      h('p', 'muted', tr('仅影响本扩展。自定义代理支持 HTTP 或 HTTPS CONNECT，不含账号、密码和路径。')),
    ),
    [
      btn(tr('取消'), null, dismiss),
      btn(
        tr('保存'),
        'tick',
        (e) =>
          attempt(() => {
            const proxy =
              mode.value === 'system' ? '' : mode.value === 'direct' ? 'direct' : addr.value.trim();
            if (mode.value === 'custom') {
              if (!/^https?:\/\/[^\s/?#@\\]+$/i.test(proxy) || !URL.canParse(proxy))
                throw Error(tr('请填写完整的代理地址，不含口令和路径。'));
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
// 改语言不重载 WebView，避免打断下载、临时登录与路由栈。输入框还未提交的字词
// 也要保留；正在阅读或编辑的其它窗口在退出当前操作后更新。
function refreshLanguage() {
  if (!here || stopReading) return;
  here.scroll = page.scrollTop;
  localize();
  closeSuggestions();
  navigation(true);
  toolbar();
  if (listing) {
    labelButton(listing.cats.firstChild, tr('全部'));
    categories.forEach(([, en, label], i) => labelButton(listing.cats.children[i + 1], label, en));
  }
  draw();
}
function requestLanguageUpdate() {
  if (stopReading || $('#dialog').open) languagePending = true;
  else refreshLanguage();
}
$('#dialog').addEventListener('close', () => {
  if (languagePending && !stopReading && !$('#dialog').open) refreshLanguage();
});
window.addEventListener('languagechange', () => {
  if (!prefs.uiLanguage || prefs.uiLanguage === 'auto') requestLanguageUpdate();
});
// 控件仍即时持久化。仅在弹窗结束时合并副作用，改回初始值不产生工作；
// 切语言重标设置面板也沿用这次会话，不叠加多个 close 处理器。
function settings(relabel = false, changes = { before: { ...prefs }, dirty: new Set() }) {
  const openedAt = here;
  const { dirty, before } = changes;
  const change = (key, value) => {
    configure({ [key]: value });
    if (before[key] === value) dirty.delete(key);
    else dirty.add(key);
  };
  const opt = (key, values) =>
    select(values, prefs[key], (v) => change(key, typeof prefs[key] === 'number' ? Number(v) : v));
  const flag = (key, t) => check(t, prefs[key], (v) => change(key, v));
  const usage = h('span', '', tr('正在统计…'));
  const pagesUsed = h('span', '', tr('正在统计…'));
  pageUsage()
    .then(({ count, bytes }) => {
      pagesUsed.textContent = tr('{0} 页，约 {1} MB，不含主动下载', count, (bytes / 1048576).toFixed(1));
    })
    .catch(() => {
      pagesUsed.textContent = tr('当前无法统计本地书页');
    });
  coverUsage()
    .then(({ count, bytes }) => {
      usage.textContent = tr('{0} 张，约 {1} MB', count, (bytes / 1048576).toFixed(1));
    })
    .catch(() => {
      usage.textContent = tr('当前无法统计本地封面');
    });
  const clear = () =>
    confirm(
      tr('清除临时图片？'),
      tr('会清除封面和在线阅读缓存。下载管理中的作品（包括未完成的任务）会保留。'),
      tr('清理'),
      async () => {
        resetScope();
        resetMetadata();
        await clearCache();
        toast(tr('已清理缓存'));
        draw();
      },
    );
  const language = select(
    { auto: tr('跟随系统'), zh: '简体中文', ja: '日本語', en: 'English' },
    prefs.uiLanguage || 'auto',
    (uiLanguage) => {
      configure({ uiLanguage });
      refreshLanguage();
      settings(true, changes);
    },
  );
  language.id = 'ui-language';
  const content = h(
    'div',
    'preferences',
    row(tr('界面语言'), language),
    group(
      tr('站点与账号'),
      siteButtons(),
      buttons(
        btn(tr('账号与图片配额'), 'user', account, 'outline'),
        btn(tr('网络和代理'), 'settings', network, 'outline'),
        btn(tr('全局屏蔽'), 'blind', blockPanel, 'outline'),
      ),
    ),
    group(
      tr('书库'),
      row(
        tr('打开时显示'),
        opt('start', {
          home: tr('最新发布'),
          popular: tr('热门'),
          favorites: tr('云端收藏'),
          watched: tr('关注更新'),
          history: tr('阅读历史'),
          downloads: tr('下载管理'),
        }),
      ),
      row(tr('封面尺寸'), opt('size', { 145: tr('小'), 174: tr('中'), 210: tr('大') })),
      flag('japanese', tr('优先使用日文标题')),
      flag('suggest', tr('输入时向站点查询标签建议')),
    ),
    group(
      tr('阅读'),
      row(tr('默认排版'), opt('layout', { single: tr('单页'), double: tr('双页'), strip: tr('条漫') })),
      row(tr('适应方式'), opt('fit', { contain: tr('整页'), width: tr('适宽'), actual: tr('原始大小') })),
      row(tr('画布'), opt('paper', { dark: tr('深色'), light: tr('浅色'), theme: tr('跟随主题') })),
      row(
        tr('预读'),
        opt(
          'preload',
          Object.fromEntries(Array.from({ length: 31 }, (_, i) => [i, i ? pageCount(i) : tr('不预读')])),
        ),
        tr('较大的预读范围会增加流量和站点配额消耗'),
      ),
      row(
        tr('原生图集分段大小'),
        opt('nativeSize', {
          1: tr('每次 1 页'),
          3: tr('每次 3 页'),
          5: tr('每次 5 页'),
          10: tr('每次 10 页'),
        }),
      ),
      flag('rtl', tr('从右向左翻页')),
      flag('soloCover', tr('双页时单独显示封面')),
      flag('original', tr('优先原图（需要权限，可能消耗更多配额）')),
    ),
    group(tr('下载路径'), downloadLocation()),
    group(
      tr('隐私与存储'),
      flag('history', tr('记录阅读与搜索历史')),
      flag('hidden', tr('隐藏封面和预览图')),
      allBooks().some((r) => r.shelf) &&
        btn(
          tr('查看旧版收藏记录'),
          'history',
          () => {
            dismiss();
            go(path('shelf'));
          },
          'option',
        ),
      row(
        tr('在线阅读缓存'),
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
        tr('封面与预览缓存'),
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
        btn(tr('清除缓存'), 'trash', clear, 'outline'),
        btn(
          tr('清空历史'),
          'history',
          () =>
            confirm(tr('清空阅读和搜索历史？'), tr('下载、收藏和书签不受影响。'), tr('清空'), () =>
              clearHistory(true),
            ),
          'outline',
        ),
      ),
    ),
  );
  modal(
    tr('设置'),
    content,
    [
      h('small', 'muted', tr('ASV-Hentai 1.7.0 · 推荐 AsakoView 1.6.0+')),
      h('div', 'spacer'),
      btn(tr('完成'), 'tick', dismiss, 'primary'),
    ],
    true,
  );
  if (relabel === true) {
    language.focus({ preventScroll: true });
    return;
  }
  $('#dialog').addEventListener(
    'close',
    () => {
      if (dirty.has('cacheMB') || dirty.has('coverMB')) trimCache();
      if (here !== openedAt) return;
      if (dirty.has('size')) shell.style.setProperty('--card', prefs.size + 'px');
      if (dirty.has('hidden')) {
        images.syncPrivacy();
        toolbar();
      }
      if (dirty.has('japanese')) {
        here.scroll = page.scrollTop;
        draw();
      }
    },
    { once: true },
  );
}

document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.search')) closeSuggestions();
  if (!e.target.closest('#rail, .hamburger')) drawer(false);
});
document.addEventListener('keydown', (e) => {
  if (!here || stopReading || $('#dialog').open || e.isComposing || composing) return;
  if (e.key === 'Escape') {
    if ($('.download-menu:popover-open')) return;
    if (pop) closeSuggestions();
    else if (shell.classList.contains('expanded')) drawer(false);
    else previous();
    return;
  }
  if (e.target.matches('input,textarea,select')) return;
  if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
    if (!e.repeat) setBars(!collapsed);
    return;
  }
  if (e.key === '/' || (e.ctrlKey && e.key === 'f')) {
    e.preventDefault();
    setBars(false);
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
  if (e.key === 'shiori.1.quick' && here) patchShortcuts();
  if (here && me.loggedIn && e.key === 'shiori.1.' + aliasKey()) accountLabel();
  // 本机分组变更只重绘同一账号和站点的相关控件，不重新请求云端列表。
  if (here?.data && me.loggedIn && e.key?.startsWith('shiori.1.favoriteExtra.' + me.member + '.' + here.site + '-')) {
    if (here.book && e.key.endsWith('.' + keyOf(here.book))) {
      $('#page .synopsis .favorite-action')?.replaceWith(favoriteButton(here.data));
    } else if (!here.book && here.feed === 'favorites' && here.favcat != null && !here.query) {
      here.scroll = page.scrollTop;
      if (stopReading) here.invalidated = true;
      else draw();
    }
    return;
  }
  // 云端变更只广播随机标记。不通过本机分组推断云端位置，也不传递备注和凭据。
  if (e.key === 'shiori.1.favorite-change' && here && me.loggedIn && !isManual()) {
    invalidateCatalog();
    for (const r of [here, ...stack]) {
      if (r.book) r.book = summary(r.book);
      if (r.book || !local(r.feed)) delete r.data;
    }
    if (stopReading && (here.book || !local(here.feed))) here.invalidated = true;
    if (!stopReading && (here.book || !local(here.feed))) {
      here.scroll = page.scrollTop;
      draw();
    }
    return;
  }
  if (e.key === 'shiori.1.prefs' && here) {
    // 不接管另一窗口的站点和滚动状态。同步全局规则、历史隐私与界面语言。
    const saved = get('prefs', {});
    if (saved.uiLanguage !== prefs.uiLanguage) {
      prefs.uiLanguage = saved.uiLanguage;
      requestLanguageUpdate();
    }
    const keys = [...Object.keys(ruleFields), 'blockEnabled', 'blockLocal'];
    const changed = keys.some((k) => prefs[k] !== saved[k]);
    prefs.history = saved.history !== false;
    if (changed) {
      for (const key of keys) prefs[key] = saved[key];
      if (stopReading && !here.book) here.invalidated = true;
      if (!stopReading && !here.book) {
        here.scroll = page.scrollTop;
        draw();
      }
    }
  }
  // 登录变更只广播一个随机标记，不在通知里共享临时 Cookie 或会员号码。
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
  // 强制关书不经过阅读器的 close 回调。在新路由绘制前应用延迟的语言变更，
  // 避免重新绘制已退出账号的页面，也不必再等下一次弹窗关闭。
  if (languagePending) {
    localize();
    navigation(true);
  }
  go(path('history'), true);
  await attempt(async () => {
    // 多次跨窗切号可能交错返回，只有最后一次状态请求可以认领当前会话。
    const owner = me;
    const result = await invoke({ op: 'status' });
    if (me !== owner) return;
    me = result;
    sessionCookie('', me.member);
    navigation();
    loadProfile();
  });
  toast(tr('登录状态已改变，下载已暂停。'));
});
const context = await window.ready;
localize();
const supportsWebLogin = context?.capabilities?.web_login === true;
if (!context) {
  document.body.prepend(
    empty(
      'book',
      tr('请在 AsakoView 1.3.2 或更新版本中使用'),
      tr('在「设置 → 插件与 Mod → 本地插件」导入 ZIP 并启用。'),
    ),
  );
} else {
  bindView(context);
  await attempt(async () => {
    me = await invoke({ op: 'status' });
    sessionCookie('', me.member);
  });
  const launch = parseGalleryURL(context.launch?.url);
  // 旧版的「打开时显示我的收藏」改指当前账号，不改写书目和分组。
  if (prefs.start === 'shelf') configure({ start: 'favorites' });
  // 启动链接优先；普通打开直接恢复用户选定的起始页与默认分类。
  shell.hidden = false;
  // 首屏仍先发 status 和画廊请求。首屏渲染后才提交低优先级资料读取，不等待它启动。
  let firstPage;
  if (launch) {
    chrome.webview.postMessage({ type: 'set_title', title: names[launch.site] + ' · ' + launch.gid });
    stack.push(path('home'));
    firstPage = go({ feed: 'home', site: launch.site, book: launch }, true);
  } else firstPage = go(path(prefs.start));
  firstPage.then(() => loadProfile());
}
