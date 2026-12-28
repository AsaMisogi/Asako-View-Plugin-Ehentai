import { h, btn, select, input, check, modal, attempt, problem, row } from './ui.js';

const languages = {
  '': '不限语言',
  chinese: '中文',
  english: '英语',
  korean: '韩语',
  french: '法语',
  german: '德语',
  italian: '意大利语',
  spanish: '西班牙语',
  portuguese: '葡萄牙语',
  russian: '俄语',
  polish: '波兰语',
  hungarian: '匈牙利语',
  dutch: '荷兰语',
  thai: '泰语',
  vietnamese: '越南语',
};
const flags = {
  torrentsOnly: '仅有种子',
  expungedOnly: '仅已移除',
};
const overrides = {
  ignoreLanguage: '语言',
  ignoreUploader: '上传者',
  ignoreTags: '标签',
};

// 固定搜索只留明确支持的条件，不复制站点、翻页地址、账号或已加载的书目。
// 旧版条件中的 0、空串和缺省表示同一件事；分类掩码 0 则明确表示全选。
const fields = [
  'exclude',
  'language',
  'minPages',
  'maxPages',
  'minRating',
  'seek',
  ...Object.keys(flags),
  ...Object.keys(overrides),
];
export function filters(r) {
  return Object.fromEntries(
    fields.filter((k) => r[k] || (k === 'exclude' && r[k] === 0)).map((k) => [k, r[k]])
  );
}
export function snapshot(r) {
  return { feed: r.feed === 'watched' ? 'watched' : 'home', query: r.query?.trim() || '', ...filters(r) };
}
export function sameSearch(a, b) {
  if (a.tag || b.tag) return a.tag?.toLowerCase() === b.tag?.toLowerCase();
  return JSON.stringify(snapshot(a)) === JSON.stringify(snapshot(b));
}
export function filterSummary(r, categories, showSingle = true) {
  const included = categories.filter(([id]) => !(r.exclude & id)).map(([, , title]) => title);
  const skip = Object.keys(overrides)
    .filter((k) => r[k])
    .map((k) => overrides[k]);
  return [
    r.exclude &&
      (showSingle || included.length > 1) &&
      (included.length > 3 ? included.length + ' 个分类' : included.join('、')),
    r.language && languages[r.language],
    r.minPages || r.maxPages ? (r.minPages || 1) + '–' + (r.maxPages || '∞') + ' 页' : '',
    r.minRating && r.minRating + ' 星起',
    r.seek,
    ...Object.keys(flags)
      .filter((k) => r[k])
      .map((k) => flags[k]),
    skip.length && '忽略站点' + skip.join('、') + '过滤',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function editGalleryFilters(r, categories, apply) {
  const keyword = input('关键词或标签', r.query || '', 'search');
  keyword.maxLength = 512;
  const language = select(languages, r.language || '');
  language.setAttribute('aria-label', '画廊语言');
  let mask = r.exclude || 0;
  const picker = h('div', 'category-picker');
  function paint() {
    picker.replaceChildren(
      ...categories.map(([id, en, title], index) => {
        const selected = !(mask & id);
        const b = btn(
          title,
          selected ? 'tick' : null,
          () => {
            mask ^= id;
            paint();
            problem('');
            picker.children[index].focus();
          },
          selected ? 'active' : 'outline',
          en
        );
        b.setAttribute('aria-pressed', String(selected));
        b.oncontextmenu = (e) => {
          e.preventDefault();
          mask = 1023 ^ id;
          paint();
        };
        return b;
      })
    );
  }
  paint();
  const min = input('最少页数', r.minPages || '', 'number');
  const max = input('最多页数', r.maxPages || '', 'number');
  min.min = max.min = '1';
  const rating = select(
    { 1: '不限', 2: '2 星以上', 3: '3 星以上', 4: '4 星以上', 5: '5 星' },
    r.minRating || 1
  );
  const seek = input('跳到日期', r.seek || '', 'date');
  // 站点对页数范围有额外提示；兼容旧书签，不强行改写用户原有的数字。
  const hint = h(
    'small',
    'muted',
    '建议最少页数不超过 1000，最多页数至少 10。两者同时填写时，间隔至少 20 页，且下限不超过上限的 80%。'
  );
  const pageHint = () => {
    const a = +min.value,
      b = +max.value;
    hint.hidden = !(a > 1000 || (b > 0 && b < 10) || (a > 0 && b > 0 && (b - a < 20 || a > b * 0.8)));
  };
  pageHint();
  min.oninput = max.oninput = () => {
    pageHint();
    problem('');
  };
  seek.oninput = () => problem('');
  const toggles = {};
  const checks = (group) =>
    Object.entries(group).map(([key, label]) => {
      toggles[key] = !!r[key];
      return check(label, toggles[key], (value) => (toggles[key] = value));
    });
  let save = false;
  const reset = () => {
    mask = 0;
    paint();
    min.value = max.value = seek.value = language.value = '';
    pageHint();
    rating.value = '1';
    for (const box of options.querySelectorAll('input:checked')) box.click();
    problem('');
  };
  const submit = (e) =>
    attempt(() => {
      if (mask === 1023) throw Error('请至少选择一个分类。');
      if (!min.validity.valid || !max.validity.valid || (+max.value && +min.value > +max.value))
        throw Error('请检查页数范围。');
      if (!seek.validity.valid) throw Error('请检查日期。');
      const next = {
        feed: r.feed,
        query: keyword.value.trim(),
        exclude: mask,
        language: language.value,
        minPages: +min.value,
        maxPages: +max.value,
        minRating: +rating.value > 1 ? +rating.value : 0,
        seek: seek.value,
        ...toggles,
      };
      apply(snapshot(next), save);
    }, e.currentTarget);
  const action = btn('应用筛选', 'tick', submit, 'primary');
  keyword.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) action.click();
  };
  const options = h(
    'div',
    'stack gallery-filters',
    h('div', 'query-row', keyword, language),
    h(
      'div',
      'bar',
      h('h2', '', '分类'),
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
    picker,
    h(
      'div',
      'bar',
      check('将分类用作默认值', false, (v) => (save = v)),
      h('small', 'muted', '右键只选一类')
    ),
    h('div', 'range-row', row('页数', h('div', 'actions', min, '–', max)), row('最低评分', rating)),
    hint,
    h('div', 'range-row', row('跳到日期', seek), h('div', 'actions', ...checks(flags))),
    h('div', 'override-row', h('h3', '', '忽略站点过滤'), ...checks(overrides)),
    h('small', 'muted', '下次搜索会沿用这些条件。重置后再应用可清除条件，全局屏蔽不受影响。')
  );
  modal(
    r.feed === 'watched' ? '筛选关注更新' : '筛选画廊',
    options,
    [btn('重置', null, reset), action],
    true
  );
}
