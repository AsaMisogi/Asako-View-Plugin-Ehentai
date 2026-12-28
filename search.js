import { h, btn, select, input, check, modal, attempt, problem, row } from './ui.js';
import { locale, translator } from './i18n.js';

const t = translator({
  不限语言: ['Any language', 'すべての言語'],
  中文: ['Chinese', '中国語'],
  日语: ['Japanese', '日本語'],
  英语: ['English', '英語'],
  韩语: ['Korean', '韓国語'],
  法语: ['French', 'フランス語'],
  德语: ['German', 'ドイツ語'],
  意大利语: ['Italian', 'イタリア語'],
  西班牙语: ['Spanish', 'スペイン語'],
  葡萄牙语: ['Portuguese', 'ポルトガル語'],
  俄语: ['Russian', 'ロシア語'],
  波兰语: ['Polish', 'ポーランド語'],
  匈牙利语: ['Hungarian', 'ハンガリー語'],
  荷兰语: ['Dutch', 'オランダ語'],
  泰语: ['Thai', 'タイ語'],
  越南语: ['Vietnamese', 'ベトナム語'],
  仅有种子: ['Has torrents', 'Torrent あり'],
  仅已移除: ['Expunged only', '削除済みのみ'],
  语言: ['Language', '言語'],
  上传者: ['Uploader', '投稿者'],
  标签: ['Tags', 'タグ'],
  '{0} 个分类': ['{0} categories', '{0} カテゴリー'],
  '{0}–{1} 页': ['{0}–{1} pages', '{0}～{1} ページ'],
  '{0} 星起': ['{0}★ and up', '★{0} 以上'],
  '忽略站点{0}过滤': ['Ignore site filters: {0}', 'サイトのフィルターを無視：{0}'],
  关键词或标签: ['Keywords or tags', 'キーワードまたはタグ'],
  画廊语言: ['Gallery language', '作品の言語'],
  最少页数: ['Min pages', '最小ページ数'],
  最多页数: ['Max pages', '最大ページ数'],
  下限: ['Min', '下限'],
  上限: ['Max', '上限'],
  不限: ['Any', '指定なし'],
  '{0} 星以上': ['{0}★ and up', '★{0} 以上'],
  '5 星': ['5★', '★5'],
  跳到日期: ['Jump to date', '日付へ移動'],
  '建议最少页数不超过 1000，最多页数至少 10。两者同时填写时，间隔至少 20 页，且下限不超过上限的 80%。': [
    'Use a minimum of 1,000 or less and a maximum of 10 or more. If you set both, leave at least 20 pages between them and keep the minimum at or below 80% of the maximum.',
    '下限は 1,000 以下、上限は 10 以上が目安です。両方指定する場合は 20 ページ以上の差を設け、下限は上限の 80% 以下にしてください。',
  ],
  '请至少选择一个分类。': ['Select at least one category.', 'カテゴリーを 1 つ以上選んでください。'],
  '请检查页数范围。': ['Check the page range.', 'ページ数の範囲を確認してください。'],
  '请检查日期。': ['Check the date.', '日付を確認してください。'],
  应用筛选: ['Apply filters', '適用'],
  分类: ['Categories', 'カテゴリー'],
  全选: ['Select all', 'すべて選択'],
  反选: ['Invert selection', '選択を反転'],
  将分类用作默认值: ['Use these categories by default', '選択したカテゴリーを既定にする'],
  右键只选一类: ['Right-click to select just one', '右クリックで 1 つだけ選択'],
  页数: ['Pages', 'ページ数'],
  最低评分: ['Min. rating', '最低評価'],
  忽略站点过滤: ['Ignore site filters', 'サイトのフィルターを無視'],
  '下次搜索会沿用这些条件。重置后再应用可清除条件，全局屏蔽不受影响。': [
    'Future searches use these filters. To clear them, choose Reset, then Apply filters. Block rules stay in effect.',
    '次回の検索にも同じ条件を使います。条件を消すには「リセット」後に「適用」を押します。ブロック設定は変わりません。',
  ],
  筛选关注更新: ['Filter watched galleries', 'ウォッチリストの絞り込み'],
  筛选画廊: ['Gallery filters', 'ギャラリーの絞り込み'],
  重置: ['Reset', 'リセット'],
});

const languages = {
  '': '不限语言',
  chinese: '中文',
  japanese: '日语',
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
    .map((k) => t(overrides[k]));
  const separator = locale() === 'en' ? ', ' : '、';
  return [
    r.exclude &&
      (showSingle || included.length > 1) &&
      (included.length > 3 ? t('{0} 个分类', included.length) : included.join(separator)),
    r.language && languages[r.language] && t(languages[r.language]),
    r.minPages || r.maxPages ? t('{0}–{1} 页', r.minPages || 1, r.maxPages || '∞') : '',
    r.minRating && t('{0} 星起', r.minRating),
    r.seek,
    ...Object.keys(flags)
      .filter((k) => r[k])
      .map((k) => t(flags[k])),
    skip.length && t('忽略站点{0}过滤', skip.join(separator)),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function editGalleryFilters(r, categories, apply) {
  const keyword = input(t('关键词或标签'), r.query || '', 'search');
  keyword.maxLength = 512;
  // 显示名跟随界面切换，提交给站点和写入固定搜索的仍是原语言代码。
  const choices = Object.fromEntries(Object.entries(languages).map(([id, label]) => [id, t(label)]));
  const language = select(choices, r.language || '');
  language.setAttribute('aria-label', t('画廊语言'));
  let mask = r.exclude || 0;
  const picker = h('div', 'category-picker');
  // 十个按钮和勾号只创建一次；多选、反选、右键独选均不移动键盘焦点。
  function paint() {
    categories.forEach(([id], i) => {
      const selected = !(mask & id);
      const b = picker.children[i];
      if (b.getAttribute('aria-pressed') === String(selected)) return;
      b.classList.toggle('active', selected);
      b.classList.toggle('outline', !selected);
      b.setAttribute('aria-pressed', String(selected));
    });
    problem('');
  }
  for (const [id, en, title] of categories) {
    const b = btn(
      title,
      'tick',
      () => {
        mask ^= id;
        paint();
      },
      '',
      locale() === 'zh' ? en : title
    );
    b.oncontextmenu = (e) => {
      e.preventDefault();
      mask = 1023 ^ id;
      paint();
    };
    picker.append(b);
  }
  paint();
  const min = input(t('最少页数'), r.minPages || '', 'number');
  const max = input(t('最多页数'), r.maxPages || '', 'number');
  // 保留完整的无障碍名称；窄输入框中使用短占位符，右侧给数值微调按钮留白。
  if (locale() !== 'zh') {
    min.placeholder = t('下限');
    max.placeholder = t('上限');
  }
  min.min = max.min = '1';
  const rating = select(
    { 1: t('不限'), 2: t('{0} 星以上', 2), 3: t('{0} 星以上', 3), 4: t('{0} 星以上', 4), 5: t('5 星') },
    r.minRating || 1
  );
  const seek = input(t('跳到日期'), r.seek || '', 'date');
  // 站点对页数范围有额外提示；兼容旧书签，不强行改写用户原有的数字。
  const hint = h(
    'small',
    'muted',
    t('建议最少页数不超过 1000，最多页数至少 10。两者同时填写时，间隔至少 20 页，且下限不超过上限的 80%。')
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
      return check(t(label), toggles[key], (value) => (toggles[key] = value));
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
      if (mask === 1023) throw Error(t('请至少选择一个分类。'));
      if (!min.validity.valid || !max.validity.valid || (+max.value && +min.value > +max.value))
        throw Error(t('请检查页数范围。'));
      if (!seek.validity.valid) throw Error(t('请检查日期。'));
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
  const action = btn(t('应用筛选'), 'tick', submit, 'primary');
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
      h('h2', '', t('分类')),
      btn(
        t('全选'),
        null,
        () => {
          mask = 0;
          paint();
        },
        'link'
      ),
      btn(
        t('反选'),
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
      check(t('将分类用作默认值'), false, (v) => (save = v)),
      h('small', 'muted', t('右键只选一类'))
    ),
    h('div', 'range-row', row(t('页数'), h('div', 'actions', min, '–', max)), row(t('最低评分'), rating)),
    hint,
    h('div', 'range-row', row(t('跳到日期'), seek), h('div', 'actions', ...checks(flags))),
    h('div', 'override-row', h('h3', '', t('忽略站点过滤')), ...checks(overrides)),
    h('small', 'muted', t('下次搜索会沿用这些条件。重置后再应用可清除条件，全局屏蔽不受影响。'))
  );
  modal(
    r.feed === 'watched' ? t('筛选关注更新') : t('筛选画廊'),
    options,
    [btn(t('重置'), null, reset), action],
    true
  );
}
