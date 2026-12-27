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
  auto: 'M7 4l12 8-12 8Z',
  pause: 'M8 5v14M16 5v14',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  contain: 'M9 4H4v5m16 0V4h-5M4 15v5h5m6 0h5v-5M8 8h8v8H8Z',
  width: 'M3 5v14M21 5v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3',
  focus: 'M9 4H4v5m16 0V4h-5M4 15v5h5m6 0h5v-5',
  retry: 'M21 5v6h-6m5.5-.5a8.5 8.5 0 1 0-.9 6',
};
function icon(id) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"></path></svg>`;
}
function button(id, label, content = icon(id)) {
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
  `<div class="er-segment">${options.map(([id, s]) => button(id, s, s)).join('')}</div>`;
const controls = `
  <div class="er-bar er-top">
    ${button('back', '返回书库 (Backspace)')}
    <span class="er-title"></span>
    ${segment(layouts)}
    <span class="er-line"></span>
    ${button('native', '用 Asako 看图器打开', icon('native') + '<span>用 Asako 看图器打开</span>')}
    ${button('mark', '添加书签 (B)')}
    ${button('more', '本书书签')}
    ${button('settings', '阅读设置与快捷键 (?)')}
    ${button('focus', '隐藏工具栏 (F)')}
  </div>
  <div class="er-screen" tabindex="0" role="region" aria-label="画布，点击中间切换工具栏">
    <div class="er-stage"></div>
  </div>
  <div class="er-bottom">
    <input class="er-track" type="range" min="1" aria-label="阅读进度">
    <div class="er-bar">
      <div class="er-nav">
        ${button('prev', '上一页')}
        <label class="er-number">
          <input type="text" aria-label="跳到页码 (G)" inputmode="numeric" maxlength="5" autocomplete="off">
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
    <b>本书书签</b>
    <div></div>
  </div>
  <div class="er-panel er-options" hidden>
    <b>阅读设置</b>
    <div class="er-row">画布 ${segment(papers)}</div>
    <label class="er-row">从右向左翻页<input type="checkbox" data-r="rtl"></label>
    <label class="er-row">双页时封面单独显示<input type="checkbox" data-r="soloCover"></label>
    <label class="er-row">亮度 (%)<input type="range" min="40" max="100" data-r="brightness"><output></output></label>
    <label class="er-row">翻屏间隔 (秒)<input type="range" min="3" max="45" data-r="readSeconds"><output></output></label>
    <label class="er-row">条漫间距<input type="range" min="0" max="32" data-r="gap"><output></output></label>
    <label class="er-row">预读页数<input type="range" min="0" max="5" data-r="preload"><output></output></label>
    <div class="er-keys">
      <span>翻页</span><span>← → / 点击两侧</span>
      <span>显示或隐藏工具栏</span><span>F / 点击中间</span>
      <span>缩放与移动</span><span>Ctrl + 滚轮 / 拖动</span>
      <span>跳页 · 书签</span><span>G · B</span>
      <span>自动翻屏 / 暂停</span><span>A</span>
      <span>无边框 · 返回</span><span>F10 · Backspace</span>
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

/**
 * 接管独立的 root 容器，返回释放函数。调用方应在关闭、改读另一册前调用它。
 * load(page, {signal, retry, prefetch}) 返回 Promise<Blob>，负责具体站点和磁盘缓存；
 * 这里负责取消、显示窗口、解码时机。saveSettings 只接收变化的字段。
 * progress / native 接收实际页码；toggleBookmark 返回操作后是否仍有书签。
 */
export function openReader({
  root,
  title,
  pages,
  start,
  load,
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
    preload: 2,
    readSeconds: 8,
    brightness: 100,
    ...settings,
  };
  const sliders = ['brightness', 'readSeconds', 'gap', 'preload'];
  const marked = new Set(bookmarks);
  const lifetime = new AbortController();
  const on = (el, name, fn, opts = {}) => el.addEventListener(name, fn, { ...opts, signal: lifetime.signal });
  const view = document.createElement('div');
  view.className = 'er-reader';
  view.innerHTML = controls; // 模板只包含本文件内的常量；画廊标题和错误一律用 textContent。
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
  find('.er-title').textContent = find('.er-title').title = title;
  find('.er-total').textContent = ' / ' + pages;
  field.style.width = `${Math.max(2, String(pages).length) + 0.7}ch`;
  slider.max = String(pages);
  slider.disabled = pages === 1;

  let page = clamp(Math.round(start) || 1, 1, pages),
    lastPage,
    scrubbing = false;
  let immersive = !!(opt.immersive ?? window.asakoContext?.immersive),
    zoom = 1,
    targetZoom = 1;
  let frame,
    zoomFrame,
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

  // 尺寸是长期可复用的少量数字；缓存只持有画面附近的压缩 Blob。
  // 离开画面即释放 Image 和 object URL，避免长画廊常驻大量解码后的位图。
  const sizes = new Map(),
    cache = new Map();
  const size = (n) => sizes.get(n) || estimate;
  function unmount(record) {
    record.node?.remove();
    if (record.url) URL.revokeObjectURL(record.url);
    record.node = record.url = record.drawn = null;
    record.decoded = false;
  }
  function discard(n) {
    const record = cache.get(n);
    if (!record) return;
    cache.delete(n);
    record.controller.abort();
    unmount(record);
  }
  function request(n, prefetch = false, retry = false) {
    const controller = new AbortController();
    const record = { controller, pending: true };
    cache.set(n, record);
    async function fetchImage() {
      try {
        record.blob = await load(n, { signal: controller.signal, retry, prefetch });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!active()) {
          discard(n);
          return;
        }
        // 预读失败不在后台重试，等翻到该页再正常请求一次。
        if (prefetch) record.skipped = true;
        else record.error = error?.message || '未能读取图片';
      }
      record.pending = false;
      if (!controller.signal.aborted) schedule();
    }
    fetchImage();
    return record;
  }
  function mount(n, record) {
    const node = document.createElement('div');
    node.className = 'er-page';
    node.dataset.page = n;
    node.innerHTML = `<div class="er-loading" role="status">第 ${n} 页</div>`;
    record.node = node;
    stage.append(node);
  }
  function paint(n, record) {
    const { node, error, blob } = record;
    if (error) {
      if (node.classList.contains('er-error')) return;
      node.classList.add('er-error');
      node.innerHTML = `<div>第 ${n} 页暂时无法显示<p></p>${button('retry', '重试', icon('retry') + '重试')}</div>`;
      node.querySelector('p').textContent = error;
    } else if (blob && !record.url) {
      const img = new Image();
      img.alt = `第 ${n} 页`;
      img.draggable = false;
      img.decoding = 'async';
      img.src = record.url = URL.createObjectURL(blob);
      // 解码时可能已跳页、换布局或退出；检查挂载的节点，而不只是检查页码。
      img.decode().then(
        () => {
          if (record.node !== node) return;
          sizes.set(n, { w: img.naturalWidth, h: img.naturalHeight });
          record.decoded = true;
          node.replaceChildren(img);
          // 未知高度替换成实高时锁住视口顶部，否则宽高比变化会使首行滑出屏幕。
          arrange(anchor(width / 2, 0));
        },
        () => {
          if (record.node !== node) return;
          record.error = '图片损坏或格式不支持，请重新加载。';
          paint(n, record);
          schedule();
        }
      );
    }
  }
  // 长图/宽度适配可能数倍于屏幕；加载和重试必须在视口里，不应藏到长图中段。
  // 真图按完整尺寸定位，滚动时仅移动原生滚动容器，不逐帧修改每一张图片。
  function place(rec, box) {
    if (rec.drawn === box) return;
    let { x, y, w, h } = box;
    if (rec.decoded) rec.drawn = box;
    else {
      const left = screen.scrollLeft,
        top = screen.scrollTop;
      const right = Math.min(left + width, x + w),
        bottom = Math.min(top + height, y + h);
      x = Math.max(left, x);
      y = Math.max(top, y);
      w = Math.max(0, right - x);
      h = Math.max(0, bottom - y);
    }
    const style = rec.node.style;
    style.width = w + 'px';
    style.height = h + 'px';
    style.transform = `translate(${x}px, ${y}px)`;
  }

  // 显示优先、预读串行。快速掠过的页面不触发后续预读；配额不足也不会循环重试。
  let visible = [],
    prefetchReady = false;
  function populate(numbers) {
    if (!active()) return;
    const first = numbers[0],
      last = numbers.at(-1);
    if (visible[0] !== first || visible.at(-1) !== last) {
      visible = numbers;
      prefetchReady = false;
      clearTimeout(prefetchTimer);
      prefetchTimer = setTimeout(() => {
        prefetchReady = true;
        schedule();
      }, 180);
    }
    let retained = 0,
      pending = 0,
      failed = false;
    for (const [n, rec] of cache) {
      if (n < first || n > last) {
        if (
          n < first - 2 ||
          n > last + opt.preload ||
          rec.error ||
          (rec.pending && (rec.node || n < first)) ||
          (n < first && rec.blob?.size > 16 * 1024 * 1024)
        ) {
          discard(n);
          continue;
        }
        if (rec.node) unmount(rec);
        retained += rec.blob?.size || 0;
      }
      if (rec.pending) pending++;
      if (rec.skipped) failed = true;
    }
    // 可见图优先，每次最多同时传输两张。
    for (const n of numbers) {
      let rec = cache.get(n);
      if (rec?.skipped) {
        discard(n);
        rec = null;
      }
      if (!rec && pending < 2) {
        rec = request(n);
        pending++;
      }
      if (!rec) continue;
      if (!rec.node) mount(n, rec);
      place(rec, boxes.get(n));
      paint(n, rec);
    }
    if (
      !prefetchReady ||
      pending ||
      failed ||
      retained > 32 * 1024 * 1024 ||
      numbers.some((n) => cache.get(n)?.error)
    )
      return;
    for (let n = last + 1; n <= Math.min(last + opt.preload, pages); n++) {
      if (!cache.has(n)) {
        request(n, true);
        break;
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
    const w = range.reduce((s, n) => s + size(n).w, 0);
    const h = Math.max(...range.map((n) => size(n).h));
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
      const bw = size(n).w * scale,
        bh = size(n).h * scale;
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
  function schedule() {
    if (!frame && !lifetime.signal.aborted)
      frame = requestAnimationFrame(() => {
        frame = null;
        update();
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
    slider.setAttribute('aria-valuetext', `第 ${n} 页，共 ${pages} 页`);
    slider.style.setProperty('--er-percent', ((n - 1) / Math.max(1, pages - 1)) * 100 + '%');
  }
  const press = (id, state) => ctl[id].setAttribute('aria-pressed', String(state));
  let barLayout;
  function updateBar() {
    barLayout = boxes;
    const range = spread(page, pages, opt);
    if (!scrubbing) preview(page);
    const d = sizes.get(page);
    const pair = range.length > 1 ? `${range[0]}–${range[1]} 页   ` : '';
    info.textContent = pair + (d ? `${d.w} × ${d.h}` : '');
    ctl.prev.disabled = range[0] <= 1;
    ctl.next.disabled = range.at(-1) >= pages;
    ctl.reset.textContent = Math.round(scale * (strip() ? 1 : devicePixelRatio) * 100) + '%';
    ctl.minus.disabled = targetZoom <= 0.25;
    ctl.plus.disabled = targetZoom >= 8;
    for (const id of ['width', 'contain', 'actual']) press(id, opt.fit === id && zoom === 1);
    press('mark', marked.has(page));
    const label = marked.has(page) ? '移除书签 (B)' : '添加书签 (B)';
    ctl.mark.setAttribute('aria-label', label);
    ctl.mark.title = label;
    if (lastPage !== page) {
      lastPage = page;
      progress(page);
    }
  }
  function apply() {
    view.dataset.paper = opt.paper;
    view.style.setProperty('--er-shade', (100 - opt.brightness) / 100);
    view.classList.toggle('er-strip', strip());
    view.classList.toggle('er-rtl', opt.rtl);
    slider.dir = opt.rtl ? 'rtl' : 'ltr';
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
  function go(n) {
    page = clamp(Math.round(n), 1, pages);
    resetZoom(strip() ? zoom : 1);
    arrange();
  }
  function turn(direction) {
    const range = spread(page, pages, opt);
    const next = direction > 0 ? range.at(-1) + 1 : range[0] - 1;
    if (next < 1 || next > pages) return say(next < 1 ? '已是第一页' : '已是最后一页');
    go(spread(next, pages, opt)[0]);
  }
  function mark() {
    const saved = toggleBookmark(page);
    if (saved) marked.add(page);
    else marked.delete(page);
    say(`第 ${page} 页 · ${saved ? '已添加书签' : '已移除书签'}`);
    updateBar();
  }
  function popup(panel) {
    for (const [id, node] of [
      ['settings', options],
      ['more', marks],
    ]) {
      node.hidden = node !== panel || !node.hidden;
      ctl[id].setAttribute('aria-expanded', String(!node.hidden));
    }
    if (!marks.hidden) {
      const list = marks.querySelector('div');
      list.textContent = marked.size ? '' : '点书签图标，记住当前页。';
      for (const n of [...marked].sort((a, b) => a - b)) {
        const btn = document.createElement('button');
        btn.textContent = `第 ${n} 页`;
        btn.dataset.jump = n;
        if (n === page) btn.setAttribute('aria-current', 'page');
        list.append(btn);
      }
    }
  }
  function hiding(state) {
    popup();
    view.classList.toggle('er-quiet', state);
    focus();
  }

  // 缩放围绕指针保持锚点。每帧按真实时间逼近目标，连滚或直接拖动可以中断。
  function resetZoom(value = 1) {
    cancelAnimationFrame(zoomFrame);
    zoom = targetZoom = value;
  }
  function magnify(factor, dx, dy) {
    cancelAnimationFrame(zoomFrame);
    targetZoom = clamp(targetZoom * factor, 0.25, 8);
    const a = anchor(dx, dy);
    let t = performance.now();
    function tick(now) {
      const residual = (targetZoom - zoom) * Math.exp(-Math.max(0, now - t) / 45);
      zoom = reduced() || Math.abs(residual) < 0.002 ? targetZoom : targetZoom - residual;
      t = now;
      arrange(a);
      if (zoom !== targetZoom) zoomFrame = requestAnimationFrame(tick);
    }
    zoomFrame = requestAnimationFrame(tick);
  }
  function reset() {
    const a = strip() ? anchor() : null;
    resetZoom();
    arrange(a);
  }
  function layout(id) {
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
    ctl.auto.title = auto ? '暂停自动翻屏 (A)' : '自动翻屏 (A)';
    ctl.auto.setAttribute('aria-label', ctl.auto.title);
    if (auto) {
      say(`每 ${opt.readSeconds} 秒翻屏 · 按 A 暂停`);
      planAuto();
    }
  }
  function planAuto() {
    if (!active() || visible.some((n) => cache.get(n)?.error)) return setAuto(false);
    if (!visible.length || !visible.every((n) => cache.get(n)?.decoded)) {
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
        say('已读到最后一页');
      }
    }, opt.readSeconds * 1000);
  }
  on(view, 'pointerdown', (e) => {
    if (e.target.closest('button') !== ctl.auto) setAuto(false);
  });

  const actions = {
    back: close,
    native: () => native(page),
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
    if (!btn) return;
    if (btn.dataset.jump) {
      popup();
      go(Number(btn.dataset.jump));
      return focus();
    }
    const id = btn.dataset.r;
    if (id === 'retry') {
      const n = Number(btn.closest('.er-page').dataset.page);
      discard(n);
      request(n, false, true);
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
    go(Number(slider.value));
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
    if (strip() || (sign > 0 ? screen.scrollTop < extentH - height - 1 : screen.scrollTop > 1)) {
      screen.scrollBy({
        top: sign * (screenful ? height * 0.88 : 75),
        behavior: reduced() ? 'instant' : 'smooth',
      });
    } else turn(sign);
  }
  on(view, 'keydown', (e) => {
    if (e.altKey || e.metaKey || e.isComposing) return;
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
    if (e.target.closest('input, button') || (e.ctrlKey && !['+', '=', '-', '0', '1', '2'].includes(e.key)))
      return;
    if (e.repeat && ['a', 'b', 'f', '?'].includes(e.key.toLowerCase())) return;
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

  // 普通滚轮优先滚动长图；只有到达上下边界后的一次新手势才翻页，
  // 防止精密触控板的惯性余量把下一页也带走。
  let wheelAt = 0,
    wheelSum = 0,
    lockUntil = 0;
  on(
    screen,
    'wheel',
    (e) => {
      setAuto(false);
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
      if (e.ctrlKey) {
        e.preventDefault();
        const bounds = screen.getBoundingClientRect();
        magnify(Math.exp(-clamp(dy, -240, 240) * 0.002), e.clientX - bounds.left, e.clientY - bounds.top);
        return;
      }
      if (strip() || !dy || Math.abs(e.deltaX) > Math.abs(dy)) return;
      const now = performance.now();
      if (now - wheelAt > 150 || Math.sign(wheelSum) !== Math.sign(dy)) wheelSum = 0;
      wheelAt = now;
      if (dy < 0 ? screen.scrollTop > 1 : screen.scrollTop + height < extentH - 1) {
        lockUntil = now + 130;
        return;
      }
      e.preventDefault();
      if (now < lockUntil) return;
      wheelSum += dy;
      if (Math.abs(wheelSum) >= 48) {
        turn(Math.sign(wheelSum));
        wheelSum = 0;
        lockUntil = now + 230;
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
    if (active()) schedule();
    else {
      setAuto(false);
      for (const [n, rec] of cache) if (rec.pending && !visible.includes(n)) discard(n);
    }
  }
  on(window, 'asako:active', activity);
  on(document, 'visibilitychange', activity);
  const host = window.chrome?.webview;
  function context({ data }) {
    if (data.type !== 'context' || typeof data.immersive !== 'boolean' || data.immersive === immersive) return;
    immersive = data.immersive;
    hiding(immersive);
  }
  host?.addEventListener('message', context);
  const observer = new ResizeObserver(() => {
    if (screen.clientWidth === width && screen.clientHeight === height) return;
    const a = anchor(width / 2, 0);
    if (a) a.dx = screen.clientWidth / 2;
    arrange(a);
  });
  apply();
  hiding(immersive);
  arrange();
  observer.observe(screen);
  return () => {
    lifetime.abort();
    host?.removeEventListener('message', context);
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
