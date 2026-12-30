import { translator } from './i18n.js';
import { errorText } from './errors.js';
export { errorText, errorReason } from './errors.js';

const t = translator({
  '正在载入…': ['Loading…', '読み込み中…'],
  关闭: ['Close', '閉じる'],
  取消: ['Cancel', 'キャンセル'],
});

// 所有图标均为包内描边路径。远程字符串只能作为文本节点或经过约束的属性。
const icons = {
  // 与 plugin.toml 中宿主工具栏使用的 EH 标记保持一致。
  eh: 'M10 4H5.5L2.5 7V17L5.5 20H10M10 4.8H5.8L3.3 7.3V16.7L5.8 19.2H10M16.5 4L14 6.5V20M17 4.5L14.8 6.7V20M21.5 4V17.5L19 20M20.7 4V17.3L18.5 19.5M3 11.7H21M3 12.3H21',
  home: 'M4 4h6v7H4ZM14 4h6v4h-6ZM4 15h6v5H4ZM14 12h6v8h-6Z',
  fire: 'M12 22c-8 0-11-9-5-15-.4 3 2 4 2 4s4-4 3-9c9 5 13 20 0 20ZM12 21c-3 0-4-4 0-7 4 3 3 7 0 7Z',
  rank: 'M4 20V10h5v10m0 0V4h6v16m0 0V8h5v12M2 20h20',
  watch: 'M3 6a15 15 0 0 1 15 15M3 12a9 9 0 0 1 9 9M4 18a1 1 0 1 1 0 2 1 1 0 0 1 0-2ZM14 5h7m-3.5-3.5v7',
  cloud: 'M6 18a5 5 0 0 1-1-10 7 7 0 0 1 13 1 4.5 4.5 0 0 1 0 9M8 15l4 4 4-4m-4-4v8',
  heart: 'M12 20 4 12C-2 5 7 0 12 7 17 0 26 5 20 12Z',
  history: 'M3 12a9 9 0 1 1 2 6M3 6v6h6m3-5v5l3 2',
  mark: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
  down: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  settings: 'M4 7h4m4 0h8M4 17h9m4 0h3M8 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  user: 'M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0ZM4 21a8 7 0 0 1 16 0',
  search: 'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0ZM15 15l6 6',
  filter: 'M3 5h18l-7 8v5l-4 2v-7Z',
  eye: 'M2 12Q12-3 22 12 12 27 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z',
  blind: 'M3 3l18 18M9 6Q16 3 22 12l-3 4M6 8l-4 4q6 9 14 6',
  refresh: 'M20 4v6h-6m6 0a8.5 8.5 0 1 0 .1 5',
  back: 'M14 5l-7 7 7 7',
  next: 'M10 5l7 7-7 7',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  caret: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M6 18 18 6',
  add: 'M4 12h16M12 4v16',
  grid: 'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z',
  list: 'M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10',
  book: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
  tag: 'M3 4h9l9 9-8 8-10-10ZM8 8h.1',
  star: 'M12 2l3 6.5 7 .9-5.2 5 1.3 7L12 18l-6.1 3.4 1.3-7L2 9.4l7-.9Z',
  link: 'M9 14l6-6m-4-1 2-2c6-6 12 1 6 6l-2 2m-4 4-2 2c-6 6-12-1-6-6l2-2',
  open: 'M14 4h6v6m0-6-9 9M10 5H4v15h15v-6',
  move: 'M3 7V5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2M2 13h12m-4-4 4 4-4 4',
  folder: 'M2 6a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20',
  copy: 'M9 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM3 16V4a2 2 0 0 1 2-2h10',
  tick: 'M4 12l5 5L20 6',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  native: 'M3 4h18v16H3ZM4 17l6-6 4 4 3-3 4 4M16 8h.1',
  pin: 'M8 3h8l-1 7 4 5H5l4-5ZM12 15v6',
  pause: 'M8 5v14m8-14v14',
  play: 'M7 4l12 8-12 8Z',
  up: 'M6 15l6-6 6 6',
  fullscreen: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  restore: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  alert: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0ZM12 7v6m0 3v.2',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
};
export function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  for (const [k, v] of Object.entries({
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': name === 'more' ? 3 : 1.75,
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round',
    'aria-hidden': true,
  }))
    svg.setAttribute(k, v);
  path.setAttribute('d', icons[name]);
  svg.append(path);
  return svg;
}
export const $ = (s) => document.querySelector(s);
export function h(tag, cls, ...nodes) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...nodes.flat().filter((n) => n != null && n !== false));
  return el;
}
export function btn(label, symbol, action, cls = '', hint = label) {
  const b = h('button', 'btn ' + cls + (label ? '' : ' square'), symbol && icon(symbol), label);
  b.type = 'button';
  b.title = hint;
  b.setAttribute('aria-label', hint);
  b.onclick = action;
  return b;
}
export function input(placeholder, value = '', type = 'text') {
  const el = h('input', 'input');
  Object.assign(el, { placeholder, value, type, autocomplete: 'off' });
  el.setAttribute('aria-label', placeholder);
  return el;
}
export function select(list, value, onchange) {
  const el = h('select', 'input');
  for (const [v, t] of Object.entries(list)) el.add(new Option(t, v));
  el.value = String(value);
  if (onchange) el.onchange = () => onchange(el.value);
  return el;
}
export function check(text, checked, change) {
  const box = h('input', '');
  box.type = 'checkbox';
  box.checked = checked;
  box.onchange = () => change(box.checked);
  return h('label', 'check', box, text);
}
export const row = (label, control, note) =>
  h('label', 'field', h('span', '', label, note && h('small', '', note)), control);
export const group = (title, ...contents) => h('section', 'group', h('h3', '', title), ...contents);
export const spin = (label = t('正在载入…')) => h('div', 'loading', h('i', 'spinner'), label);
export const empty = (symbol, title, desc, ...actions) =>
  h(
    'div',
    'empty',
    icon(symbol, 35),
    h('h2', '', title),
    desc && h('p', '', desc),
    h('div', 'actions', ...actions)
  );
let timer;
export function toast(message) {
  const el = $('#notice');
  clearTimeout(timer);
  // 连续反馈沿用同一个 live region，不先隐藏再弹出；相同消息只续时。
  if (el.textContent !== message) {
    el.textContent = message;
    if (el.classList.contains('show') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.getAnimations()
        .filter((a) => a.id === 'notice-update')
        .forEach((a) => a.cancel());
      el.animate(
        [
          { opacity: 0.72, transform: 'translate(-50%, 3px)' },
          { opacity: 1, transform: 'translate(-50%, 0)' },
        ],
        { id: 'notice-update', duration: 140, easing: 'ease-out' }
      );
    }
  }
  el.classList.add('show');
  timer = setTimeout(() => el.classList.remove('show'), 3000);
}
export async function attempt(fn, b) {
  if (b?.disabled) return;
  if (b) b.disabled = true;
  const owner = modalOwner();
  try {
    return await fn(owner);
  } catch (e) {
    if (owner.aborted || e.name === 'AbortError') return;
    if ($('#dialog').open) problem(errorText(e));
    else toast(errorText(e));
  } finally {
    if (b) b.disabled = false;
  }
}
const dlg = $('#dialog');
// 每次开、换、关窗都换一枚令牌；「当前无弹窗」也有代号，防止迟到的异步操作
// 在用户已经打开其它对话框后抢占焦点。沿用 AbortSignal 以便同时取消可撤销的读取。
let closeTask = new AbortController();
export const modalOwner = () => closeTask.signal;
function nextOwner() {
  const old = closeTask;
  closeTask = new AbortController();
  old.abort();
}
export const dismiss = () => {
  if (!dlg.open) return;
  nextOwner();
  dlg.close();
};
dlg.oncancel = (e) => {
  e.preventDefault();
  dismiss();
};
dlg.onclick = (e) => {
  if (e.target === dlg) dismiss();
};
export function problem(message) {
  const el = $('#problem');
  if (el) el.textContent = message;
}
export function modal(title, content, buttons = [], wide = false) {
  nextOwner();
  const name = h('h2', '', title);
  name.id = 'modal-title';
  const err = h('div', 'problem');
  err.id = 'problem';
  err.setAttribute('role', 'alert');
  dlg.className = wide ? 'wide' : '';
  dlg.replaceChildren(
    h(
      'section',
      'modal',
      h('header', 'bar', name, btn('', 'close', dismiss, '', t('关闭'))),
      content,
      err,
      buttons.length ? h('footer', 'actions', ...buttons) : null
    )
  );
  if (!dlg.open) dlg.showModal();
  return closeTask.signal;
}
export function confirm(title, detail, button, action) {
  modal(title, h('p', 'muted', detail), [
    btn(t('取消'), null, dismiss),
    btn(
      button,
      null,
      (e) =>
        attempt(async (owner) => {
          await action();
          if (!owner.aborted) dismiss();
        }, e.currentTarget),
      'danger'
    ),
  ]);
}
