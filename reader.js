import { translator, locale } from './i18n.js';

// 只翻译界面文案，画廊标题、页码与下载数值始终按来源显示。模块可能在
// 宿主选择语言前载入，所以这里保留词条，创建阅读器时再生成工具栏和提示。
const t = translator({
  单页: ['Single page', '単ページ'],
  双页: ['Two pages', '見開き'],
  条漫: ['Continuous', '縦読み'],
  深色: ['Dark', 'ダーク'],
  浅色: ['Light', 'ライト'],
  跟随主题: ['Match theme', 'テーマに合わせる'],
  '返回书库 (Backspace)': ['Back to library (Backspace)', 'ライブラリに戻る (Backspace)'],
  '用 Asako 看图器打开': ['Open in Asako', 'Asako で開く'],
  '底栏缩略图 (T)': ['Toggle thumbnails (T)', 'サムネイル表示の切り替え (T)'],
  '添加书签 (B)': ['Add bookmark (B)', 'しおりを挟む (B)'],
  '移除书签 (B)': ['Remove bookmark (B)', 'しおりを外す (B)'],
  本书书签: ['Bookmarks in this gallery', 'このギャラリーのしおり'],
  '阅读设置与快捷键 (?)': ['Reader settings and shortcuts (?)', '閲覧設定とショートカット (?)'],
  '隐藏工具栏 (F)': ['Hide toolbars (F)', 'ツールバーを隠す (F)'],
  '画布，点击中间切换工具栏': [
    'Reading area. Click the center to toggle toolbars.',
    '閲覧エリア。中央をクリックするとツールバーの表示が切り替わります。',
  ],
  缩略图导航: ['Page thumbnails', 'ページのサムネイル'],
  阅读进度: ['Reading progress', '読書の進み具合'],
  上一页: ['Previous page', '前のページ'],
  下一页: ['Next page', '次のページ'],
  '跳到页码 (G)': ['Go to page (G)', 'ページを指定して移動 (G)'],
  '自动翻屏 (A)': ['Auto-advance (A)', '自動ページ送り (A)'],
  '暂停自动翻屏 (A)': ['Pause auto-advance (A)', '自動ページ送りを一時停止 (A)'],
  '缩小 (-)': ['Zoom out (-)', '縮小 (-)'],
  '放大 (+)': ['Zoom in (+)', '拡大 (+)'],
  '恢复适应 (0)': ['Reset zoom (0)', 'ズームをリセット (0)'],
  '适应宽度 (W)': ['Fit to width (W)', '幅に合わせる (W)'],
  适应窗口: ['Fit to window', 'ウィンドウに合わせる'],
  实际大小: ['Actual size', '実際のサイズ'],
  阅读设置: ['Reader settings', '閲覧設定'],
  画布: ['Canvas', '背景'],
  从右向左翻页: ['Read right to left', '右から左に読む'],
  双页时封面单独显示: ['Show cover alone in two-page view', '見開きでは表紙を単独で表示'],
  '亮度 (%)': ['Brightness (%)', '明るさ (%)'],
  '翻屏间隔 (秒)': ['Auto-advance (s)', '自動送り間隔（秒）'],
  条漫间距: ['Page gap (px)', 'ページ間隔 (px)'],
  预读页数: ['Pages to preload', '先読みページ数'],
  翻页: ['Turn page', 'ページ送り'],
  '滚轮 / ← → / 两侧': ['Wheel / ← → / tap either side', 'ホイール / ← → / 画面の両端'],
  底栏缩略图: ['Thumbnails', 'サムネイル'],
  显示或隐藏工具栏: ['Toggle toolbars', 'ツールバー表示'],
  'F / 点击中间': ['F / tap center', 'F / 中央をタップ'],
  缩放与移动: ['Zoom / pan', 'ズーム / 移動'],
  'Ctrl + 滚轮 / 拖动': ['Ctrl + wheel / drag', 'Ctrl + ホイール / ドラッグ'],
  '跳页 · 书签': ['Go to page · Bookmark', 'ページ移動・しおり'],
  '自动翻屏 / 暂停': ['Auto-advance / pause', '自動送り / 一時停止'],
  '无边框 · 返回': ['Borderless · Back', '枠なし表示・戻る'],
  '第 {0} 页': ['Page {0}', '{0} ページ目'],
  '第 {0} 页，共 {1} 页': ['Page {0} of {1}', '全 {1} ページ中 {0} ページ目'],
  '{0}–{1} 页': ['Pages {0}–{1}', '{0}～{1} ページ'],
  '已等待 60 秒，没有收到新数据。请检查连接后重试。': [
    'No data received for 60 seconds. Check your connection and try again.',
    '60 秒間データを受信できませんでした。接続を確認して再試行してください。',
  ],
  '图片加载超时，请重试。': [
    'The image took too long to load. Try again.',
    '画像の読み込みがタイムアウトしました。もう一度お試しください。',
  ],
  未能读取图片: ['Could not read the image.', '画像を読み込めませんでした。'],
  '已收 {0} MB': ['{0} MB received', '{0} MB 受信済み'],
  '正在加载第 {0} 页': ['Loading page {0}', '{0} ページ目を読み込み中'],
  '正在连接…': ['Connecting…', '接続中…'],
  '正在读取…': ['Reading image…', '画像を読み込み中…'],
  '正在解码…': ['Decoding…', 'デコード中…'],
  '解码超时，请重试。': [
    'Decoding timed out. Try again.',
    'デコードがタイムアウトしました。再試行してください。',
  ],
  '加载中': ['Loading', '読込中'],
  '第 {0} 页暂时无法显示': ['Could not display page {0}', '{0} ページ目を表示できません'],
  重试: ['Retry', '再試行'],
  '图片损坏或格式不支持，请重新加载。': [
    'This image is damaged or in an unsupported format. Try reloading it.',
    '画像が破損しているか、非対応の形式です。再読み込みしてください。',
  ],
  已是第一页: ['Already on the first page', '最初のページです'],
  已是最后一页: ['Already on the last page', '最後のページです'],
  '第 {0} 页 · 已添加书签': ['Page {0} bookmarked', '{0} ページ目にしおりを挟みました'],
  '第 {0} 页 · 已移除书签': ['Removed bookmark from page {0}', '{0} ページ目のしおりを外しました'],
  '点书签图标，记住当前页。': [
    'Click the bookmark icon to save this page.',
    'しおりのアイコンをクリックすると、今のページにしおりを挟めます。',
  ],
  '每 {0} 秒翻屏 · 按 A 暂停': [
    'Advancing every {0} seconds · Press A to pause',
    '{0} 秒ごとに自動送り · A で一時停止',
  ],
  已读到最后一页: ['End of gallery', '最後のページまで読みました'],
});

// 即开阅读模式：只解析眼前的页面，交给 Asako 原生看图器的操作由调用方处理。
// 页码、书签和 load() 全部从 1 开始；图片本身与站点登录状态无关，只收 Blob。
const icons = {
  back: 'M20 12H4m7-7-7 7 7 7',
  native: 'M13 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8M15 3h6v6m0-6-9 9M3 17l5-5 4 4 3-2 5 4',
  mark: 'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',
  settings:
    'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  prev: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  more: 'm6 9 6 6 6-6',
  thumbStrip: 'M2 5h20v14H2ZM2 14h20M7 14v5m5-5v5m5-5v5',
  single: 'M5 3h14v18H5Z',
  double: 'M2 5h20v14H2ZM12 5v14',
  strip: 'M5 2h14v8H5ZM5 14h14v8H5Z',
  auto: 'M7 4l12 8-12 8Z',
  pause: 'M8 5v14M16 5v14',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  contain: 'M9 4H4v5m16 0V4h-5M4 15v5h5m6 0h5v-5M8 8h8v8H8Z',
  width: 'M3 5v14M21 5v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3',
  focus: 'M6 15l6-6 6 6',
  retry: 'M21 5v6h-6m5.5-.5a8.5 8.5 0 1 0-.9 6',
};
function icon(id) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"></path></svg>`;
}
function button(id, key, content = icon(id)) {
  const label = t(key);
  return `<button type="button" data-r="${id}" aria-label="${label}" title="${label}">${content}</button>`;
}
const layouts = [
  ['single', '单页'],
  ['double', '双页'],
  ['strip', '条漫'],
];
const papers = [
  ['dark', '深色'],
  ['light', '浅色'],
  ['theme', '跟随主题'],
];
const segment = (options) =>
  `<div class="er-segment">${options.map(([id, s]) => button(id, s, icons[id] ? icon(id) + '<span>' + t(s) + '</span>' : t(s))).join('')}</div>`;
const controls = () => `
  <div class="er-bar er-top">
    ${button('back', '返回书库 (Backspace)')}
    <span class="er-title"></span>
    ${segment(layouts)}
    <span class="er-line"></span>
    ${button('native', '用 Asako 看图器打开', icon('native') + '<span>' + t('用 Asako 看图器打开') + '</span>')}
    ${button('thumbStrip', '底栏缩略图 (T)')}
    ${button('mark', '添加书签 (B)')}
    ${button('more', '本书书签')}
    ${button('settings', '阅读设置与快捷键 (?)')}
    ${button('focus', '隐藏工具栏 (F)')}
  </div>
  <div class="er-viewport">
    <div class="er-screen" tabindex="0" role="region" aria-label="${t('画布，点击中间切换工具栏')}">
      <div class="er-stage"></div>
    </div>
  </div>
  <div class="er-bottom">
    <div class="er-film" role="navigation" aria-label="${t('缩略图导航')}" hidden><div></div></div>
    <div class="er-peek" role="tooltip" hidden><span></span></div>
    <input class="er-track" type="range" min="1" aria-label="${t('阅读进度')}">
    <div class="er-bar">
      <div class="er-nav">
        ${button('prev', '上一页')}
        <label class="er-number">
          <input type="text" aria-label="${t('跳到页码 (G)')}" inputmode="numeric" maxlength="5" autocomplete="off">
          <span class="er-total"></span>
        </label>
        ${button('next', '下一页')}
      </div>
      ${button('auto', '自动翻屏 (A)')}
      <span class="er-line"></span><span class="er-info"></span>
      ${button('minus', '缩小 (-)')}
      ${button('reset', '恢复适应 (0)', '100%')}
      ${button('plus', '放大 (+)')}
      <span class="er-line"></span>
      ${button('width', '适应宽度 (W)')}
      ${button('contain', '适应窗口')}
      ${button('actual', '实际大小', '1:1')}
    </div>
  </div>
  <div class="er-panel er-bookmarks" hidden>
    <b>${t('本书书签')}</b>
    <div></div>
  </div>
  <div class="er-panel er-options" hidden>
    <b>${t('阅读设置')}</b>
    <div class="er-row">${t('画布')} ${segment(papers)}</div>
    <label class="er-row">${t('从右向左翻页')}<input type="checkbox" data-r="rtl"></label>
    <label class="er-row">${t('双页时封面单独显示')}<input type="checkbox" data-r="soloCover"></label>
    <label class="er-row">${t('亮度 (%)')}<input type="range" min="40" max="100" data-r="brightness"><output></output></label>
    <label class="er-row">${t('翻屏间隔 (秒)')}<input type="range" min="3" max="45" data-r="readSeconds"><output></output></label>
    <label class="er-row">${t('条漫间距')}<input type="range" min="0" max="32" data-r="gap"><output></output></label>
    <label class="er-row">${t('预读页数')}<input type="range" min="0" max="30" data-r="preload"><output></output></label>
    <div class="er-keys">
      <div><span>${t('翻页')}</span><span>${t('滚轮 / ← → / 两侧')}</span></div>
      <div><span>${t('底栏缩略图')}</span><span>T</span></div>
      <div><span>${t('显示或隐藏工具栏')}</span><span>${t('F / 点击中间')}</span></div>
      <div><span>${t('缩放与移动')}</span><span>${t('Ctrl + 滚轮 / 拖动')}</span></div>
      <div><span>${t('跳页 · 书签')}</span><span>G · B</span></div>
      <div><span>${t('自动翻屏 / 暂停')}</span><span>A</span></div>
      <div><span>${t('无边框 · 返回')}</span><span>F10 · Backspace</span></div>
    </div>
  </div>
  <div role="status" class="er-flash" hidden></div>`;

// 封面单独显示时跨页从 2 开始；跳到右半幅时仍保留所选页的进度与书签。
function spread(page, pages, { layout, soloCover }) {
  if (layout !== 'double' || (page === 1 && soloCover)) return [page];
  const first = page - ((page - (soloCover ? 2 : 1)) % 2);
  return first < pages ? [first, first + 1] : [first];
}

const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const estimate = { w: 1000, h: 1420 };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// 轨道浮标和底栏共用一小组缩略图。页码同步跟手，停留后才请求图片；
// 两个入口只调用 preview，绝不为快速扫过的页码触发大图下载。
function thumbnailRail({ find, on, active, pages, opt, slider, getThumbnail }) {
  const film = find('.er-film'),
    row = film.firstElementChild,
    peek = find('.er-peek');
  const cells = new Map(),
    requests = new Map(),
    urls = new Map();
  let current,
    hover,
    timer,
    frame,
    disposed = false;
  const position = (n) => (opt.rtl ? pages - n : n - 1);
  function paint(node, n) {
    if (node.querySelector('img') || !urls.get(n)) return;
    const img = new Image();
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    img.src = urls.get(n);
    img.onerror = () => img.remove();
    node.prepend(img);
  }
  function visible() {
    const list = [...cells.keys()].sort((a, b) => Math.abs(a - current) - Math.abs(b - current));
    if (hover) list.unshift(hover);
    return new Set(list);
  }
  function pump() {
    if (!active() || !getThumbnail || disposed) return;
    const wanted = visible();
    // 只要浮标或底栏仍需某页，另一入口离开就不取消该请求。
    for (const [n, ctl] of requests)
      if (!wanted.has(n)) {
        ctl.abort();
        requests.delete(n);
      }
    for (const n of wanted) {
      if (requests.size >= 3) break;
      if (requests.has(n) || urls.has(n)) continue;
      const ctl = new AbortController();
      requests.set(n, ctl);
      (async () => {
        let blob;
        try {
          blob = await getThumbnail(n, { signal: ctl.signal });
        } catch {
          /* 没有可用缩略图时仍能读页码和直接跳转。 */
        }
        if (ctl.signal.aborted || disposed) return;
        requests.delete(n);
        urls.set(n, blob ? URL.createObjectURL(blob) : null);
        if (hover === n) paint(peek, n);
        if (cells.has(n)) paint(cells.get(n), n);
        for (const [key, url] of urls) {
          if (urls.size <= 64) break;
          if (cells.has(key) || key === hover) continue;
          if (url) URL.revokeObjectURL(url);
          urls.delete(key);
        }
        if (!timer) pump();
      })();
    }
  }
  function queue(delay) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      pump();
    }, delay);
  }
  function clearPeek() {
    if (!hover) return;
    hover = 0;
    peek.hidden = true;
    peek.querySelector('img')?.remove();
    queue(0);
  }
  function inspect(e) {
    const r = slider.getBoundingClientRect();
    // range 的两端是滑块的中心，减去两侧各半个滑块宽度才与实际落点一致。
    const f = clamp((e.clientX - r.left - 6) / Math.max(1, r.width - 12), 0, 1);
    const n = Math.round((opt.rtl ? 1 - f : f) * (pages - 1)) + 1;
    if (n !== hover) {
      hover = n;
      peek.querySelector('img')?.remove();
      peek.lastElementChild.textContent = `${n} / ${pages}`;
      peek.hidden = false;
      paint(peek, n);
      queue(55);
    }
    const bounds = slider.parentElement.getBoundingClientRect();
    const margin = peek.offsetWidth / 2 + 6;
    peek.style.left = clamp(e.clientX - bounds.left, margin, bounds.width - margin) + 'px';
  }
  on(slider, 'pointermove', inspect);
  on(slider, 'pointerenter', inspect);
  on(slider, 'pointerleave', clearPeek);
  on(slider, 'pointercancel', clearPeek);
  on(slider, 'pointerup', (e) => {
    if (e.pointerType !== 'mouse') clearPeek();
  });

  // 一万页也只给视口及前后各一格创建按钮。实际滚动坐标统一从左算，
  // RTL 只镜像逻辑页号，不依赖各引擎对负 scrollLeft 的不同处理。
  function render(center = false) {
    const w = film.clientWidth,
      pitch = parseFloat(getComputedStyle(film).getPropertyValue('--er-pitch'));
    row.style.width = pages * pitch + 'px';
    if (center && w) film.scrollLeft = (position(current) + 0.5) * pitch - w / 2;
    const start = Math.max(0, Math.floor(film.scrollLeft / pitch) - 1);
    const end = w ? Math.min(pages, Math.ceil((film.scrollLeft + w) / pitch) + 1) : 0;
    for (const [n, node] of cells)
      if (position(n) < start || position(n) >= end) {
        cells.delete(n);
        node.remove();
      }
    for (let i = start; i < end; i++) {
      const n = opt.rtl ? pages - i : i + 1;
      let node = cells.get(n);
      if (!node) {
        node = document.createElement('button');
        node.type = 'button';
        node.dataset.jump = n;
        node.title = t('第 {0} 页', n);
        node.setAttribute('aria-label', node.title);
        const caption = document.createElement('span');
        caption.textContent = n;
        node.append(caption);
        cells.set(n, node);
        row.append(node);
        paint(node, n);
      }
      node.style.left = i * pitch + 'px';
      if (n === current) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    }
    queue(w ? 60 : 0);
  }
  on(
    film,
    'wheel',
    (e) => {
      if (e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? film.clientWidth : 1);
      film.scrollLeft += opt.rtl ? -delta : delta;
    },
    { passive: false }
  );
  on(
    film,
    'scroll',
    () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = null;
          render();
        });
    },
    { passive: true }
  );
  const observer = new ResizeObserver(() => render(true));
  observer.observe(film);
  return {
    follow(n, force = false) {
      const changed = current !== n || film.hidden !== !opt.thumbStrip;
      current = n;
      film.hidden = !opt.thumbStrip;
      if (changed || force) render(true);
    },
    clearPeek,
    activity() {
      if (active()) return queue(0);
      clearPeek();
      for (const ctl of requests.values()) ctl.abort();
      requests.clear();
    },
    destroy() {
      disposed = true;
      observer.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      for (const ctl of requests.values()) ctl.abort();
      for (const url of urls.values()) if (url) URL.revokeObjectURL(url);
    },
  };
}

/**
 * 接管独立的 root 容器，返回释放函数。调用方应在关闭、改读另一册前调用它。
 * load(page, {signal, retry, prefetch, priority, onProgress}) 返回 Promise<Blob>，负责站点与磁盘缓存。
 * stage(page, {signal, priority, onProgress}) 可选，远距预读仅落盘；未提供时仍使用 load。
 * preview(page, {signal}) 单独获取对应页的缩略图，不能用整页加载作为回退。
 * 这里负责取消、显示窗口、解码时机。saveSettings 只接收变化的字段。
 * progress / native 接收实际页码；toggleBookmark 返回操作后是否仍有书签。
 */
export function openReader({
  root,
  collapsed,
  setBars,
  fullscreen,
  title,
  pages,
  start,
  load,
  stage: stageFile,
  preview: getThumbnail,
  settings,
  saveSettings,
  progress,
  bookmarks,
  toggleBookmark,
  native,
  close,
}) {
  const opt = {
    layout: 'single',
    rtl: false,
    soloCover: true,
    fit: 'contain',
    paper: 'dark',
    gap: 0,
    preload: 5,
    thumbStrip: false,
    readSeconds: 8,
    brightness: 100,
    ...settings,
  };
  opt.preload = clamp(Math.round(opt.preload), 0, 30);
  const sliders = ['brightness', 'readSeconds', 'gap', 'preload'];
  const marked = new Set(bookmarks);
  const lifetime = new AbortController();
  const on = (el, name, fn, opts = {}) => el.addEventListener(name, fn, { ...opts, signal: lifetime.signal });
  const view = document.createElement('div');
  view.className = 'er-reader';
  view.lang = locale();
  view.innerHTML = controls(); // 模板只包含本文件内的常量；画廊标题和错误一律用 textContent。
  root.replaceChildren(view);
  const find = (selector) => view.querySelector(selector);
  const ctl = Object.fromEntries([...view.querySelectorAll('[data-r]')].map((el) => [el.dataset.r, el]));
  const screen = find('.er-screen'),
    stage = find('.er-stage'),
    slider = find('.er-track');
  const field = find('.er-number input'),
    options = find('.er-options'),
    marks = find('.er-bookmarks');
  const flash = find('.er-flash'),
    info = find('.er-info');
  if (fullscreen) ctl.focus.before(fullscreen);
  find('.er-title').textContent = find('.er-title').title = title;
  find('.er-total').textContent = ' / ' + pages;
  field.style.width = `${Math.max(2, String(pages).length) + 0.7}ch`;
  slider.max = String(pages);
  slider.disabled = pages === 1;

  let page = clamp(Math.round(start) || 1, 1, pages),
    lastPage,
    scrubbing = false;
  let zoom = 1,
    targetZoom = 1;
  let frame,
    zoomFrame,
    barMotion,
    flashTimer,
    prefetchTimer,
    autoTimer,
    auto = false;
  const strip = () => opt.layout === 'strip';
  const active = () => !document.hidden && window.asako?.active !== false && !lifetime.signal.aborted;
  const focus = () => screen.focus({ preventScroll: true });
  function say(message) {
    clearTimeout(flashTimer);
    flash.textContent = message;
    flash.hidden = false;
    flashTimer = setTimeout(() => (flash.hidden = true), 1300);
  }

  const rail = thumbnailRail({ find, on, active, pages, opt, slider, getThumbnail });
  // 尺寸是长期可复用的少量数字。图片的三个生命周期相互独立：
  // 磁盘预读最多 30 页，压缩图按字节裁剪，离屏热图按实际像素裁剪。
  const sizes = new Map(),
    cache = new Map();
  const size = (n) => sizes.get(n) || estimate;
  const MiB = 1024 * 1024;
  function freeImage(record) {
    clearTimeout(record.watchdog);
    if (bridge?.contains(record.image)) clearBridge();
    record.image?.removeAttribute('src');
    if (record.url) URL.revokeObjectURL(record.url);
    record.image = record.url = record.drawn = null;
    record.decoded = false;
  }
  function unmount(record) {
    record.node?.remove();
    record.node = null;
    freeImage(record);
    if (!record.error && record.blob) record.phase = 'reading';
  }
  function discard(n) {
    const record = cache.get(n);
    if (!record) return;
    cache.delete(n);
    clearTimeout(record.stall);
    record.controller.abort();
    unmount(record);
  }

  // 当前组独占页码、交互和进度。相邻翻页时，借用热池里刚显示的图遮住短暂的
  // 读取/解码空隙，避免每翻一页都闪一次整屏底色。沿用加载框本来的 100ms
  // 防闪期；连翻不续期，首张新图、出错或原图被淘汰都立刻交还画面。
  let target = [],
    epoch = 0,
    prefetchReady = false;
  let direction = 0,
    lastTurn = -Infinity,
    entrance,
    bridge,
    bridgeTimer;
  const turnDuration = 110;
  const sameGroup = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);
  function clearBridge() {
    if (!bridge) return;
    clearTimeout(bridgeTimer);
    bridge.remove();
    bridge.replaceChildren();
    bridge = null;
  }
  function bridgeTurn(next) {
    if (next.some((n) => cache.get(n)?.decoded)) return clearBridge();
    if (bridge || !target.length || !target.every((n) => cache.get(n)?.drawn)) return;
    bridge = document.createElement('div');
    bridge.className = 'er-bridge';
    bridge.setAttribute('aria-hidden', 'true');
    const left = screen.scrollLeft,
      top = screen.scrollTop;
    for (const n of target) {
      // 只移节点，不截图、不复制位图，URL 仍由原记录管理。回翻时 reveal
      // 会把同一个 img 直接移回画布。坐标要在新画布重置滚动位置之前读取。
      const rec = cache.get(n);
      const { node, drawn } = rec;
      node.removeAttribute('data-page');
      node.style.transform = `translate(${drawn.x - left}px, ${drawn.y - top}px)`;
      bridge.append(node);
      rec.node = rec.drawn = null;
    }
    screen.after(bridge);
    bridgeTimer = setTimeout(clearBridge, 100);
  }
  function commit() {
    if (!bridge && !direction) return;
    if (!target.some((n) => cache.get(n)?.decoded || cache.get(n)?.error)) return;
    clearBridge();
    // 双页中只有一侧先到时也要马上显示；不让后到的一侧再挪动正在读的那一侧。
    if (direction && !strip() && !reduced() && target.every((n) => cache.get(n).decoded)) {
      const dx = direction * (opt.rtl ? -6 : 6);
      entrance = stage.animate(
        [{ transform: `translateX(${dx}px)` }, { transform: 'none' }],
        { duration: turnDuration, easing: 'cubic-bezier(.2,.75,.3,1)' }
      );
    }
    direction = 0;
  }

  // 同页的预读允许原地晋升甚至跨过多轮 epoch；只有被新一轮明确认领的记录才
  // 有权写它的节点。离开窗口、单页重试、换图后的迟到回调都不能碰新图。
  function owns(n, record) {
    return (
      cache.get(n) === record &&
      !record.controller.signal.aborted &&
      (!record.node || (record.epoch === epoch && target.includes(n)))
    );
  }
  let quotaUntil = 0;
  function fail(n, record, message, limited = false) {
    clearTimeout(record.stall);
    // 失败卡片无需持有坏图。看门狗先撤销位图和 URL，再展示可点击的重试入口。
    freeImage(record);
    record.blob = null;
    record.pending = false;
    record.phase = 'error';
    if (limited) quotaUntil = performance.now() + 60000;
    if (record.prefetch) {
      // 普通故障只给这一页冷却，不封锁整个预读窗口。主动翻到时不受冷却限制。
      record.skipUntil = performance.now() + 15000;
    } else {
      record.error = message;
      if (record.node) {
        paint(n, record);
        commit();
      }
    }
    record.controller.abort();
    schedule();
  }
  function request(n, { prefetch = false, retry = false, disk = false, queued = false } = {}) {
    const controller = new AbortController();
    const record = { controller, prefetch, epoch };
    cache.set(n, record);
    const priority = () => (record.prefetch ? 3 : 0);
    function arm() {
      clearTimeout(record.stall);
      record.stall = setTimeout(() => {
        if (owns(n, record)) fail(n, record, t('已等待 60 秒，没有收到新数据。请检查连接后重试。'));
      }, 60000);
    }
    async function fetchImage(stageOnly) {
      // 在途 stage 升为 load 时保留相同 signal 和动态优先级。load 会加入原下载，
      // 从此仅它能结束等待；较早的 stage 完成/失败不能清掉新读取的看门狗。
      record.stageOnly = stageOnly;
      record.pending = true;
      record.phase = 'receiving';
      const current = () => owns(n, record) && record.stageOnly === stageOnly && record.pending;
      const onProgress = (data) => {
        if (!current()) return;
        if (data.received > (record.flow?.received || 0)) arm();
        record.flow = data;
        record.phase = data.total > 0 && data.received >= data.total ? 'reading' : 'receiving';
        if (record.node) showFlow(record);
      };
      arm();
      try {
        const opts = { signal: controller.signal, priority, onProgress };
        const result = stageOnly
          ? await stageFile(n, opts)
          : await load(n, { ...opts, retry, prefetch: record.prefetch });
        if (!current()) return;
        if (stageOnly && result === false) return fail(n, record, t('未能读取图片'));
        if (stageOnly) record.staged = true;
        else {
          if (!result) throw Error(t('未能读取图片'));
          record.blob = result;
          record.phase = 'reading';
        }
        clearTimeout(record.stall);
        record.pending = false;
        // 分页只有当前组需要显示，拿到字节即可解码，不必多等一帧。
        // 条漫仍统一排版，以便同帧多页完成时补齐排队请求。
        if (record.node && !strip() && active()) paint(n, record);
        else schedule();
      } catch (error) {
        if (!current()) return;
        if (!active()) return discard(n);
        const message = /timeout|timed out/i.test(error?.message)
          ? t('图片加载超时，请重试。')
          : error?.message || t('未能读取图片');
        const limited =
          [429, 509].includes(Number(error?.status ?? error?.code)) ||
          /\b(?:429|509)\b|quota[_ ](?:exhausted|reached)|too many requests|访问过于频繁|图片(?:配额|额度)已用完|(?:リクエスト回数|閲覧上限).*達し/i.test(
            message
          );
        fail(n, record, message, limited);
      }
    }
    if (disk) record.read = () => fetchImage(false);
    // 缩小条漫可能同时看到很多页。先为排队页建槽，但仍只允许两个前台请求并行。
    if (queued) {
      record.phase = 'queued';
      record.start = () => {
        record.start = null;
        fetchImage(false);
        showFlow(record);
      };
    } else fetchImage(disk);
    return record;
  }
  function promote(record) {
    if (!record.prefetch) return;
    record.prefetch = false;
    // 单纯改变闭包返回值不足以重新排序。即使没有第二个订阅，也要立刻抢占前台预留槽。
    if (record.pending) window.dispatchEvent(new Event('shiori:priority'));
    if (record.stageOnly && record.pending) record.read();
  }

  function showFlow(record) {
    const status = record.node.querySelector('.er-loading');
    if (!status) return;
    const { received, total, speed } = record.flow || {};
    const meter = status.querySelector('progress');
    const pct = status.querySelector('strong');
    const reading = record.phase === 'reading',
      decoding = record.phase === 'decoding';
    const known = !decoding && total > 0;
    status.dataset.phase = record.phase;
    status.classList.toggle('er-indeterminate', !known);
    const mb = (bytes) => (bytes / MiB).toFixed(2);
    let line = received == null ? t('正在连接…') : t('已收 {0} MB', mb(received));
    if (known) {
      meter.value = clamp(received / total, 0, 1);
      status.style.setProperty('--er-offset', 100 * (1 - meter.value));
      pct.textContent = Math.floor(meter.value * 100) + '%';
      line = `${mb(received)} / ${mb(total)} MB`;
    } else {
      meter.removeAttribute('value');
      pct.textContent = '';
    }
    const rate =
      Number.isFinite(speed) && speed >= 0
        ? speed >= MiB
          ? ` · ${mb(speed)} MB/s`
          : ` · ${(speed / 1024).toFixed(1)} KB/s`
        : '';
    // 窄槽优先在速率前换行，不把数字和 MB 单位断在两行。
    const caption = status.querySelector('small');
    caption.firstElementChild.textContent = decoding ? t('正在解码…') : reading ? t('正在读取…') : line;
    caption.lastElementChild.textContent = decoding || reading ? '' : rate;
    // 微胶囊只显示一个短值；完整字节和速率仍留在普通槽中。
    status.querySelector('.er-brief').textContent = known
      ? pct.textContent
      : !decoding && !reading && received != null ? mb(received) + ' MB' : t('加载中');
    // 仅真正在传输的页可跳过防闪期；已经出现的 HUD 进入解码时不要重新淡入。
    const reporting = record.phase === 'receiving' && received != null;
    status.classList.toggle('er-report', reporting);
    if (reporting) status.style.setProperty('--er-entrance', 'none');
  }
  function mount(n, record) {
    const node = document.createElement('div');
    node.className = 'er-page';
    node.dataset.page = n;
    record.node = node;
    if (record.decoded) reveal(record);
    else if (!record.error) {
      const loading = t('正在加载第 {0} 页', n);
      // 页码与进度各占一行，缩小时一起居中。原生 progress 始终保留页号和读屏语义。
      node.innerHTML =
        `<span class="er-page-num" aria-hidden="true">${n}</span>` +
        `<div class="er-loading" role="status"><div>${loading}</div>` +
        '<span class="er-ring"><svg viewBox="0 0 48 48" aria-hidden="true">' +
        '<circle cx="24" cy="24" r="21"/><circle class="er-arc" cx="24" cy="24" r="21" pathLength="100"/>' +
        '</svg><strong></strong></span>' +
        `<progress aria-label="${loading}" max="1"></progress><small><span></span><span></span></small>` +
        '<span class="er-brief" aria-hidden="true"></span></div>';
      showFlow(record);
    }
    stage.append(node);
  }
  function reveal(record) {
    record.node.classList.add('er-ready');
    record.node.replaceChildren(record.image);
  }
  function paint(n, record) {
    const { node, error, blob } = record;
    if (error) {
      if (!node || node.classList.contains('er-error')) return;
      node.classList.add('er-error');
      node.innerHTML = `<div role="alert">${t('第 {0} 页暂时无法显示', n)}<p></p>${button('retry', '重试', icon('retry') + t('重试'))}</div>`;
      node.querySelector('p').textContent = error;
    } else if (blob && !record.url) {
      const img = (record.image = new Image());
      img.alt = t('第 {0} 页', n);
      img.draggable = false;
      img.decoding = 'async';
      img.src = record.url = URL.createObjectURL(blob);
      record.phase = 'decoding';
      if (node) showFlow(record);
      // decode 没有 AbortSignal；20 秒仍未完成就让出重试入口。必须同时核验图片
      // 身份和当前记录，尤其是同页先卸载、再从压缩缓存重新解码的情况。
      const current = () => owns(n, record) && record.image === img;
      record.watchdog = setTimeout(() => {
        if (current()) fail(n, record, t('解码超时，请重试。'));
      }, 20000);
      img.decode().then(
        () => {
          if (!current()) return;
          clearTimeout(record.watchdog);
          sizes.set(n, { w: img.naturalWidth, h: img.naturalHeight });
          record.decoded = true;
          record.phase = 'ready';
          record.flow = null;
          if (record.node) reveal(record);
          if (strip() && boxes.has(n)) scheduleLayout();
          else if (record.node) arrange(anchor(width / 2, 0));
          else schedule(); // 预热图解码后才能按真实像素核算离屏预算。
        },
        () => {
          if (current()) fail(n, record, t('图片损坏或格式不支持，请重新加载。'));
        }
      );
    }
  }
  function place(rec, box) {
    if (rec.drawn === box) return;
    let { x, y, w, h } = box;
    if (rec.decoded) rec.drawn = box;
    else {
      // 状态框始终在可见区。按实际宽高裁剪会让放大的长图提示跑到屏幕外。
      const left = screen.scrollLeft,
        top = screen.scrollTop;
      const right = Math.min(left + width, x + w),
        bottom = Math.min(top + height, y + h);
      x = Math.max(left, x);
      y = Math.max(top, y);
      w = Math.max(0, right - x);
      h = Math.max(0, bottom - y);
      if (!strip()) {
        const cols = spread(page, pages, opt).length;
        w = width / cols;
        h = height;
        x = left + [...boxes.keys()].indexOf(+rec.node.dataset.page) * w;
        y = top;
      }
    }
    const style = rec.node.style;
    style.width = w + 'px';
    style.height = h + 'px';
    style.transform = `translate(${x}px, ${y}px)`;
  }

  // 前一组、后一组、再前一组依次分配离屏预算，不依赖 Map 插入顺序。
  // 关闭预读仍可回看已读页。未知尺寸只允许紧邻预读试解一次，取得尺寸后重新裁剪。
  function hotPages(first, last, group) {
    const hot = new Set();
    let budget = 24_000_000;
    function reserve(n) {
      const d = sizes.get(n);
      const pixels = d ? d.w * d.h : 0;
      if (pixels > 8_000_000 || pixels > budget) return;
      if (cache.get(n)?.decoded) budget -= pixels;
      hot.add(n);
    }
    for (let i = 1; i <= group; i++) reserve(first - i);
    for (let i = 1; i <= group; i++) reserve(last + i);
    for (let i = group + 1; i <= 2 * group; i++) reserve(first - i);
    return hot;
  }
  function populate(numbers) {
    const first = numbers[0],
      last = numbers.at(-1);
    const changed = !sameGroup(target, numbers);
    // 同一帧可能有多次滚轮/按键输入。页码立即更新，未命中的大图只在下次
    // 绘制时请求最终一组。初次打开、回翻热图和在途预读的提级都不等待。
    const deferLoad = changed && target.length > 0 && !strip();
    if (changed) {
      ++epoch;
      target = numbers;
      prefetchReady = false;
      clearTimeout(prefetchTimer);
      prefetchTimer = setTimeout(() => {
        prefetchReady = true;
        schedule();
      }, 160);
    }
    const group = opt.layout === 'double' ? 2 : 1;
    const hot = hotPages(first, last, group);
    let pending = 0,
      visiblePending = 0,
      retained = 0;
    for (const [n, rec] of cache) {
      if (n < first || n > last) {
        if (
          n < first - 2 * group ||
          (n > last + opt.preload && !(hot.has(n) && rec.decoded)) ||
          rec.error ||
          rec.start ||
          (rec.pending && (rec.node || n < first))
        ) {
          discard(n);
          continue;
        }
        // 只拆页槽，图片和 URL 仍由原记录独占；回来时 mount 同步挂回同一张图。
        const near = n > last && hot.has(n);
        if (rec.decoded && hot.has(n)) {
          rec.node?.remove();
          rec.node = rec.drawn = null;
        } else if (rec.node || (rec.url && !near)) unmount(rec);
        if (!near && rec.blob && !rec.url && retained + rec.blob.size > 40 * MiB) {
          rec.blob = null;
          rec.staged = true;
        }
        retained += rec.blob?.size || 0;
      }
      if (rec.pending) {
        pending++;
        if (n >= first && n <= last) visiblePending++;
      }
    }
    for (const n of numbers) {
      let rec = cache.get(n);
      if (rec?.skipUntil || rec?.staged) {
        discard(n);
        rec = null;
      }
      // 可见页不排在预读之后。新组认领原记录后再提级，保留在途解码及其看门狗。
      if (!rec || (rec.start && visiblePending < 2)) {
        if (!rec) {
          rec = request(n, { queued: deferLoad || visiblePending >= 2 });
          if (deferLoad) schedule();
        } else {
          rec.epoch = epoch;
          rec.start();
        }
        if (rec.pending) {
          visiblePending++;
          pending++;
        }
      }
      rec.epoch = epoch;
      promote(rec);
      if (!rec.node) mount(n, rec);
      place(rec, boxes.get(n));
      paint(n, rec);
    }
    commit();
    if (performance.now() < quotaUntil || numbers.some((n) => !cache.get(n)?.decoded)) return;
    // 距离决定阶段而不是份数：下一组保留可直接挂载的图片，更远处只占磁盘。
    // 不提供 stage 的独立阅读器仍按原来的 30 页窗口加载压缩 Blob。
    const slots = opt.preload >= 4 && !opt.original ? 2 : 1;
    for (let n = last + 1; n <= Math.min(last + opt.preload, pages); n++) {
      const near = hot.has(n);
      let rec = cache.get(n);
      // 160ms 停留期限制的是新预读。已经在下载或落盘的下一组可提前接手，
      // 快翻时也能赶在下一次输入前解码；不扩大预读窗口或并发数。
      if (!prefetchReady && !(near && (rec?.stageOnly || rec?.blob))) continue;
      if (rec?.skipUntil > performance.now()) continue;
      if (rec?.skipUntil || (rec?.staged && near && stageFile && pending < slots)) {
        discard(n);
        rec = null;
      }
      if (!rec && pending < slots) {
        rec = request(n, { prefetch: true, disk: !!stageFile && !near });
        pending++;
      }
      if (near && rec?.stageOnly && rec.pending) rec.read();
      // 超预算的图只保留压缩数据，避免被下一轮预读反复解码。
      if (near && rec?.blob) {
        rec.prefetch = true;
        paint(n, rec);
      }
    }
  }

  // 画布坐标始终是 CSS 像素。条漫只排出视口附近的一段，接近边缘时重定位。
  // 这也绕开了超长内容 + 放大时浏览器对单元素高度的限制。
  let boxes = new Map(),
    width = 0,
    height = 0,
    extentW = 0,
    extentH = 0,
    scale = 1;
  function anchor(dx = width / 2, dy = height / 2) {
    if (!boxes.size) return;
    const x = screen.scrollLeft + dx,
      y = screen.scrollTop + dy;
    let fallback;
    for (const [n, b] of boxes) {
      fallback = { n, u: (x - b.x) / b.w, v: (y - b.y) / b.h, dx, dy };
      if (strip() ? y < b.y + b.h + opt.gap : x < b.x + b.w) break;
    }
    return fallback;
  }
  function pagedLayout() {
    const range = spread(page, pages, opt);
    if (opt.rtl) range.reverse();
    // 另一页还没准备好时，用已知页镜像出等宽空位，避免横图把重试卡压住。
    // 两页齐备后再按各自真实像素拼接，不强迫不同尺寸的图片等宽。
    const available = range.find((n) => cache.get(n)?.decoded);
    const dimension = (n) => size(available && !cache.get(n)?.decoded ? available : n);
    const w = range.reduce((s, n) => s + dimension(n).w, 0);
    const h = Math.max(...range.map((n) => dimension(n).h));
    scale =
      zoom *
      (opt.fit === 'actual'
        ? 1 / devicePixelRatio
        : opt.fit === 'width'
          ? width / w
          : Math.min(width / w, height / h));
    extentW = Math.max(width, w * scale);
    extentH = Math.max(height, h * scale);
    let x = (extentW - w * scale) / 2;
    for (const n of range) {
      const bw = dimension(n).w * scale,
        bh = dimension(n).h * scale;
      boxes.set(n, { x, y: (extentH - bh) / 2, w: bw, h: bh });
      x += bw;
    }
  }
  function stripLayout(center) {
    const w = Math.min(1100, width) * zoom;
    extentW = Math.max(width, w);
    const x = (extentW - w) / 2;
    const scaled = (n) => (size(n).h * w) / size(n).w;
    let first = center,
      last = center,
      before = 0,
      after = 0;
    while (first > 1 && before < height * 6) before += scaled(--first) + opt.gap;
    while (last < pages && after < height * 6) after += scaled(++last) + opt.gap;
    let y = 0;
    for (let n = first; n <= last; n++) {
      const h = scaled(n);
      boxes.set(n, { x, y, w, h });
      y += h + opt.gap;
    }
    extentH = Math.max(height, y - opt.gap);
    scale = zoom;
  }
  function arrange(a) {
    layoutDirty = false;
    width = screen.clientWidth;
    height = screen.clientHeight;
    if (!width || !height) return;
    boxes = new Map();
    if (strip()) stripLayout(a?.n ?? page);
    else pagedLayout();
    stage.style.width = extentW + 'px';
    stage.style.height = extentH + 'px';
    screen.classList.toggle('er-pan', extentW > width + 1 || extentH > height + 1);
    const b = a && boxes.get(a.n);
    if (b) {
      screen.scrollTo(b.x + b.w * a.u - a.dx, b.y + b.h * a.v - a.dy);
    } else {
      screen.scrollTo(
        strip() ? (extentW - width) / 2 : opt.rtl ? extentW - width : 0,
        strip() ? boxes.get(page).y : 0
      );
    }
    update();
  }
  // 一帧内多张条漫解码完成、窗口或工具栏改变大小时只重新排一次。锚点在执行
  // 前才读取，保留这一帧刚滚过的距离。宽高比回填固定顶部像素，resize 仍按比例。
  let layoutDirty = false;
  function scheduleLayout() {
    layoutDirty = true;
    schedule();
  }
  function schedule() {
    if (!frame && !lifetime.signal.aborted)
      frame = requestAnimationFrame(() => {
        frame = null;
        if (!layoutDirty) return update();
        const a = anchor(width / 2, 0);
        if (a) {
          a.dx = screen.clientWidth / 2;
          if (strip()) {
            const old = boxes.get(a.n),
              actual = size(a.n);
            a.v *= old.h / ((old.w * actual.h) / actual.w);
          }
        }
        arrange(a);
      });
  }
  function update() {
    if (!boxes.size || !active()) return;
    if (strip()) {
      const top = screen.scrollTop,
        end = top + height;
      const shown = [];
      for (const [n, b] of boxes) {
        if (b.y < end - 0.5 && b.y + b.h > top + 0.5) shown.push(n);
      }
      if (!shown.length) return;
      if ((top < height && !boxes.has(1)) || (end + height > extentH && !boxes.has(pages))) {
        arrange(anchor(width / 2, 0));
        return;
      }
      page = shown[0];
      if (shown.length > 1) {
        const b = boxes.get(page);
        if (b.y + b.h - top < Math.min(100, height / 6, b.h / 2)) page++;
        if (end >= extentH - 1 && top > 0) page = pages;
      }
      populate(shown);
    } else {
      populate(spread(page, pages, opt));
    }
    if (lastPage !== page || barLayout !== boxes) updateBar();
    if (auto) planAuto();
  }

  // 拖动进度条只预览数字，释放时才跳页。翻页与书签操作共用同一份真实页码。
  function preview(n) {
    if (document.activeElement !== field) field.value = String(n);
    slider.value = String(n);
    slider.setAttribute('aria-valuetext', t('第 {0} 页，共 {1} 页', n, pages));
    slider.style.setProperty('--er-percent', ((n - 1) / Math.max(1, pages - 1)) * 100 + '%');
  }
  const press = (id, state) => ctl[id].setAttribute('aria-pressed', String(state));
  let barLayout;
  function updateBar() {
    barLayout = boxes;
    const range = spread(page, pages, opt);
    if (!scrubbing) preview(page);
    const d = sizes.get(page);
    const pair = range.length > 1 ? t('{0}–{1} 页', range[0], range[1]) + '   ' : '';
    info.textContent = pair + (d ? `${d.w} × ${d.h}` : '');
    ctl.prev.disabled = range[0] <= 1;
    ctl.next.disabled = range.at(-1) >= pages;
    ctl.reset.textContent = Math.round(scale * (strip() ? 1 : devicePixelRatio) * 100) + '%';
    ctl.minus.disabled = targetZoom <= 0.25;
    ctl.plus.disabled = targetZoom >= 8;
    for (const id of ['width', 'contain', 'actual']) press(id, opt.fit === id && zoom === 1);
    press('mark', marked.has(page));
    const label = marked.has(page) ? t('移除书签 (B)') : t('添加书签 (B)');
    ctl.mark.setAttribute('aria-label', label);
    ctl.mark.title = label;
    if (lastPage !== page) {
      lastPage = page;
      rail.follow(page);
      progress(page);
    }
  }
  function apply() {
    view.dataset.paper = opt.paper;
    view.style.setProperty('--er-shade', (100 - opt.brightness) / 100);
    view.classList.toggle('er-strip', strip());
    view.classList.toggle('er-rtl', opt.rtl);
    slider.dir = opt.rtl ? 'rtl' : 'ltr';
    press('thumbStrip', opt.thumbStrip);
    rail.follow(page, true);
    for (const [id] of layouts) press(id, opt.layout === id);
    for (const [id] of papers) press(id, opt.paper === id);
    for (const id of ['rtl', 'soloCover']) ctl[id].checked = opt[id];
    for (const id of sliders) {
      ctl[id].value = String(opt[id]);
      ctl[id].nextElementSibling.value = String(opt[id]);
    }
  }
  function change(patch) {
    Object.assign(opt, patch);
    apply();
    saveSettings(patch);
  }
  function go(n, instant = false, wheel = false) {
    if (!wheel) resetGesture();
    entrance?.cancel();
    barMotion?.cancel();
    const next = clamp(Math.round(n), 1, pages);
    const now = performance.now();
    direction = 0;
    const from = spread(page, pages, opt),
      to = spread(next, pages, opt);
    const adjacent = from.at(-1) + 1 === to[0] || to.at(-1) + 1 === from[0];
    if (!strip() && !instant && adjacent) bridgeTurn(to);
    else clearBridge();
    if (!strip() && from[0] !== to[0]) {
      // 两个动画周期内又翻页，视作连续输入；拖轨和合包同样直接换图。
      if (!instant && now - lastTurn > turnDuration * 2) direction = Math.sign(next - page);
      lastTurn = now;
    }
    page = next;
    resetZoom(strip() ? zoom : 1);
    arrange();
  }
  function turn(direction, steps = 1, wheel = false) {
    const first = spread(page, pages, opt)[0];
    const double = opt.layout === 'double';
    const solo = double && opt.soloCover;
    // 快速合包滚轮只请求最终一组，跨过单独封面时修正首组的步长。
    const target =
      first + direction * steps * (double ? 2 : 1) - (solo && first === 1 && direction > 0 ? 1 : 0);
    const next = spread(clamp(target, 1, pages), pages, opt)[0];
    if (next === first) return say(direction < 0 ? t('已是第一页') : t('已是最后一页'));
    go(next, steps > 1, wheel);
  }
  function mark() {
    const saved = toggleBookmark(page);
    if (saved) marked.add(page);
    else marked.delete(page);
    say(saved ? t('第 {0} 页 · 已添加书签', page) : t('第 {0} 页 · 已移除书签', page));
    updateBar();
  }
  function popup(panel) {
    if (panel) flash.hidden = true;
    for (const [id, node] of [
      ['settings', options],
      ['more', marks],
    ]) {
      node.hidden = node !== panel || !node.hidden;
      ctl[id].setAttribute('aria-expanded', String(!node.hidden));
    }
    if (!marks.hidden) {
      const list = marks.querySelector('div');
      list.textContent = marked.size ? '' : t('点书签图标，记住当前页。');
      for (const n of [...marked].sort((a, b) => a - b)) {
        const btn = document.createElement('button');
        btn.textContent = t('第 {0} 页', n);
        btn.dataset.jump = n;
        if (n === page) btn.setAttribute('aria-current', 'page');
        list.append(btn);
      }
    }
  }
  function hiding(state, sync = true) {
    if (sync && setBars && state !== quiet()) return setBars(state);
    popup();
    rail.clearPeek();
    // 用同一张已显示书页作参照。先记录动画中途的实际位置，再一次性排好
    // 最终画布，只合成位移和等比缩放，避免每帧重排、解码或拉伸文字。
    const resize = width && state !== quiet();
    const a = resize && anchor(width / 2, 0);
    const ref = resize && !reduced() && cache.get(page)?.drawn && cache.get(page).node;
    const before = ref && ref.getBoundingClientRect();
    barMotion?.cancel();
    // 位移动画还在播放时也不可让 Tab 落在离屏按钮上。F / Tab 仍由画布接管。
    find('.er-top').inert = find('.er-bottom').inert = state;
    view.classList.toggle('er-quiet', state);
    if (resize) arrange(a);
    if (before && ref.isConnected) {
      const box = screen.getBoundingClientRect(), after = ref.getBoundingClientRect();
      const k = before.width / after.width;
      const x = before.left - box.left - (after.left - box.left) * k;
      const y = before.top - box.top - (after.top - box.top) * k;
      if (Number.isFinite(k) && (x || y || k !== 1)) {
        barMotion = screen.animate(
          [{ transform: `translate(${x}px, ${y}px) scale(${k})` }, { transform: 'none' }],
          { duration: state ? 170 : 185, easing: getComputedStyle(view).getPropertyValue('--er-ease') }
        );
      }
    }
    focus();
  }

  // 缩放围绕指针保持锚点。每帧按真实时间逼近目标，连滚或直接拖动可以中断。
  function resetZoom(value = 1) {
    cancelAnimationFrame(zoomFrame);
    zoom = targetZoom = value;
  }
  function magnify(factor, dx, dy) {
    resetGesture();
    cancelAnimationFrame(zoomFrame);
    targetZoom = clamp(targetZoom * factor, 0.25, 8);
    const a = anchor(dx, dy);
    let t = performance.now();
    function tick(now) {
      const residual = (targetZoom - zoom) * Math.exp(-Math.max(0, now - t) / 55);
      zoom = reduced() || Math.abs(residual) < 0.002 ? targetZoom : targetZoom - residual;
      t = now;
      arrange(a);
      if (zoom !== targetZoom) zoomFrame = requestAnimationFrame(tick);
    }
    zoomFrame = requestAnimationFrame(tick);
  }
  function reset() {
    resetGesture();
    const a = strip() ? anchor() : null;
    resetZoom();
    arrange(a);
  }
  function layout(id) {
    entrance?.cancel();
    change({ layout: id });
    resetZoom();
    go(page);
  }
  function fit(id) {
    if (strip()) change({ layout: 'single', fit: id });
    else change({ fit: id });
    reset();
  }

  // 自动模式不是常驻定时器：只有可见图都解码完成才倒计时；切后台、出错、
  // 用户接管时立即停。长图按屏推进并保留一点重叠，以免错过页间的文字。
  function setAuto(state) {
    if (state === auto) return;
    auto = state;
    clearTimeout(autoTimer);
    autoTimer = null;
    press('auto', auto);
    ctl.auto.innerHTML = icon(auto ? 'pause' : 'auto');
    ctl.auto.title = auto ? t('暂停自动翻屏 (A)') : t('自动翻屏 (A)');
    ctl.auto.setAttribute('aria-label', ctl.auto.title);
    if (auto) {
      say(t('每 {0} 秒翻屏 · 按 A 暂停', opt.readSeconds));
      planAuto();
    }
  }
  function planAuto() {
    if (!active() || target.some((n) => cache.get(n)?.error)) return setAuto(false);
    if (!target.length || !target.every((n) => cache.get(n)?.decoded)) {
      clearTimeout(autoTimer);
      autoTimer = null;
      return;
    }
    if (autoTimer) return;
    autoTimer = setTimeout(() => {
      autoTimer = null;
      if (!active()) return setAuto(false);
      if (screen.scrollTop + height < extentH - 1) vertical(1, true);
      else if (!strip() && spread(page, pages, opt).at(-1) < pages) turn(1);
      else {
        setAuto(false);
        say(t('已读到最后一页'));
      }
    }, opt.readSeconds * 1000);
  }
  on(view, 'pointerdown', (e) => {
    resetGesture();
    entrance?.cancel();
    if (e.target.closest('button') !== ctl.auto) setAuto(false);
  });

  const actions = {
    back: close,
    native: () => native(page),
    thumbStrip: () => change({ thumbStrip: !opt.thumbStrip }),
    mark,
    more: () => popup(marks),
    auto: () => setAuto(!auto),
    settings: () => popup(options),
    focus: () => hiding(true),
    prev: () => turn(-1),
    next: () => turn(1),
    minus: () => magnify(0.8),
    plus: () => magnify(1.25),
    reset,
    width: () => fit('width'),
    contain: () => fit('contain'),
    actual: () => fit('actual'),
  };
  for (const [id] of layouts) actions[id] = () => layout(id);
  for (const [id] of papers) actions[id] = () => change({ paper: id });
  on(view, 'click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn === fullscreen) return;
    if (btn.dataset.jump) {
      popup();
      go(Number(btn.dataset.jump));
      return focus();
    }
    const id = btn.dataset.r;
    if (id === 'retry') {
      const n = Number(btn.closest('.er-page').dataset.page);
      discard(n);
      request(n, { retry: true });
      update();
      return focus();
    }
    if (btn.closest('.er-panel') || ['settings', 'more'].includes(id)) return actions[id]();
    popup();
    focus();
    actions[id]();
  });
  for (const id of ['rtl', 'soloCover'])
    on(ctl[id], 'change', () => {
      resetGesture();
      change({ [id]: ctl[id].checked });
      if (!strip()) go(page);
    });
  for (const id of sliders) {
    on(ctl[id], 'input', () => {
      ctl[id].nextElementSibling.value = ctl[id].value;
      if (id === 'brightness') view.style.setProperty('--er-shade', (100 - Number(ctl[id].value)) / 100);
    });
    on(ctl[id], 'change', () => {
      const a = anchor();
      change({ [id]: Number(ctl[id].value) });
      if (strip() && id === 'gap') arrange(a);
      else schedule();
    });
  }
  on(slider, 'input', () => {
    scrubbing = true;
    preview(Number(slider.value));
  });
  on(slider, 'change', () => {
    scrubbing = false;
    go(Number(slider.value), true);
    if (slider.matches(':focus-visible') === false) focus();
  });
  on(slider, 'pointercancel', () => {
    scrubbing = false;
    preview(page);
  });
  // 拉回原值松手时，浏览器可能不触发 change，此时也要恢复跟随。
  on(slider, 'pointerup', () => {
    scrubbing = false;
  });
  on(field, 'focus', () => field.select());
  on(field, 'change', () => {
    if (/^\d+$/.test(field.value)) go(Number(field.value));
    field.value = String(page);
  });
  on(field, 'blur', () => (field.value = String(page)));

  const quiet = () => view.classList.contains('er-quiet');
  const flip = (i) => turn(opt.rtl ? -i : i);
  function vertical(sign, screenful) {
    resetGesture();
    if (strip() || (sign > 0 ? screen.scrollTop < extentH - height - 1 : screen.scrollTop > 1)) {
      screen.scrollBy({
        top: sign * (screenful ? height * 0.88 : 75),
        behavior: reduced() ? 'instant' : 'smooth',
      });
    } else turn(sign);
  }
  // 点击栏间空白、收起面板、移除缩略图都会让焦点回到 body。只在本次
  // 阅读期间监听文档，关书时随 lifetime 注销，不用反复抢回 WebView 焦点。
  on(document, 'keydown', (e) => {
    if (!active() || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (!view.contains(e.target) && e.target !== document.body && e.target !== document.documentElement)
      return;
    if (e.key === 'Control') resetGesture();
    if (e.altKey || e.metaKey || e.isComposing || e.target.isContentEditable) return;
    if (e.shiftKey && e.key.toLowerCase() === 'f') return;
    if (!['a', 'f', 'f10'].includes(e.key.toLowerCase())) setAuto(false);
    if (e.target === field) {
      if (e.key === 'Escape') field.value = String(page);
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.stopPropagation();
        focus();
      }
      return;
    }
    if (e.key === 'Escape' || e.key === 'Backspace') {
      e.stopPropagation();
      if (!marks.hidden || !options.hidden) {
        popup();
        focus();
      } else if (quiet()) hiding(false);
      else close();
      e.preventDefault();
      return;
    }
    if (e.key === 'Tab' && quiet()) hiding(false);
    // 方向键在普通按钮上没有默认动作；空格和回车仍用于激活按钮。
    // 编辑页码、调滑块或使用组合键时，不把控件操作误判成翻页。
    if (e.target.closest('input, textarea, select')) return;
    if (e.target.closest('button') && !['ArrowLeft', 'ArrowRight', 'f', 'F'].includes(e.key)) return;
    if (e.ctrlKey && !['+', '=', '-', '0', '1', '2'].includes(e.key)) return;
    if (e.repeat && ['a', 'b', 'f', 't', '?'].includes(e.key.toLowerCase())) return;
    const keys = {
      arrowright: () => flip(1),
      arrowleft: () => flip(-1),
      arrowup: () => vertical(-1),
      arrowdown: () => vertical(1),
      pageup: actions.prev,
      pagedown: actions.next,
      ' ': () => vertical(e.shiftKey ? -1 : 1, true),
      home: () => go(1),
      end: () => go(pages),
      '+': actions.plus,
      '=': actions.plus,
      '-': actions.minus,
      0: e.ctrlKey ? actions.actual : reset,
      1: e.ctrlKey ? actions.width : () => layout('single'),
      2: e.ctrlKey ? actions.contain : () => layout('double'),
      3: () => layout('strip'),
      a: actions.auto,
      b: mark,
      t: actions.thumbStrip,
      w: actions.width,
      g: () => {
        hiding(false);
        field.focus();
      },
      f: () => hiding(!quiet()),
      '?': () => {
        if (quiet()) hiding(false);
        popup(options);
      },
    };
    const action = keys[e.key.toLowerCase()];
    if (typeof action !== 'function') return;
    e.preventDefault();
    action();
  });

  // 对齐 Asako 1.6 的 picture/view.rs 和 motion.rs：
  // 单双页把高精度输入累计成整格，反向立即清尾；长条模式按 50ms 时间常数
  // 追赶累计距离。剩余量是“还要走几像素”，虚拟窗口换原点时不改变它。
  let wheelAt = -Infinity,
    pixels = false,
    wheelSign = 0,
    wheelMode = 0,
    wheelSum = 0,
    motionFrame = 0,
    distance = 0,
    tickAt = 0;
  const samples = [];
  function resetGesture() {
    brake();
    wheelAt = -Infinity;
    wheelSum = wheelSign = 0;
    pixels = false;
  }
  on(window, 'keyup', (e) => {
    if (e.key === 'Control') resetGesture();
  });
  on(window, 'blur', () => {
    resetGesture();
    resetZoom(zoom);
    drag = pinch = null;
    touches.clear();
  });
  function brake() {
    cancelAnimationFrame(motionFrame);
    motionFrame = distance = 0;
    samples.length = 0;
  }
  function glide(now) {
    motionFrame = 0;
    if (!active()) return brake();
    const dt = Math.max(0, now - tickAt);
    const step = reduced() || Math.abs(distance) < 2 ? distance : distance * (1 - Math.exp(-dt / 50));
    if (Math.abs(step) >= 0.5 || Math.abs(distance) < 2) {
      const actual = screen.scrollTop;
      screen.scrollBy(0, step);
      const moved = screen.scrollTop - actual;
      if (moved) tickAt = Math.max(now, tickAt);
      distance -= moved;
      const edge =
        distance > 0
          ? boxes.has(pages) && screen.scrollTop >= extentH - height - 1
          : boxes.has(1) && screen.scrollTop <= 1;
      if (edge || Math.abs(distance) <= 0.5 || (!moved && Math.abs(distance) < 2) || distance * moved < 0)
        distance = 0;
      update();
    }
    if (distance) motionFrame = requestAnimationFrame(glide);
  }
  function roll(count, now) {
    if (distance * count < 0 || (samples.at(-1)?.count || 0) * count < 0) brake();
    while (samples.length && now - samples[0].at > 120) samples.shift();
    const recent = samples.reduce(
      (s, v) => s + (now > v.at ? Math.abs(v.count) * (1 - (now - v.at) / 120) : 0),
      0
    );
    samples.push({ at: now, count });
    const fast = Math.max(0, recent / 0.06 - 6);
    const boost = 1 + (0.6 * fast ** 2) / (fast ** 2 + 400);
    distance += count * clamp(height * 0.145, 96, 132) * boost;
    if (!motionFrame) {
      tickAt = now;
      motionFrame = requestAnimationFrame(glide);
    }
  }
  on(
    screen,
    'wheel',
    (e) => {
      setAuto(false);
      if (!e.deltaY || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const dy = e.deltaY;
      // WebView2 不提供设备类型。手势中已出现细粒度像素流时，即使某次恰好
      // 收到 100/120px，也仍按触控板处理；离散刻度与合包单独计算，不吞整格。
      const now = performance.now();
      if (now - wheelAt > 240 || wheelSign * dy < 0 || wheelMode !== e.deltaMode) resetGesture();
      wheelMode = e.deltaMode;
      wheelAt = now;
      wheelSign = Math.sign(dy);
      const tick = dy % 100 === 0 ? 100 : dy % 120 === 0 ? 120 : 0;
      if (e.deltaMode) pixels = false;
      else if (!tick || e.deltaX) pixels = true;
      const unit = pixels ? 0 : tick;
      const count = e.deltaMode === 1 ? dy / 3 : e.deltaMode === 2 ? dy : dy / (unit || 80);
      if (e.ctrlKey) {
        e.preventDefault();
        const bounds = screen.getBoundingClientRect();
        magnify(2 ** (-clamp(count, -5, 5) / 4.6), e.clientX - bounds.left, e.clientY - bounds.top);
        return;
      }
      if (strip()) {
        if (!e.deltaMode && !unit) {
          brake();
          return;
        }
        e.preventDefault();
        roll(count, now);
        return;
      }
      e.preventDefault();
      wheelSum += count;
      const steps = Math.trunc(wheelSum);
      if (steps) {
        wheelSum -= steps;
        turn(Math.sign(steps), Math.abs(steps), true);
      }
    },
    { passive: false }
  );

  // 滑动和点击共用指针捕获。条漫触屏保留系统惯性；分页时以两指间距做连续缩放。
  let drag, pinch;
  const touches = new Map();
  function fingers() {
    const [a, b] = touches.values(),
      r = screen.getBoundingClientRect();
    return {
      x: (a.clientX + b.clientX) / 2 - r.left,
      y: (a.clientY + b.clientY) / 2 - r.top,
      span: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    };
  }
  on(screen, 'pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    if (!options.hidden || !marks.hidden) {
      popup();
      return focus();
    }
    focus();
    resetZoom(zoom);
    screen.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') touches.set(e.pointerId, e);
    if (touches.size > 1) {
      drag = null;
      const { x, y, span } = fingers();
      pinch = { a: anchor(x, y), zoom, span };
      return;
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY };
  });
  on(screen, 'pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
    if (pinch && touches.size === 2) {
      const { x, y, span } = fingers();
      resetZoom(clamp((pinch.zoom * span) / pinch.span, 0.25, 8));
      arrange({ ...pinch.a, dx: x, dy: y });
    } else if (drag?.id === e.pointerId) {
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 5) drag.moved = true;
      if (!drag.moved || (strip() && e.pointerType === 'touch')) return;
      // 用增量拖动，跨越条漫的虚拟窗口边界时旧的绝对滚动位置已经无效。
      screen.scrollBy(drag.lastX - e.clientX, drag.lastY - e.clientY);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
    }
  });
  function release(e) {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (e.pointerId !== drag?.id) return;
    const last = drag;
    drag = null;
    if (e.type !== 'pointerup') return;
    const dx = e.clientX - last.x,
      dy = e.clientY - last.y;
    if (last.moved || Math.hypot(dx, dy) > 5) {
      if (!strip() && extentW <= width + 1 && Math.abs(dx) > Math.max(45, Math.abs(dy))) {
        flip(dx > 0 ? -1 : 1);
      }
      return;
    }
    const x = (e.clientX - screen.getBoundingClientRect().left) / width;
    if (x < 0.3) flip(-1);
    else if (x > 0.7) flip(1);
    else hiding(!quiet());
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) on(screen, name, release);
  on(screen, 'scroll', schedule, { passive: true });
  function activity() {
    rail.activity();
    if (active()) schedule();
    else {
      resetGesture();
      setAuto(false);
      for (const [n, rec] of cache) if (rec.pending && !target.includes(n)) discard(n);
    }
  }
  on(window, 'asako:active', activity);
  on(document, 'visibilitychange', activity);
  on(root, 'bars', ({ detail }) => hiding(detail, false));
  const observer = new ResizeObserver(() => {
    if (screen.clientWidth === width && screen.clientHeight === height) return;
    scheduleLayout();
  });
  apply();
  hiding(!!collapsed, false);
  arrange();
  observer.observe(screen);
  return () => {
    lifetime.abort();
    ++epoch;
    entrance?.cancel();
    clearBridge();
    brake();
    rail.destroy();
    observer.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(zoomFrame);
    clearTimeout(flashTimer);
    clearTimeout(prefetchTimer);
    clearTimeout(autoTimer);
    for (const n of cache.keys()) discard(n);
    view.remove();
  };
}
