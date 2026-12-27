import { parseGalleryURL, galleryURL } from './site.js';
import { openReader } from './reader.js';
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
  clearCovers,
  Book,
  Downloads,
  cachedMB,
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
  favorites: ['云端收藏', 'cloud'],
  shelf: ['我的收藏', 'heart'],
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
const stored = () => get('quick', []);
const pinned = (q) => stored().some((x) => x.query === q);
function changeSite(site) {
  configure({ site });
  stack = [];
  go(path('home'), true);
}
function brand() {
  return h(
    'div',
    'brand',
    h('div', 'logo', icon('book', 21)),
    h('div', 'identity', h('strong', '', 'ASV-Hentai'), h('small', 'muted', names[current()]))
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
              'option'
            )
          ),
          h('p', 'muted', 'ExHentai 仅对有访问权限的账号开放。')
        ),
        [btn('账号设置', 'user', account)]
      );
    },
    'switch',
    '切换 E / Ex 站点'
  );
  site.replaceChildren(brand(), icon('caret', 16));
  const list = h('div', 'rail-items');
  const add = (ids) =>
    ids.forEach((id) => {
      const [name, symbol] = feeds[id];
      const b = btn(name, symbol, () => go(path(id)), here.feed === id && !here.query ? 'active' : '');
      if (id === 'downloads') {
        const total = tasks.queue.length + Number(!!tasks.active);
        b.append(h('span', 'badge', total || ''));
      }
      list.append(b);
    });
  add(['home', 'popular', 'toplist', 'watched', 'favorites']);
  list.append(h('p', 'section-label', '我的书架'));
  add(['shelf', 'history', 'marks', 'downloads', 'tags']);
  const shortcuts = stored();
  if (shortcuts.length)
    list.append(
      h('p', 'section-label', '快捷搜索'),
      ...shortcuts.map((q) => {
        const b = btn('', 'pin', () => go({ ...path('home'), ...q }), 'shortcut', q.query);
        b.append(h('span', 'ellipsis', q.query));
        return b;
      })
    );
  rail.append(
    site,
    list,
    h(
      'div',
      'rail-footer',
      btn(me.loggedIn ? '已登录' : '登录', 'user', account, '', me.loggedIn ? '管理账号' : '登录'),
      btn('', 'settings', settings, '', '设置')
    )
  );
}
function closeSuggestions() {
  clearTimeout(tipTimer);
  searchTip?.abort();
  pop?.remove();
  pop = null;
}
function search(q, global = false) {
  closeSuggestions();
  q = q.trim();
  const item = parseGalleryURL(q);
  if (item) return details(item);
  if (q && prefs.history) put('search', [q, ...get('search', []).filter((x) => x !== q)].slice(0, 12));
  const feed = !global && ['favorites', 'watched'].includes(here.feed) && !here.book ? here.feed : 'home';
  const base = feed === here.feed && !here.book ? filters(here) : {};
  go({ ...path(feed), ...base, query: q, favcat: feed === 'favorites' ? here.favcat : null });
}
function suggestions(field) {
  closeSuggestions();
  const q = field.value.trim();
  const entries = [...new Set([...stored().map((o) => o.query), ...get('search', [])])]
    .filter((s) => s !== q && s.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 6);
  const tip = (pop = h('div', 'suggestions'));
  const add = (s, kind, value = s) => {
    const b = btn(
      '',
      kind,
      () => {
        field.value = value;
        search(value);
      },
      '',
      s
    );
    b.append(h('span', 'ellipsis', s));
    tip.append(b);
  };
  for (const s of entries) add(s, pinned(s) ? 'pin' : 'history');
  field.parentElement.append(tip);
  const part = q.split(/\s+/).at(-1);
  if (!prefs.suggest || part.length < 3 || q.includes('://') || part.includes('"')) return;
  const control = (searchTip = new AbortController());
  tipTimer = setTimeout(async () => {
    try {
      const tags = await api(current()).suggest(part, control.signal);
      if (tip.isConnected)
        for (const tag of tags.slice(0, 7)) add(tag, 'tag', q.slice(0, -part.length) + toTag(tag));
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
  field.onfocus = field.oninput = () => suggestions(field);
  field.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      search(field.value);
    }
    if (e.key === 'Escape') {
      closeSuggestions();
      field.blur();
    }
    if (e.key === 'ArrowDown' && pop?.firstChild) {
      e.preventDefault();
      pop.firstChild.focus();
    }
  };
  const holder = h(
    'div',
    'search',
    icon('search', 19),
    field,
    btn(
      '',
      'filter',
      () => filterPanel(field.value),
      here.minPages || here.maxPages || here.minRating || here.exclude || here.seek ? 'chosen' : '',
      '筛选与分区'
    )
  );
  holder.onkeydown = (e) => {
    if (e.target === field) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      (e.key === 'ArrowDown'
        ? e.target.nextElementSibling
        : e.target.previousElementSibling || field
      )?.focus();
    }
    if (e.key === 'Escape') {
      field.focus();
      closeSuggestions();
    }
  };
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
      prefs.hidden ? '显示封面与预览' : '隐藏封面与预览'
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
      prefs.view === 'grid' ? '切换到列表' : '切换到网格'
    )
  );
}
function filters(r) {
  const { exclude, minPages, maxPages, minRating, seek } = r;
  return { exclude, minPages, maxPages, minRating, seek };
}
function filterPanel(q) {
  if (here.feed === 'favorites' && !here.book) {
    const list = { all: '全部收藏夹' };
    for (let i = 0; i < 10; i++) list['f' + i] = here.data?.favNames?.[i] || '收藏夹 ' + i;
    const fav = select(list, here.favcat != null ? 'f' + here.favcat : 'all');
    return modal('筛选云端收藏', row('收藏夹', fav), [
      btn(
        '应用筛选',
        'tick',
        () => {
          dismiss();
          go({
            ...path('favorites'),
            query: q.trim(),
            favcat: fav.value === 'all' ? null : fav.value.slice(1),
          });
        },
        'primary'
      ),
    ]);
  }
  let mask = here.exclude ?? prefs.exclude;
  const categoriesBox = h('div', 'category-picker');
  function paint() {
    categoriesBox.replaceChildren(
      ...categories.map(([id, en, t]) =>
        btn(
          t,
          mask & id ? null : 'tick',
          () => {
            mask ^= id;
            paint();
          },
          mask & id ? 'outline' : 'active',
          en
        )
      )
    );
  }
  paint();
  const min = input('最少页数', here.minPages || '', 'number'),
    max = input('最多页数', here.maxPages || '', 'number');
  min.min = max.min = '1';
  const rating = select(
    { 1: '不限', 2: '2 星以上', 3: '3 星以上', 4: '4 星以上', 5: '5 星' },
    here.minRating || 1
  );
  const seek = input('跳到日期', here.seek || '', 'date');
  let save = false;
  modal(
    '筛选画廊',
    h(
      'div',
      'stack',
      sub(
        '分类',
        btn(
          '全选',
          null,
          () => {
            mask = 0;
            paint();
          },
          'link'
        ),
        btn(
          '反选',
          null,
          () => {
            mask ^= 1023;
            paint();
          },
          'link'
        )
      ),
      categoriesBox,
      check('将分类用作默认值', false, (v) => (save = v)),
      row('页数', buttons(min, '—', max)),
      row('最低评分', rating),
      row('跳到日期', seek)
    ),
    [
      btn('重置', null, () => {
        mask = 0;
        paint();
        min.value = max.value = seek.value = '';
        rating.value = '1';
      }),
      btn(
        '应用筛选',
        'tick',
        (e) =>
          attempt(() => {
            if (mask === 1023) throw Error('请至少选择一个分类。');
            if (!min.validity.valid || !max.validity.valid || (+max.value && +min.value > +max.value))
              throw Error('请检查页数范围。');
            if (save) configure({ exclude: mask });
            dismiss();
            go({
              ...path(here.feed === 'watched' ? 'watched' : 'home'),
              query: q.trim(),
              exclude: mask,
              minPages: +min.value,
              maxPages: +max.value,
              minRating: +rating.value > 1 ? +rating.value : 0,
              seek: seek.value,
            });
          }, e.currentTarget),
        'primary'
      ),
    ]
  );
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
  delete here.data;
  here.scroll = 0;
  draw();
}
function resetScope() {
  scope?.abort();
  images?.disconnect();
  scope = new AbortController();
  const active = scope.signal;
  const owned = [],
    cache = new Map();
  active.addEventListener('abort', () => owned.forEach((url) => URL.revokeObjectURL(url)));
  images = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || active.aborted) continue;
        const img = entry.target;
        images.unobserve(img);
        const src = img.dataset.src;
        if (!cache.has(src))
          cache.set(
            src,
            thumb(src, active).then((blob) => {
              if (active.aborted) return;
              const url = URL.createObjectURL(blob);
              owned.push(url);
              return url;
            })
          );
        cache
          .get(src)
          .then((url) => {
            if (url && img.isConnected) img.src = url;
          })
          .catch(() => {
            img.parentElement?.classList.add('unavailable');
          });
      }
    },
    { root: page, rootMargin: '180px' }
  );
  return active;
}
function cover(item, preview = false) {
  const url = preview ? item.thumb : item.cover;
  const box = h('div', 'cover', icon(prefs.hidden ? 'blind' : 'book', 25));
  if (url && !prefs.hidden) {
    const img = h('img', '');
    img.alt = '';
    img.decoding = 'async';
    img.dataset.src = url;
    if (preview && item.width && item.height) {
      // 预览小图可能共用一张横向雪碧图，等解码后按原始坐标裁切。
      img.onload = () => {
        if (img.naturalWidth > item.width) {
          img.style.width = (100 * img.naturalWidth) / item.width + '%';
          img.style.left = (100 * item.offset) / item.width + '%';
          img.style.height = (100 * img.naturalHeight) / item.height + '%';
          img.style.objectFit = 'fill';
        }
        box.style.aspectRatio = item.width + '/' + item.height;
      };
    }
    box.append(img);
    images.observe(img);
  }
  return box;
}
function blocked(item) {
  const corpus = [item.title, item.titleJpn, item.uploader, ...(item.tags || [])].join('\n').toLowerCase();
  return prefs.block
    .toLowerCase()
    .split('\n')
    .some((t) => t.trim() && corpus.includes(t.trim()));
}
function detailTitle() {
  return here.book ? '画廊详情' : here.query ? '搜索结果' : feeds[here.feed][0];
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
        btn('登录', 'user', account, 'primary')
      )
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
      const { items, next, prev } = r.data;
      const list = items.filter((b) => !blocked(b));
      heading.insertBefore(h('span', 'count', String(list.length)), heading.children[1] || null);
      if (list.length !== items.length)
        tools.append(h('span', 'muted', '已屏蔽 ' + (items.length - list.length) + ' 项'));
      body.replaceChildren(
        list.length
          ? galleryList(list)
          : empty(
              'search',
              '没有匹配的画廊',
              '试试其他关键词，或调整筛选与屏蔽规则。',
              btn('调整筛选', 'filter', () => filterPanel(r.query || ''), 'outline')
            )
      );
      if (prev || next) {
        const turn = (url) => go({ ...r, url, data: null, scroll: 0 });
        const flip = buttons(
          prev && btn('上一页', 'back', () => turn(prev), 'outline'),
          next && btn('下一页', 'next', () => turn(next), 'primary')
        );
        flip.classList.add('pager');
        body.append(flip);
      }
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
    ...Array.from({ length: 12 }, () => h('div', 'tile ghost', h('div', 'cover'), h('span', '')))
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
      btn('返回 E-Hentai', 'back', () => changeSite('eh'), 'outline')
    );
  }
  return empty(
    'alert',
    '暂时无法载入',
    errorText(e),
    btn('重试', 'refresh', refresh, 'primary'),
    btn('网络设置', 'settings', network, 'outline'),
    btn('账号', 'user', account, 'outline')
  );
}
function feedTools(r, heading, tools) {
  if (r.query && r.feed === 'home') {
    const pin = btn(
      pinned(r.query) ? '取消固定' : '固定搜索',
      'pin',
      () => {
        const list = stored().filter((q) => q.query !== r.query);
        if (!pinned(r.query)) list.unshift({ query: r.query, ...filters(r) });
        put('quick', list);
        navigation();
        draw();
      },
      'outline'
    );
    heading.append(h('div', 'spacer'), pin);
  }
  if (['home', 'watched'].includes(r.feed)) {
    const cats = h('div', 'cats');
    const set = (mask) => go({ ...r, exclude: mask, data: null, url: null, scroll: 0 });
    const mask = r.exclude || 0;
    const group = mask !== 0 && categories.filter(([id]) => !(mask & id)).length > 1;
    cats.append(
      btn('全部', null, () => set(0), !mask ? 'current' : ''),
      ...categories.map(([id, en, t]) =>
        btn(t, null, () => set(1023 ^ id), mask && !(mask & id) ? 'current' : '', en)
      )
    );
    tools.append(cats);
    if (group || r.seek || r.minPages || r.maxPages || r.minRating)
      tools.append(
        btn(
          text(
            group && '多分类',
            r.seek,
            r.minPages || r.maxPages ? (r.minPages || 1) + '–' + (r.maxPages || '∞') + ' 页' : '',
            r.minRating && r.minRating + ' 星起'
          ),
          'filter',
          () => filterPanel(r.query || ''),
          'active'
        )
      );
  }
  if (r.feed === 'toplist')
    tools.append(
      ...Object.entries({ day: '日榜', month: '月榜', year: '年榜', all: '总榜' }).map(([k, v]) =>
        btn(v, null, () => go({ ...path('toplist'), range: k }), k === (r.range || 'day') ? 'active' : '')
      )
    );
  if (r.feed === 'favorites') {
    const options = { '': '全部收藏夹' };
    for (let i = 0; i < 10; i++) options['f' + i] = r.data.favNames[i] || '收藏夹 ' + i;
    tools.append(
      select(options, r.favcat != null ? 'f' + r.favcat : '', (v) =>
        go({ ...path('favorites'), query: r.query, favcat: v ? v.slice(1) : null })
      )
    );
  }
}
function galleryList(items) {
  return h(
    'div',
    'cards ' + prefs.view,
    ...items.map((item) => {
      const r = record(item),
        art = cover(item);
      if (item.pages) art.append(h('span', 'pages', item.pages + ' 页'));
      if (r.shelf) art.append(h('span', 'flag', icon('heart', 14)));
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
        h('div', 'by', text(item.uploader, item.posted)),
        h('div', 'by ellipsis', item.tags?.slice(0, 5).join('   '))
      );
      const b = h('button', 'tile', art, label);
      b.title = titleOf(item);
      b.onclick = () => details(item, r.job?.done === item.pages && here.feed === 'shelf');
      b.oncontextmenu = (e) => {
        e.preventDefault();
        bookMenu(item);
      };
      return b;
    })
  );
}
function details(item, offline = false) {
  go({ feed: here.feed, site: item.site, book: item, offline });
}
function bookMenu(b) {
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
        'option'
      ),
      btn(record(b).shelf ? '管理收藏' : '加入我的收藏', 'heart', () => shelve(b), 'option'),
      btn('复制画廊链接', 'link', () => copy(galleryURL(b.site, b)), 'option')
    )
  );
}
async function copy(value) {
  await attempt(async () => {
    await invoke({ op: 'copy', text: value });
    dismiss();
    toast('已复制');
  });
}

// 收藏夹以名称分组。不强依赖联网，离线历史和书签都保留定位信息。
function shelve(item) {
  const rec = record(item),
    field = input('输入分组名称', rec.shelf || '默认收藏');
  field.maxLength = 32;
  const groups = [
    ...new Set([
      '默认收藏',
      ...allBooks()
        .map((b) => b.shelf)
        .filter(Boolean),
    ]),
  ];
  const save = (name) => {
    patchBook(item, { shelf: name, added: name ? Date.now() : null });
    dismiss();
    draw();
    toast(name ? '已加入「' + name + '」' : '已移出我的收藏');
  };
  modal(
    '我的收藏',
    h(
      'div',
      'stack',
      h('strong', '', titleOf(item)),
      field,
      buttons(...groups.map((g) => btn(g, null, () => (field.value = g), 'outline')))
    ),
    [
      rec.shelf && btn('移出收藏', 'trash', () => save(null), 'danger'),
      btn('保存', 'tick', () => save(field.value.trim() || '默认收藏'), 'primary'),
    ]
  );
}
function renderLocal(r, head, tools, body) {
  const key = { history: 'seen', shelf: 'shelf', downloads: 'job', marks: 'marks' }[r.feed];
  let list = allBooks().filter((x) => (key === 'marks' ? x.marks?.length : x[key]));
  head.append(h('span', 'count', list.length));
  const when = (x) => (key === 'shelf' ? x.added : key === 'job' ? x.job.since : x.seen || 0);
  list.sort((a, b) => when(b) - when(a));
  if (!list.length) {
    const instructions = {
      history: '开始阅读后，进度会保存在这里。',
      shelf: '在详情页选择「收藏」，按你喜欢的方式分组。',
      downloads: '在画廊详情中下载整本，断网后也能阅读。',
      marks: '在阅读中按 B 给当前页加书签。',
    };
    body.append(
      empty(
        feeds[r.feed][1],
        '这里还没有内容',
        instructions[r.feed],
        btn('浏览画廊', 'book', () => go(path('home')), 'primary')
      )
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
        'outline'
      )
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
        'outline'
      )
    );
    tools.append(h('small', 'muted', '切换标签时暂停新请求，返回后继续。重开扩展可手动续传。'));
  }
  if (key === 'shelf') {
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
          g === r.group ? 'active' : ''
        )
      );
    if (r.group) list = list.filter((v) => v.shelf === r.group);
  }
  const filter = input('在此查找', r.term || '', 'search');
  tools.append(filter);
  function show() {
    const q = (r.term || '').trim().toLowerCase();
    const found = list.filter(({ item }) =>
      [item.title, item.titleJpn, item.uploader, ...(item.tags || [])].join(' ').toLowerCase().includes(q)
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
              seen && new Date(seen).toLocaleString('zh-CN', { hour12: false })
            )
          )
        );
        const actions = buttons(btn(at ? '续读 ' + at : '阅读', 'book', () => read(b, at || 1), 'outline'));
        if (key === 'marks')
          box.append(
            buttons(...marks.map((n) => btn('第 ' + n + ' 页', 'mark', () => read(b, n), 'active')))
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
              '移除历史'
            )
          );
        if (key === 'job') {
          box.append(jobLine(b));
          actions.id = 'job-' + keyOf(b);
          jobActions(b, actions);
        }
        return h('div', 'book-row', art, box, actions);
      })
    );
  }
  filter.oninput = () => {
    r.term = filter.value;
    show();
  };
  show();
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
  const mb = (v) => (v / 1048576).toFixed(1) + ' MB';
  el.replaceChildren(
    progress,
    h(
      'small',
      job.error ? 'problem' : 'muted',
      text(
        state,
        job.done + ' / ' + b.pages,
        job.original ? '原图优先' : '标准',
        chunk && mb(chunk.received) + (chunk.total ? ' / ' + mb(chunk.total) : '')
      )
    )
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
          pending ? '暂停' : '继续',
          pending ? 'pause' : 'play',
          () => (pending ? tasks.pause(b) : tasks.add(b)),
          'outline'
        ),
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
            '优先下载'
          ),
        ]
      : []),
    btn(
      '',
      'trash',
      () =>
        confirm(
          '删除本书的下载？',
          '会移除该书的图片缓存和离线文件。收藏、阅读进度和书签不变。',
          '删除',
          async () => {
            tasks.pause(b);
            await invoke({ op: 'remove', prefix: keyOf(b) });
            patchBook(b, { job: null });
            draw();
          }
        ),
      '',
      '删除下载'
    )
  );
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
  act.replaceChildren(icon(done ? 'tick' : 'down'), done ? '已下载' : job ? '管理下载' : '下载');
}
function downloadButton(b) {
  const act = btn(
    '下载',
    null,
    () => {
      if (record(b).job) return go(path('downloads'));
      tasks.add(b);
      toast('已加入下载队列');
      if (!$('#progress-' + keyOf(b))) act.closest('.synopsis').append(jobLine(b));
    },
    'outline',
    '下载管理'
  );
  act.id = 'download-book';
  downloadLabel(b, act);
  return act;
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
    context?.capabilities?.dynamic_gallery === true && !isManual() && !book.id.original && b.pages <= 10000;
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
    : (isManual() ? '临时 Cookie 只在本标签有效。' : book.id.original ? '已开启优先原图。' : '') +
      '在线每次最多打开 10 页，下载完成后可打开整本。';
  const content = h(
    'div',
    'stack',
    h('strong', '', titleOf(b)),
    row('起始页', start),
    !offline && row('在线打开', span),
    !offline && h('p', 'muted', hint)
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
          if (id && result)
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
    'primary'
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
    '用 Asako 看图器打开'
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
    { signal }
  );
  const fav = btn(rec.shelf ? '已收藏' : '收藏', 'heart', () => shelve(b), rec.shelf ? 'active' : 'outline');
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
      b.favoriteCount != null && info('收藏', b.favoriteCount)
    ),
    buttons(
      main,
      nativeOpen,
      fav,
      downloadButton(b),
      btn('', 'more', () => moreActions(b), 'outline', '更多操作')
    ),
    rec.job && jobLine(b)
  );
  if (r.nativeNext)
    header.append(
      btn('在 Asako 打开下一组 · ' + r.nativeNext, 'next', () => native(new Book(b), r.nativeNext), 'link')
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
      btn(b.favcat == null ? '云端收藏' : b.favName || '已收藏到云端', 'cloud', () => favorite(b), 'link'),
      btn('复制链接', 'link', () => copy(galleryURL(b.site, b)), 'link'),
      r.offline &&
        btn(
          '载入在线详情',
          'refresh',
          () => {
            r.offline = false;
            refresh();
          },
          'link'
        ),
      h('div', 'spacer'),
      jump,
      btn('跳页', 'arrow', jumpTo, 'outline')
    )
  );
  if (b.updates?.length)
    items.append(
      h(
        'div',
        'updates',
        '已有新版',
        ...b.updates.map((u) => btn(u.title || '查看新版', 'next', () => details(u), 'link'))
      )
    );
  if (b.parent) items.append(btn('查看上一版', 'history', () => details(b.parent), 'link'));
  if (b.tags?.length)
    items.append(h('div', 'tags', ...b.tags.map((tag) => btn(tag, null, () => tagActions(b, tag), 'chip'))));
  const sections = r.offline ? ['书签'] : ['页面预览', '书签', '评论', '磁力'];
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
              ''
          ),
          null,
          () => show(s),
          s === section ? 'current' : ''
        )
      )
    );
    content.replaceChildren();
    if (section === '页面预览') renderPreview(r, b, content, signal);
    if (section === '书签') {
      if (!rec.marks?.length)
        content.append(empty('mark', '暂无书签', '阅读时按 B，或点击工具栏上的书签图标。'));
      else
        content.append(
          buttons(...rec.marks.map((p) => btn('第 ' + p + ' 页', 'mark', () => read(b, p), 'outline')))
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
                  btn('复制磁力', 'link', () => copy(f.magnet), 'outline')
                )
              )
            : [empty('link', '暂无磁力链接')])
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
async function renderPreview(r, b, content, signal) {
  const p = r.part || 0;
  const body = h('div', 'previews');
  const selectPage = (n) => {
    r.part = n;
    renderPreview(r, b, content, signal);
  };
  const range = {};
  for (let i = 0; i < b.previewPages; i++) range[i] = '第 ' + (i + 1) + ' / ' + b.previewPages + ' 组';
  const ctrl = buttons(
    p > 0 && btn('', 'back', () => selectPage(p - 1), 'outline', '上一组'),
    select(range, p, (s) => selectPage(+s)),
    p + 1 < b.previewPages && btn('', 'next', () => selectPage(p + 1), 'outline', '下一组')
  );
  content.replaceChildren(...(b.previewPages > 1 ? [ctrl, body] : [body]));
  if (p) body.append(spin());
  try {
    const detail = p ? await api(b.site).detail(b, p, signal) : b;
    if (!body.isConnected || signal.aborted) return;
    body.replaceChildren(
      ...detail.previews.map((x) => {
        const button = h('button', 'preview', cover(x, true), h('span', '', x.page));
        button.title = '阅读第 ' + x.page + ' 页';
        button.onclick = () =>
          read(
            {
              ...b,
              batchLength: b.previews.length,
              previews: [...b.previews, ...(p ? detail.previews : [])],
            },
            x.page
          );
        return button;
      })
    );
  } catch (e) {
    if (!signal.aborted) body.replaceChildren(failure(e));
  }
}

function requireLogin(action) {
  if (!me.loggedIn) return account();
  return action();
}
function favorite(b) {
  requireLogin(async () => {
    const service = api(b.site);
    const signal = modal('云端收藏', spin('读取收藏夹…'));
    try {
      const info = await service.favoriteInfo(b, signal);
      if (signal.aborted) return;
      const names = Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [i, info.favNames[i] || '收藏夹 ' + i])
      );
      const choice = select(names, info.favcat ?? 0);
      const note = h('textarea', 'input');
      note.placeholder = '收藏备注';
      note.value = info.note;
      note.maxLength = 200;
      const save = async (cat) => {
        await service.favorite(b, cat, note.value);
        b.favcat = cat === -1 ? null : cat;
        b.favName = names[cat] || '';
        for (const r of stack) if (r.feed === 'favorites') delete r.data;
        dismiss();
        draw();
        toast(cat === -1 ? '已取消云端收藏' : '已更新云端收藏');
      };
      modal('云端收藏', h('div', 'stack', row('收藏夹', choice), note), [
        info.favcat != null &&
          btn(
            '取消收藏',
            'trash',
            () => confirm('取消云端收藏？', titleOf(b), '移除', () => save(-1)),
            'danger'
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
        'v7'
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
          'primary'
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
        'option'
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
        'option'
      ),
      btn(
        '切换到 ' + names[b.site === 'ex' ? 'eh' : 'ex'] + ' 查看',
        'open',
        () => {
          dismiss();
          details({ site: b.site === 'ex' ? 'eh' : 'ex', gid: b.gid, token: b.token });
        },
        'option'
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
        'option'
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
            true
          );
        },
        'option'
      )
    )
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
          }, button)
        );
      },
      'option'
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
        'option'
      ),
      action('加入关注标签', 'watch', () => service.addTag(tag)),
      action('在站点隐藏', 'blind', () => service.addTag(tag, true)),
      action('投赞成票', 'up', () => service.voteTag(b, tag, true)),
      action('投反对票', 'caret', () => service.voteTag(b, tag, false)),
      btn(
        '只在本地屏蔽',
        'filter',
        () => {
          configure({ block: textLines(prefs.block, tag) });
          dismiss();
          toast('已加入屏蔽词');
        },
        'option'
      )
    )
  );
}
const textLines = (...parts) => [...new Set(parts.join('\n').split('\n').filter(Boolean))].join('\n');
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
          '移除'
        )
      )
    )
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
          'primary'
        ),
      ]);
    });
  content.append(buttons(btn('写评论', 'add', post, 'outline')));
  for (const c of b.comments) {
    const score = h('span', 'score', c.score);
    const vote = (up) => (e) => {
      const el = e.currentTarget;
      requireLogin(() =>
        attempt(async () => {
          c.score = await service.voteComment(b, c.id, up);
          score.textContent = c.score;
        }, el)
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
            buttons(btn('', 'up', vote(true), '', '赞成'), score, btn('', 'caret', vote(false), '', '反对'))
        ),
        h('p', '', c.text)
      )
    );
  }
  if (!b.comments.length) content.append(empty('book', '还没有评论'));
}

// 登录信息只从输入控件发送到指定的 Rhai 操作。论坛持久会话由宿主处理，
// 手动 Cookie 只保存在此标签页闭包中，不借 localStorage 向新标签复制。
function setSession(result, raw = '') {
  tasks.pauseAll();
  sessionCookie(raw, result.member);
  me = result;
  stack = [];
  if (!raw) put('session-change', crypto.randomUUID());
}
function logout() {
  confirm(
    '清除本地会话？',
    '清除论坛会话和临时 Cookie，不影响收藏、离线文件和个人设置。请同时关闭已打开的原生图集。',
    '清除会话',
    async () => {
      setSession(await invoke({ op: 'logout' }));
      go(path('shelf'), true);
    }
  );
}
function account() {
  if (!me.loggedIn) return signin();
  const quota = h(
    'p',
    'muted',
    isManual() ? '当前使用临时 Cookie，关闭此标签后失效。' : '使用宿主保存的论坛会话。'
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
        'option'
      ),
      btn('更新临时 Cookie', 'user', () => signin('cookie'), 'option')
    ),
    [btn('退出登录', null, logout, 'danger'), btn('完成', null, dismiss, 'primary')]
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
    navigation_failed: '论坛登录页未能打开。请检查网络与代理；若遇验证页闪退，请更新到 AsakoView 1.5.0 或更高版本。',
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
        })
      )
  );
  if (web) {
    content.append(
      h('div', 'login-origin', icon('user', 21), h('strong', '', 'forums.e-hentai.org')),
      h('p', 'muted', '验证页可能会自动刷新，请稍候。进入论坛后登录，想在重启后保持登录请勾选「记住我」。成功后窗口自动关闭，无需复制 Cookie。')
    );
  } else if (cookieMode) {
    content.append(
      cookie,
      h(
        'p',
        'muted',
        me.loggedIn && !isManual()
          ? '使用当前论坛账号时，可只填 igneous=值 来补充 Ex 会话。临时 Cookie 仅在此标签有效。'
          : '请填入 ipb_member_id=编号; ipb_pass_hash=值。Ex 可追加 igneous=值。仅在此标签有效。'
      ),
      btn('在系统浏览器打开论坛', 'open', () => attempt(() => invoke({ op: 'forum' })), 'option'),
      h('small', 'muted', '系统浏览器不会自动同步登录状态。请勿向他人发送 Cookie。')
    );
  } else {
    content.append(
      name,
      password,
      h('p', 'muted', '使用论坛账号登录。AsakoView 加密保存登录状态，不保存密码。')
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
                : '论坛要求网页验证。此版 AsakoView 不支持内置登录窗，请切换到「Cookie」使用系统浏览器。'
            );
          }
          throw e;
        } finally {
          content.inert = false;
          if (reset) reset.disabled = false;
          submit.textContent = label;
        }
      }, submit),
    'primary'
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
    { once: true }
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
    !prefs.proxy ? 'system' : prefs.proxy === 'direct' ? 'direct' : 'custom'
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
      h('p', 'muted', '仅影响本扩展。自定义代理支持 HTTP 或 HTTPS CONNECT，不含账号、密码和路径。')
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
        'primary'
      ),
    ]
  );
}
function clearHistory() {
  for (const r of allBooks()) if (r.seen) patchBook(r.item, { seen: null, page: null });
  put('search', null);
  draw();
}
function settings() {
  const opt = (key, values) =>
    select(values, prefs[key], (v) => configure({ [key]: typeof prefs[key] === 'number' ? Number(v) : v }));
  const flag = (key, t) => check(t, prefs[key], (v) => configure({ [key]: v }));
  const blocked = h('textarea', 'input');
  blocked.value = prefs.block;
  blocked.placeholder = '标题、上传者或标签，每行一个';
  blocked.onchange = () => configure({ block: blocked.value.trim() });
  const clear = () =>
    confirm(
      '清除临时图片？',
      '会清除封面和在线阅读缓存。下载管理中的作品（包括未完成的任务）会保留。',
      '清理',
      async () => {
        resetScope();
        await invoke({
          op: 'clear',
          keep: allBooks()
            .filter((r) => r.job)
            .map((r) => keyOf(r.item)),
        });
        await clearCovers();
        toast('已清理缓存');
        draw();
      }
    );
  const content = h(
    'div',
    'preferences',
    group(
      '书库',
      row(
        '打开时显示',
        opt('start', {
          home: '最新发布',
          popular: '热门',
          shelf: '我的收藏',
          history: '阅读历史',
          downloads: '下载管理',
        })
      ),
      row('封面尺寸', opt('size', { 145: '小', 174: '中', 210: '大' })),
      flag('japanese', '优先使用日文标题'),
      flag('suggest', '输入时向站点查询标签建议')
    ),
    group(
      '阅读',
      row('默认排版', opt('layout', { single: '单页', double: '双页', strip: '条漫' })),
      row('适应方式', opt('fit', { contain: '整页', width: '适宽', actual: '原始大小' })),
      row('画布', opt('paper', { dark: '深色', light: '浅色', theme: '跟随主题' })),
      row('预读', opt('preload', { 0: '不预读', 1: '1 页', 2: '2 页', 3: '3 页', 4: '4 页', 5: '5 页' })),
      row(
        '原生图集分段大小',
        opt('nativeSize', { 1: '每次 1 页', 3: '每次 3 页', 5: '每次 5 页', 10: '每次 10 页' })
      ),
      flag('rtl', '从右向左翻页'),
      flag('soloCover', '双页时单独显示封面'),
      flag('original', '优先原图（需要权限，可能消耗更多配额）')
    ),
    group(
      '隐私与存储',
      flag('history', '记录阅读与搜索历史'),
      flag('hidden', '隐藏封面和预览图'),
      row(
        '在线阅读缓存',
        opt('cacheMB', { 256: '256 MB', 512: '512 MB', 1024: '1 GB', 2048: '2 GB', 4096: '4 GB' }),
        '约 ' + cachedMB() + ' MB，不含封面和主动下载'
      ),
      h('small', 'muted', '本地屏蔽词'),
      blocked,
      buttons(
        btn('清除缓存', 'trash', clear, 'outline'),
        btn(
          '清空历史',
          'history',
          () => confirm('清空阅读和搜索历史？', '下载、收藏和书签不受影响。', '清空', clearHistory),
          'outline'
        )
      )
    ),
    group(
      '连接',
      btn('网络和代理', 'settings', network, 'option'),
      btn('账号与图片配额', 'user', account, 'option')
    )
  );
  modal(
    '设置',
    content,
    [
      h('small', 'muted', 'ASV-Hentai 1.3.0 · 推荐 AsakoView 1.5.1+'),
      h('div', 'spacer'),
      btn('完成', 'tick', dismiss, 'primary'),
    ],
    true
  );
  $('#dialog').addEventListener(
    'close',
    () => {
      trimCache();
      toolbar();
      draw();
    },
    { once: true }
  );
}

document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.search')) closeSuggestions();
  if (!e.target.closest('#rail, .hamburger')) shell.classList.remove('expanded');
});
document.addEventListener('keydown', (e) => {
  if (!here || stopReading || $('#dialog').open || e.isComposing) return;
  if (e.key === 'Escape') {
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
  // 只广播一个随机的变更标记，既不共享临时 Cookie，也不存储会员号码。
  if (e.key !== 'shiori.1.session-change' || !here) return;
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
  go(path('shelf'), true);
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
      '在「设置 → 插件与 Mod → 本地插件」导入 ZIP 并启用。'
    )
  );
} else {
  await attempt(async () => {
    me = await invoke({ op: 'status' });
    sessionCookie('', me.member);
  });
  const launch = parseGalleryURL(context.launch?.url);
  // 启动链接优先；普通打开直接恢复用户选定的起始页与默认分类。
  shell.hidden = false;
  if (launch) {
    chrome.webview.postMessage({ type: 'set_title', title: names[launch.site] + ' · ' + launch.gid });
    stack.push(path('home'));
    go({ feed: 'home', site: launch.site, book: launch }, true);
  } else go(path(prefs.start));
}
