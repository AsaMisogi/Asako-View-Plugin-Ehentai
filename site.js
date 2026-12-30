/**
 * 站点适配层：从 E / Ex 的几种列表、详情页中提取同一份书目。
 *
 * 所有 I/O 交给注入的 Rhai 调用，不在页面接触会话、
 * 图片直链或评分密钥。这里产生的文字要用 textContent 显示。
 * 错误正文保留统一的源语言；errors.js 在显示时翻译，不改动站点字段及用户输入。
 */
const ORIGIN = { eh: 'https://e-hentai.org', ex: 'https://exhentai.org' };
const FEEDS = {
  home: '/',
  popular: '/popular',
  watched: '/watched',
  favorites: '/favorites.php',
  toplist: '/toplist.php',
};
const RANGES = { day: 15, month: 13, year: 12, all: 11 };
const COLORS = ['000', 'f00', 'fa0', 'dd0', '080', '9f4', '4bf', '00f', '508', 'e8e'];
const all = (root, css) => Array.from(root.querySelectorAll(css));
const text = (el, css) => (css ? el?.querySelector(css) : el)?.textContent.trim() || '';
const attr = (el, name) => el?.getAttribute(name)?.trim() || '';
const count = (str) => Number(str.replaceAll(',', '').match(/\d+/)?.[0] || 0);
const unique = (array) => [...new Set(array.filter(Boolean))];

function origin(site) {
  if (!Object.hasOwn(ORIGIN, site)) throw new Error('不支持的站点');
  return ORIGIN[site];
}

function absolute(raw, base) {
  if (!raw) return null;
  try {
    const u = new URL(raw, base);
    return u.protocol === 'https:' && !u.username && !u.password ? u : null;
  } catch {
    return null;
  }
}

// 解析粘贴的公开画廊链接。丢弃查询串，旧的 http 书签也只以 HTTPS 重建。
export function parseGalleryURL(value) {
  if (typeof value !== 'string') return null;
  const url = absolute(value.trim().replace(/^http:\/\//i, 'https://'));
  const site = url && Object.keys(ORIGIN).find((key) => ORIGIN[key] === url.origin);
  const m = site && url.pathname.match(/^\/g\/([1-9]\d*)\/([a-z0-9]{10})\/?$/i);
  return m && Number.isSafeInteger(+m[1]) ? { site, gid: +m[1], token: m[2] } : null;
}

export function galleryURL(site, item) {
  const url = origin(site) + '/g/' + item.gid + '/' + item.token + '/';
  if (!Number.isSafeInteger(item.gid) || item.gid < 1 || !/^[a-z0-9]{10}$/i.test(item.token))
    throw new Error('画廊编号或链接有误');
  return url;
}

function imageURL(raw, base) {
  const url = absolute(raw, base);
  if (
    !url ||
    !/(^|\.)(?:ehgt\.org|e-hentai\.org|exhentai\.org|hath\.network|hentaiathome\.net)$/i.test(url.hostname)
  )
    return '';
  return url.href;
}

function imageSource(img) {
  return attr(img, 'data-src') || attr(img, 'src');
}

function background(style) {
  return style.match(/url\(\s*['"]?([^'")]+?)['"]?\s*\)/i)?.[1];
}

// 源站 HTML 永不进入活动文档。template 的内容不加载 img、CSS、iframe 等，
// 也不执行脚本；取链接只用 getAttribute，忽略远端的 <base> 和事件属性。
function fragment(html) {
  if (!html?.trim()) throw new Error('站点返回空页面，请检查登录状态和站点访问权限');
  if (/^\s*(?:Your|This) IP address/i.test(html)) throw new Error('站点已限制当前网络的访问，请稍后再试');
  if (/^\s*You have exceeded your image/i.test(html)) throw new Error('图片额度已用完，请稍后再试');
  const doc = new DOMParser().parseFromString('', 'text/html');
  const template = doc.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  if (
    root.querySelector('#challenge-form, #challenge-running, #cf-challenge-running') ||
    /just a moment|attention required|verifying your browser/i.test(text(root, 'title'))
  )
    throw new Error('站点要求浏览器验证，请在系统浏览器中检查访问状态');
  if (root.querySelector('input[type=password], form[action*="act=Login"]'))
    throw new Error('请先登录，或更新已过期的会话');
  if (!root.querySelector('#gdt, .itg, #galpop, #usertags_outer, .homebox')) {
    const msg = text(root, '.d, .stuffbox, p, h1') || root.textContent.trim().slice(0, 800);
    if (/\b(?:log(?:ged)?\s+(?:in|on)|sign(?:ed)?\s+in|must be registered)\b/i.test(msg))
      throw new Error('此功能需要登录，请在账号设置中检查会话');
    if (
      /gallery (?:is |has been )?(?:unavailable|removed|deleted|not found)|gallery does not exist/i.test(msg)
    )
      throw new Error('画廊不可用，可能已删除或链接已失效');
    if (/page load has been aborted|temporarily unavailable/i.test(msg))
      throw new Error('站点暂时不可用，请稍后重试');
  }
  return root;
}

function inlineRating(el) {
  // 雪碧图每格 16 px；第二行比第一行少半星。
  const pos = attr(el.querySelector('.ir'), 'style').match(
    /background-position\s*:\s*(-?\d+)(?:px)?\s+(-?\d+)px/i,
  );
  return pos ? Math.max(0, Math.min(5, 5 + Number(pos[1]) / 16 - (Number(pos[2]) === -21 ? 0.5 : 0))) : 0;
}

function tagsOf(el) {
  if (!el) return [];
  const tags = all(el, '[id^="td_"], .gt[title], .gtl[title], .gtw[title]').map((tag) => {
    if (tag.id.startsWith('td_')) return tag.id.slice(3).replaceAll('_', ' ');
    return attr(tag, 'title');
  });
  return unique(tags);
}

function parseCard(row, base) {
  // 缩略图模式不含 .glname，扩展模式的标题和封面可能分别包在不同链接里。
  const link = row.querySelector('.glname a[href*="/g/"], a[href*="/g/"]');
  const item = parseGalleryURL(absolute(attr(link, 'href'), base)?.href);
  if (!item) return null;
  const img = row.querySelector('.glthumb img, .gl1e img, .gl3t img, a[href*="/g/"] img');
  const posted =
    row.querySelector('[id^="posted_"]') ||
    row.querySelector(
      '.gl3e > div[id], .gl2m > div:nth-child(2) [id], .gl2c > div:nth-child(2) [id], .gl5t div[id]',
    );
  const color = attr(posted, 'style')
    .match(/border-color:\s*#([\da-f]{3})\b/i)?.[1]
    .toLowerCase();
  const favcat = COLORS.indexOf(color);
  const pageText = all(row, '.gl4c > div, .gl3e > div, .gl5t > div > div')
    .map((el) => text(el))
    .find((t) => /^[\d,]+\s+pages?$/i.test(t));
  // 扩展版式的标签表也可能只给出 title，没有紧凑版式的 gt 类名。
  const tags = unique([
    ...tagsOf(row),
    ...all(row, '.gl2e table td > div[title]').map((el) => attr(el, 'title')),
  ]);
  return {
    ...item,
    title: text(row, '.glink') || text(link) || attr(img, 'alt'),
    cover: imageURL(imageSource(img), base),
    category: text(row, '.cn, .cs, .glcat > div'),
    pages: count(pageText || ''),
    rating: inlineRating(row),
    uploader: text(
      row,
      'a[href*="/uploader/"], .gl5m.glhide > div > a, .gl4c.glhide > div > a, .gl3e > div > a',
    ),
    posted: text(posted) || text(row, '.gl2m > div:nth-child(2)'),
    tags,
    language: tags.find((t) => t.startsWith('language:'))?.slice(9) || '',
    favcat: favcat < 0 ? null : favcat,
    favName: attr(posted, 'title'),
    expunged: !!posted?.querySelector('s'),
  };
}

// inline_set 会修改站点偏好。单独生成一次性地址，绝不随普通搜索、翻页、刷新重放。
export function favoriteOrderURL(site, order, { query, favcat } = {}) {
  if (order !== 'favorited' && order !== 'posted') throw new Error('请选择站点支持的排序方式');
  const url = new URL(FEEDS.favorites, origin(site));
  url.searchParams.set('inline_set', order === 'favorited' ? 'fs_f' : 'fs_p');
  // 站点在 302 中会去掉 inline_set，返回的正是这个分组的搜索结果，不用再查一次。
  for (const [key, value] of feedURL(site, { feed: 'favorites', query, favcat }).searchParams)
    url.searchParams.set(key, value);
  return url.href;
}

export function feedURL(site, options) {
  const { feed = 'home', query, exclude, minPages, maxPages, minRating, favcat, seek } = options;
  if (!Object.hasOwn(FEEDS, feed)) throw new Error('未知书架');
  // 排行服务只有 E 站提供；取到的书目仍可在用户当前选择的站点打开。
  const url = new URL(FEEDS[feed], feed === 'toplist' ? ORIGIN.eh : origin(site));
  if (options.url) {
    const page = absolute(options.url, url);
    if (!page || page.origin !== url.origin || page.pathname !== url.pathname)
      throw new Error('翻页地址不属于当前列表，请刷新');
    if (feed === 'favorites') page.searchParams.delete('inline_set');
    return page;
  }
  const p = url.searchParams;
  if (feed === 'toplist') {
    p.set('tl', RANGES[options.range] || RANGES.day);
    p.set('p', 0);
    return url;
  }
  if (query?.trim()) p.set('f_search', query.trim());
  if (seek && /^\d{4}-\d{2}-\d{2}$/.test(seek)) p.set('seek', seek);
  if (feed === 'favorites' && /^[0-9]$/.test(favcat)) p.set('favcat', favcat);
  if (feed === 'home' || feed === 'watched') {
    // 语言是搜索表达式的一部分。与输入框文字分开保存，改条件或翻页时不重复追加。
    if (/^[a-z]+$/.test(options.language || '')) {
      const lang = 'language:"' + options.language + '"';
      p.set('f_search', [query?.trim(), lang].filter(Boolean).join(' '));
    }
    // f_cats 的 1 意为排除而不是选中；不传时沿用站点偏好。
    if (exclude != null) p.set('f_cats', Number(exclude) & 1023);
    if (minPages > 0 && maxPages > 0 && Number(minPages) > Number(maxPages))
      throw new Error('最少页数不能高于最多页数');
    if (minPages > 0) p.set('f_spf', minPages);
    if (maxPages > 0) p.set('f_spt', maxPages);
    if (minRating > 1) p.set('f_srdd', minRating);
    if (options.expungedOnly) p.set('f_sh', 'on');
    if (options.torrentsOnly) p.set('f_sto', 'on');
    if (options.ignoreLanguage) p.set('f_sfl', 'on');
    if (options.ignoreUploader) p.set('f_sfu', 'on');
    if (options.ignoreTags) p.set('f_sft', 'on');
  }
  return url;
}

// 只有收藏页的排序选择器表明了整页的顺序。卡片上的 posted 是发布时间，
// 不能把它、游标里的数字或本机加入书架的时间当成云端收藏时间。
function favoriteOrder(root) {
  for (const select of all(root, '.searchnav select')) {
    // 默认选项可能没有显式 selected。单字母值也用于版式，须先确认这是排序框。
    const option = select.querySelector('option[selected]') || select.querySelector('option');
    if (!option) continue;
    const label = text(option).replace(/\s+/g, ' ').toLowerCase();
    const sort = attr(select, 'onchange').includes('inline_set=fs_') || /favorited time/i.test(text(select));
    if (label === 'favorited time' || option.value === 'fs_f' || (sort && option.value === 'f'))
      return 'favorited';
    if (label === 'published time' || option.value === 'fs_p' || (sort && option.value === 'p'))
      return 'posted';
  }
  return null;
}

function parseList(root, url) {
  const items = [],
    seen = new Set();
  for (const row of all(root, 'table.itg > tbody > tr, .itg.gld > div, .itg > .gl1t')) {
    const item = parseCard(row, url);
    if (item && !seen.has(item.gid)) {
      seen.add(item.gid);
      items.push(item);
    }
  }
  const searchText = text(root, '.searchtext');
  if (
    !items.length &&
    !root.querySelector('.itg, .searchtext, .nosel > .fp') &&
    !/no (?:hits|results|galleries|favorites)(?: found)?|no watched tags/i.test(root.textContent)
  )
    throw new Error('没有识别到画廊列表，请检查站点权限或更新插件');
  // 游标可含排序、日期和过滤条件，不能用 gid 重算。旧版和排行榜仍用 p/page。
  const favorites = url.pathname === FEEDS.favorites;
  const cursor = (selector) => {
    const u = absolute(attr(root.querySelector(selector), 'href'), url);
    if (!u || u.origin !== url.origin || u.pathname !== url.pathname) return null;
    if (favorites) {
      u.searchParams.delete('inline_set');
      // 有的翻页链接只有游标，补回当前收藏夹和搜索条件，保留站点的复合游标。
      for (const key of ['favcat', 'f_search']) {
        if (url.searchParams.has(key)) u.searchParams.set(key, url.searchParams.get(key));
      }
    }
    if (u.href === url.href) return null;
    return ['next', 'prev', 'p', 'page'].some((k) => u.searchParams.has(k)) ? u.href : null;
  };
  const total = searchText.match(/found\s+([\d,]+)\s+results?/i);
  return {
    items,
    total: total ? count(total[1]) : null,
    next: cursor('#unext[href], #dnext[href], .ptt tr > td:last-child a'),
    prev: cursor('#uprev[href], #dprev[href], .ptt tr > td:first-child a'),
    ...(favorites && { favoriteOrder: favoriteOrder(root) }),
    favNames: all(root, '.nosel > .fp')
      .slice(0, 10)
      .map((div) => text(div.lastElementChild)),
  };
}

// 新版站点常把多格拼图写成 background: url(...) -100px 0 no-repeat。
// 0 不必带 px；横纵位置可分开声明。读惰性模板内的样式，不把远端 CSS 挂到界面。
function previewFrame(link, base) {
  const img = link.querySelector('img');
  const frames = [link, ...all(link, '[style]'), link.closest('.gdtm > div')].filter(Boolean);
  const frame = frames.find((el) => background(attr(el, 'style')));
  if (!frame)
    return {
      thumb: imageURL(imageSource(img), base),
      width: count(attr(img, 'width')),
      height: count(attr(img, 'height')),
      offset: 0,
      direct: true,
    };
  const raw = attr(frame, 'style');
  const css = frame.style;
  // 部分模板解析器不展开 background 简写，回退到此图自身的声明，不能误取宽度或高度。
  const position =
    css.backgroundPosition ||
    raw.match(/(?:^|;)\s*background-position\s*:\s*([^;]+)/i)?.[1] ||
    raw.match(/(?:^|;)\s*background\s*:\s*([^;]+)/i)?.[1]?.replace(/url\([^)]*\)/i, '');
  const tokens =
    position
      ?.split('/')[0]
      .match(/(?:^|\s)(?:-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|%)?|left|right|center|top|bottom)(?=\s|$)/gi)
      ?.map((s) => s.trim()) || [];
  const x = css.backgroundPositionX || tokens[0] || '0';
  const y = css.backgroundPositionY || tokens[1] || '0';
  const percent = (v) => (v.endsWith('%') ? parseFloat(v) : { right: 100, bottom: 100, center: 50 }[v]);
  const px = (v) => (v?.endsWith('px') ? parseFloat(v) : 0);
  const [sw, sh] = css.backgroundSize.split(/\s+/).map(px);
  const width = px(css.width) || px(frame.parentElement?.style.width) || count(attr(img, 'width'));
  const height = px(css.height) || px(frame.parentElement?.style.height) || count(attr(img, 'height'));
  return {
    thumb: imageURL(background(raw), base),
    width,
    height,
    offset: px(x),
    ...(px(y) && { offsetY: px(y) }),
    ...(percent(x) && { xPercent: percent(x) }),
    ...(percent(y) && { yPercent: percent(y) }),
    ...(sw && { sheetWidth: sw }),
    ...(sh && { sheetHeight: sh }),
  };
}

function parsePreviews(root, base, gid) {
  const previews = new Map();
  for (const link of all(root, '#gdt a[href]')) {
    // /s/ 是稳定的单页入口而非有时效的 CDN 图片。必须先核对画廊号，
    // 再按真实序号索引，不能让广告、重复预览或空白格影响续读位置。
    const u = absolute(attr(link, 'href'), base);
    const m = u?.pathname.match(/^\/s\/[a-z0-9]{10}\/(\d+)-([1-9]\d*)\/?$/i);
    if (!m || +m[1] !== gid || u.origin !== base || !Number.isSafeInteger(+m[2])) continue;
    const page = Number(m[2]);
    previews.set(page, {
      page,
      url: base + u.pathname.replace(/\/$/, ''),
      ...previewFrame(link, base),
    });
  }
  return [...previews.values()].sort((a, b) => a.page - b.page);
}

function parseComments(root) {
  return all(root, '#cdiv .c1')
    .map((block) => {
      const body = block.querySelector('.c6');
      if (!body) return null;
      for (const br of all(body, 'br')) br.replaceWith('\n');
      for (const hidden of all(body, 'script, style, template')) hidden.remove();
      return {
        id: count(body.id),
        text: text(body),
        author: text(block, '.c3 a[href*="showuser"], .c3 a'),
        date: text(block, '.c3')
          .replace(/^Posted on\s+/i, '')
          .split(/\s+by:/i)[0],
        score: Number(text(block, '.c5 span').replace(/\s/g, '')) || 0,
      };
    })
    .filter(Boolean);
}

function parseDetail(root, item, base) {
  const title = text(root, '#gn');
  if (!title) {
    if (/offensive content|content warning|view this gallery/i.test(root.textContent))
      throw new Error('站点需要确认内容提示，请先在浏览器中检查账号偏好');
    throw new Error('无法读取详情，请确认画廊仍可访问');
  }
  const galleryLink = (a) => {
    const parsed = parseGalleryURL(absolute(attr(a, 'href'), base)?.href);
    return parsed && { ...parsed, title: text(a) };
  };
  // 按标签名读取，避免站点插入一行就把语言、页数等元数据整体错位。
  const fields = new Map();
  for (const row of all(root, '#gdd tr')) {
    const name = text(row.firstElementChild).replace(/:$/, '').toLowerCase();
    fields.set(name, text(row.lastElementChild));
  }
  const previews = parsePreviews(root, base, item.gid);
  const pages = count(fields.get('length') || text(root, '.gpc').match(/of ([\d,]+) images?/i)?.[1] || '');
  if (!pages || !previews.length) throw new Error('缺少书页索引，请检查画廊访问权限或重试');
  const listed = all(root, '.ptt td')
    .map((td) => Number(text(td)))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  const icon = attr(root.querySelector('#fav .i'), 'style');
  const favY = icon.match(/background-position:\s*0(?:px)?\s+-(\d+)px/i)?.[1];
  const cat = Math.floor((Number(favY) - 2) / 19);
  const favCount = text(root, '#favcount') || fields.get('favorited') || '';
  const rating = text(root, '#rating_label').match(/average:\s*([\d.]+)/i)?.[1];
  const cover =
    background(attr(root.querySelector('#gd1 div[style]'), 'style')) ||
    imageSource(root.querySelector('#gd1 img'));
  return {
    ...item,
    title,
    titleJpn: text(root, '#gj'),
    cover: imageURL(cover, base) || item.cover || '',
    category: text(root, '#gdc .cs, #gdc .cn') || text(root, '#gdc') || item.category || '',
    posted: fields.get('posted') || item.posted || '',
    uploader: text(root, '#gdn a') || item.uploader || '',
    pages,
    language: (fields.get('language') || '').replace(/\s*(?:translated|rewrite)$/i, '').trim(),
    size: fields.get('file size') || '',
    expunged: /expunged/i.test(fields.get('visible')),
    rating: rating ? Number(rating) : inlineRating(root),
    ratingCount: count(text(root, '#rating_count')),
    favoriteCount: /^once$/i.test(favCount) ? 1 : count(favCount),
    favcat: cat >= 0 && cat <= 9 ? cat : null,
    favName: favY ? text(root, '#favoritelink') : '',
    torrentCount: count(text(root, '#gd5').match(/torrent[^()]*\(([\d,]+)\)/i)?.[1] || ''),
    parent: galleryLink(root.querySelector('#gdd a[href*="/g/"]')),
    updates: all(root, '#gnd a[href*="/g/"]').map(galleryLink).filter(Boolean),
    tags: tagsOf(root.querySelector('#taglist')),
    comments: parseComments(root),
    previews,
    previewPages: Math.max(...listed, listed.length ? 1 : Math.ceil(pages / previews.length)),
  };
}

function popup(item, base) {
  const u = new URL('/gallerypopups.php', base);
  u.search = new URLSearchParams({ gid: item.gid, t: item.token, act: 'addfav' });
  return u.href;
}

function parseJSON(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('站点没有返回预期数据，请检查登录和网络状态');
  }
}

function parseMyTags(root) {
  if (!root.querySelector('#usertags_outer')) throw new Error('无法读取关注标签，请检查登录状态');
  return all(root, '#usertags_outer > div[id^=usertag_]')
    .map((div) => {
      const id = Number(div.id.slice(8));
      if (!Number.isSafeInteger(id) || id < 1) return null;
      const tag = attr(div.querySelector('#tagpreview_' + id), 'title');
      return {
        id,
        tag,
        watched: !!div.querySelector('#tagwatch_' + id + '[checked]'),
        hidden: !!div.querySelector('#taghide_' + id + '[checked]'),
        weight: Number(attr(div.querySelector('#tagweight_' + id), 'value')) || 0,
      };
    })
    .filter(Boolean);
}

// My Home 有两套配额：账号按数字计量，IP 只显示限制状态。IP 页唯一的
// strong 往往是 24 小时解锁费用（GP），绝不能和别处的数字拼成「已用 / 上限」。
function imageQuota(root) {
  const clean = (node) => text(node).replace(/\s+/g, ' ');
  const body = clean(root);
  if (/your IP is currently restricted to lower[- ]resolution images/i.test(body))
    return { state: 'ip-restricted' };
  if (/currently using IP[- ]based limits/i.test(body))
    return { state: /no restrictions are currently in effect/i.test(body) ? 'ip-normal' : 'ip' };

  const number = (s) => {
    const v = s.trim();
    if (!/^(?:\d+|\d{1,3}(?:[, ]\d{3})+)$/.test(v)) return NaN;
    const n = Number(v.replace(/[, ]/g, ''));
    return Number.isSafeInteger(n) ? n : NaN;
  };
  const pair = (a, b) => {
    const used = number(a), total = number(b);
    return used >= 0 && total > 0 ? { used, total } : null;
  };
  // 先匹配完整用量句，容器改名或没有重置按钮也能识别。空格可能是千位分隔符。
  const usage = /(?:at|used)\s*([\d, ]+?)\s*towards\s+(?:a|your(?:\s+account)?)\s+limit\s+of\s*([\d, ]+)/i;
  const match = body.match(usage);
  if (match && !/^\s*(?:k?GP|credits)\b/i.test(body.slice(match.index + match[0].length)))
    return pair(match[1], match[2]);

  // “清掉 Cookie 会恢复 IP 限制”也可能出现在按账号计量的页面，不能只查 IP-based 一词。
  if (root.querySelector('input[value*="Unlock Quota" i]') || /unlock a high-resolution quota/i.test(body))
    return { state: 'ip' };
  const boxes = all(root, '.homebox');
  for (const box of boxes) {
    const heading = box.previousElementSibling;
    const label = (heading?.matches('h1,h2,h3,h4') ? clean(heading) + ' ' : '') + clean(box);
    const reset = box.querySelector('input[value*="Reset" i], input[name*="reset" i]');
    if (!/image\s+limits?/i.test(label) && !reset) continue;
    if (/\bunlimited\b|no image limits?\b/i.test(label)) return { state: 'unlimited' };
    // 老模板把两个数放在同一段，费用另起一段。不要跨段拼数，也不读其它统计框。
    const paragraphs = all(box, 'p');
    for (const line of paragraphs.length ? paragraphs : [box]) {
      if (/(?:k?GP|credits)\b|\b(?:cost|spending)\b/i.test(clean(line))) continue;
      const values = all(line, 'strong, b').map(clean);
      if (values.length === 2) {
        const result = pair(...values);
        if (result) return result;
      }
    }
    if ((reset || /reset|spending/i.test(label)) && /(?:k?GP|credits)\b/i.test(label))
      return { state: 'cost-only' };
  }
  if (!boxes.length && !/image\s+limits?/i.test(body))
    return { state: 'missing' };
  return null;
}

// 仅接受主站指向同一会员的论坛资料链接。标题、设置档名称、上传者都不是账号名。
function homeName(root, member) {
  if (!member) return '';
  for (const link of all(root, 'a[href]')) {
    const url = absolute(attr(link, 'href'), ORIGIN.eh);
    if (url?.origin !== 'https://forums.e-hentai.org' || url.pathname !== '/index.php') continue;
    const ids = url.searchParams.getAll('showuser');
    const name = text(link);
    if (ids.length === 1 && ids[0] === member && name && !/(?:ipb_\w+|igneous|cf_clearance|apikey)\s*=/i.test(name))
      return Array.from(name).slice(0, 120).join('');
  }
  return '';
}

export class Site {
  constructor(site, request) {
    this.site = site;
    this.base = origin(site);
    this.request = request;
  }

  async html(url, signal, extra = {}) {
    const raw = await this.request({ op: 'text', url, ...extra }, signal);
    signal?.throwIfAborted();
    return fragment(raw);
  }

  async list(options = {}, signal) {
    const url = feedURL(this.site, options);
    return parseList(await this.html(url.href, signal), url);
  }

  // 切换只由用户点选触发，既不从历史页重播，也不将带副作用的请求放进列表缓存。
  async orderFavorites(order, options, signal) {
    const url = favoriteOrderURL(this.site, order, options);
    const page = new URL(url);
    page.searchParams.delete('inline_set');
    const root = await this.html(url, signal, { referer: page.href });
    return parseList(root, page);
  }

  async detail(item, p = 0, signal) {
    if (!Number.isSafeInteger(p) || p < 0) throw new Error('预览页码有误');
    const url = galleryURL(this.site, item) + '?p=' + p + '&hc=1';
    return parseDetail(await this.html(url, signal), item, this.base);
  }

  async favoriteInfo(item, signal) {
    const referer = galleryURL(this.site, item);
    const root = await this.html(popup(item, this.base), signal, { referer });
    const radios = all(root, 'input[name=favcat][value]').filter((el) => /^\d$/.test(el.value));
    const rows = all(root, '.nosel > div').slice(0, 10);
    if (!rows.length && !radios.length) throw new Error('无法读取收藏夹，请先登录');
    // 新收藏的表单也会默认勾选一个分组。以表单实际提供的“新增/移除”操作为准，
    // 无操作标记的旧模板才采用旧逻辑，避免把默认收藏夹误当作已收藏的凭据。
    const checked = radios.find((input) => input.checked);
    const add = root.querySelector('[name=apply][value="Add to Favorites" i]');
    const remove = root.querySelector('input[name=favcat][value=favdel]');
    // “移除”说明站点已有收藏。若返回的表单不完整，宁可让用户重新读取，
    // 也不能猜成未收藏并由一键收藏把旧位置覆盖为 0 号夹。
    if (remove && !checked) throw new Error('无法读取收藏夹，请先登录');
    return {
      favNames: rows.map((row) => text(row.querySelector('div:nth-child(5)') || row.lastElementChild)),
      note: root.querySelector('textarea[name=favnote], #galpop textarea')?.value || '',
      favcat: add && !remove ? null : checked ? Number(checked.value) : (item.favcat ?? null),
    };
  }

  async favorite(item, cat, note = '') {
    if (!Number.isInteger(cat) || cat < -1 || cat > 9) throw new Error('请选择收藏夹');
    const referer = galleryURL(this.site, item);
    const form =
      cat === -1
        ? { favcat: 'favdel', favnote: '', apply: 'Apply Changes', update: 1 }
        : { favcat: cat, favnote: note, apply: 'Add to Favorites', update: 1 };
    const root = await this.html(popup(item, this.base), undefined, { form, referer });
    // 原站成功时执行 window.close()，Rhai 在去除脚本前将它映射为固定标记。
    if (!root.querySelector('#favorite-saved')) throw new Error('站点未确认修改，请刷新收藏夹并检查登录状态');
  }

  async api(method, payload, item, signal) {
    // apiuid / apikey 均由 Rhai 用当前会话注入，避免跟随书目进入本地历史。
    const url = this.site === 'ex' ? this.base + '/api.php' : 'https://api.e-hentai.org/api.php';
    const referer = item ? galleryURL(this.site, item) : this.base + '/';
    const json = { method, ...payload };
    if (item) Object.assign(json, { gid: item.gid, token: item.token });
    const data = parseJSON(await this.request({ op: 'text', url, referer, json }, signal));
    if (!data || data.error)
      throw new Error('站点拒绝了操作：' + String(data?.error || '请检查会话').slice(0, 180));
    return data;
  }

  async metadata(items, signal) {
    const gidlist = items.map((b) => [Number(b.gid), b.token]);
    const { gmetadata } = await this.api('gdata', { gidlist, namespace: 1 }, null, signal);
    if (!Array.isArray(gmetadata)) throw Error('未能取得画廊元数据');
    // 站点可能跳过不可见的画廊，不能把第 i 项的标签直接套给第 i 本。
    const result = new Map();
    for (const g of gmetadata) {
      if (!g || g.error || !Array.isArray(g.tags)) continue;
      const match = items.find((b) => Number(b.gid) === Number(g.gid) && b.token === g.token);
      if (!match) continue;
      result.set(match, {
        tags: unique(g.tags.filter((t) => typeof t === 'string')),
        pages: count(String(g.filecount || '')),
        posted: /^\d{1,11}$/.test(String(g.posted))
          ? new Date(Number(g.posted) * 1000).toISOString().slice(0, 16).replace('T', ' ')
          : '',
        titleJpn: typeof g.title_jpn === 'string' ? g.title_jpn : '',
        uploader: typeof g.uploader === 'string' ? g.uploader : '',
      });
    }
    return result;
  }

  async suggest(keyword, signal) {
    if (!keyword.trim()) return [];
    const { tags } = await this.api('tagsuggest', { text: keyword.trim() }, null, signal);
    return unique(
      Object.values(tags || {})
        .filter((tag) => tag?.tn)
        .map((tag) => (tag.ns ? tag.ns + ':' : '') + tag.tn),
    );
  }

  async rate(item, stars) {
    if (!Number.isInteger(stars * 2) || stars < 0.5 || stars > 5) throw new Error('评分应为半星到五星');
    const result = await this.api('rategallery', { rating: stars * 2 }, item);
    if (!Number.isFinite(Number(result.rating_avg)) || !Number.isInteger(Number(result.rating_cnt)))
      throw new Error('评分结果未知，请刷新详情确认');
    return { rating: Number(result.rating_avg), ratingCount: Number(result.rating_cnt) };
  }

  async voteComment(item, id, up) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('评论编号有误');
    const result = await this.api('votecomment', { comment_id: id, comment_vote: up ? 1 : -1 }, item);
    if (result.comment_score == null || !Number.isInteger(Number(result.comment_score)))
      throw new Error('未收到投票结果');
    return Number(result.comment_score);
  }

  async voteTag(item, tag, up) {
    await this.api('taggallery', { tags: tag, vote: up ? 1 : -1 }, item);
  }

  async comment(item, content) {
    const url = galleryURL(this.site, item);
    const value = content.trim();
    if (value.length < 3) throw new Error('评论至少要写 3 个字');
    const raw = await this.request({ op: 'text', url, referer: url, form: { commenttext_new: value } });
    // 站点成功时可以返回空正文；失败时通常在 p.br 内说明原因。
    if (raw.trim()) {
      const root = fragment(raw);
      const error = text(root, 'p.br');
      if (error) throw new Error(error.slice(0, 180));
      if (!root.querySelector('#gn, #cdiv')) throw new Error('未收到发布确认，请刷新评论区查看');
    }
  }

  // 用户中心和默认标签组均位于 E 站，即使浏览的画廊来自 Ex。
  async accountHome(member, signal) {
    const root = await this.html(ORIGIN.eh + '/home.php', signal);
    return { name: homeName(root, member), quota: imageQuota(root) };
  }

  async quota(signal) {
    return (await this.accountHome('', signal)).quota;
  }

  async stats(item, signal) {
    const referer = galleryURL('eh', item);
    const url = ORIGIN.eh + '/stats.php?gid=' + item.gid + '&t=' + item.token;
    const root = await this.html(url, signal, { referer });
    const visits = text(root, '.stuffbox > p > strong');
    if (!visits) throw new Error('站点未提供访问统计');
    return { visits: count(visits) };
  }

  async torrents(item, signal) {
    const referer = galleryURL(this.site, item);
    const url = this.base + '/gallerytorrents.php?gid=' + item.gid + '&t=' + item.token;
    // 仅使用 Rhai 抽取的公开标识，自行合成 magnet，不返回任何个人下载地址。
    const rows = parseJSON(await this.request({ op: 'text', url, referer }, signal));
    if (!Array.isArray(rows)) throw new Error('无法读取磁力列表');
    const doc = new DOMParser().parseFromString('', 'text/html');
    const title = doc.createElement('template');
    return rows
      .filter((row) => /^[a-f0-9]{40}$/i.test(row?.hash))
      .map((row) => {
        title.innerHTML = row.title;
        return { title: text(title.content), magnet: 'magnet:?xt=urn:btih:' + row.hash };
      });
  }

  async myTags(signal) {
    return parseMyTags(await this.html(ORIGIN.eh + '/mytags?tagset=1', signal));
  }

  async changeTags(form) {
    const url = ORIGIN.eh + '/mytags?tagset=1';
    const root = await this.html(url, undefined, { form, referer: url });
    if (/No more tags can be added/i.test(root.textContent))
      throw new Error('默认标签组已满，请先移除部分标签');
    return parseMyTags(root);
  }

  async addTag(tag, hidden = false) {
    const tags = await this.changeTags({
      usertag_action: 'add',
      tagname_new: tag,
      tagcolor_new: '',
      usertag_target: 0,
      tagweight_new: 10,
      [hidden ? 'taghide_new' : 'tagwatch_new']: 'on',
    });
    if (!tags.some((row) => row.tag === tag && (hidden ? row.hidden : row.watched)))
      throw new Error('未确认标签状态，请检查默认标签组是否已有同名标签');
  }

  async removeTag(id) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('标签编号有误');
    const tags = await this.changeTags({
      usertag_action: 'mass',
      tagname_new: '',
      tagcolor_new: '',
      usertag_target: 0,
      tagweight_new: 10,
      'modify_usertags[]': id,
    });
    if (tags.some((row) => row.id === id)) throw new Error('未能移除该标签');
  }
}
