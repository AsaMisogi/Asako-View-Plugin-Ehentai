import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '../.work/node_modules/playwright-core/index.mjs';
import { feedURL } from '../site.js';

test('高级搜索：E/Ex 的画廊和关注使用相同协议，收藏不带画廊筛选', () => {
  const values = {
    query: '光 & "book"',
    language: 'chinese',
    minPages: 8,
    maxPages: 70,
    minRating: 3,
    exclude: 767,
    torrentsOnly: true,
    expungedOnly: true,
    ignoreLanguage: true,
    ignoreUploader: true,
    ignoreTags: true,
  };
  for (const site of ['eh', 'ex']) {
    for (const feed of ['home', 'watched']) {
      const url = feedURL(site, { feed, ...values });
      assert.equal(url.host, site === 'eh' ? 'e-hentai.org' : 'exhentai.org');
      assert.equal(url.pathname, feed === 'home' ? '/' : '/watched');
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        f_search: '光 & "book" language:"chinese"',
        f_cats: '767',
        f_spf: '8',
        f_spt: '70',
        f_srdd: '3',
        f_sh: 'on',
        f_sto: 'on',
        f_sfl: 'on',
        f_sfu: 'on',
        f_sft: 'on',
      });
    }
  }
  const fav = feedURL('eh', { feed: 'favorites', favcat: 0, ...values });
  assert.deepEqual(Object.fromEntries(fav.searchParams), { f_search: values.query, favcat: '0' });
  assert.equal(feedURL('eh', { language: 'english' }).searchParams.get('f_search'), 'language:"english"');
});

// 所有响应均为本地构造，不访问线上画廊或用户资料。
async function open(t, history = true, locale = 'zh-CN') {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({
    locale,
    viewport: { width: 1100, height: 768 },
    deviceScaleFactor: process.env.SEARCH_SHOT ? 2 : 1,
  });
  const errors = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  tab.setDefaultTimeout(4000);
  await tab.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.host !== 'asako.invalid' || !/^\/[\w-]+\.(html|css|js)$/.test(url.pathname)) return route.abort();
    const name = url.pathname.slice(1);
    const contentType = { html: 'text/html', js: 'text/javascript', css: 'text/css' }[name.split('.')[1]];
    await route.fulfill({ body: await readFile(name), contentType });
  });
  await tab.addInitScript((history) => {
    if (!localStorage.length) {
      localStorage.setItem('shiori.1.prefs', JSON.stringify({ history, hidden: true, suggest: false }));
      localStorage.setItem('shiori.1.search', JSON.stringify(['山间小路', '灯塔']));
      localStorage.setItem(
        'shiori.1.quick',
        JSON.stringify([
          { query: '风景', exclude: 767, minPages: 3, maxPages: 0 },
          { query: 'artist:"atelier$"', tag: 'artist:atelier' },
        ])
      );
    }
    window.chrome.webview = new EventTarget();
    window.requests = [];
    window.asako = {
      active: true,
      invoke: async (m) => {
        if (m.op === 'status') return { loggedIn: false };
        if (m.op === 'text') {
          window.requests.push(m.url);
          if (m.url.includes('/g/'))
            return (
              '<h1 id="gn">四季日和</h1>' +
              '<div id="gdd"><table><tr><td>Length:</td><td>1 page</td></tr></table></div>' +
              '<div id="taglist"><div id="td_artist:blue_river"></div></div>' +
              '<div id="gdt"><a href="/s/afecef1234/42-1"><img src="https://ehgt.org/t/1.jpg"></a></div>'
            );
          return '<table class="itg"><tr><td class="glname"><a href="/g/42/afecef1234/"><div class="glink">四季日和</div></a></td></tr></table>';
        }
      },
    };
    document.addEventListener('DOMContentLoaded', () => {
      window.chrome.webview.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'init',
            language: navigator.language,
            colors: {
              surface: '#faf9f6',
              accent: '#2b627a',
              ink: '#1e1d1a',
              soft: '#e3eef3',
              muted: '#6a655d',
              line: '#e2ddd2',
            },
          },
        })
      );
    });
  }, history);
  await tab.goto('https://asako.invalid/index.html');
  await tab.waitForSelector('.tile');
  const click = (name, root = 'body') => tab.locator(root).getByRole('button', { name, exact: true }).click();
  const stored = (key) => tab.evaluate((key) => JSON.parse(localStorage.getItem('shiori.1.' + key)), key);
  const last = async () => {
    await tab.waitForSelector('.tile');
    return new URL(await tab.evaluate(() => requests.at(-1))).searchParams;
  };
  const shot = async (name) => {
    if (!process.env.SEARCH_SHOT) return;
    await tab.waitForTimeout(230);
    await tab.screenshot({ path: '.work/search14-' + name + '.png' });
  };
  return { tab, click, stored, last, shot };
}

// 界面语言、作品语言是两个独立设置。即使用户切换界面，检索词及站点参数也不能被翻译。
for (const [locale, button, heading, apply, language, pages] of [
  ['zh-CN', '筛选与分区', '筛选画廊', '应用筛选', '日语', '20–60 页'],
  ['ja-JP', '絞り込み', 'ギャラリーの絞り込み', '適用', '日本語', '20～60 ページ'],
  ['en-US', 'Filters', 'Gallery filters', 'Apply filters', 'Japanese', '20–60 pages'],
]) {
  test(locale + '：筛选窗、窄屏布局及检索参数', async (t) => {
    const { tab, click, last, stored } = await open(t, true, locale);
    await click(button, '#toolbar');
    await tab.getByRole('heading', { name: heading, exact: true }).waitFor();
    const dialog = tab.locator('dialog');
    await dialog.locator('input[type="search"]').fill('landscape');
    await dialog.locator('.query-row select').selectOption({ label: language });
    // 第 6 和 7 项分别为 Non-H 和 Image Set；文字跟随界面，提交值保持固定。
    const categories = dialog.locator('.category-picker button');
    await categories.evaluateAll((buttons) => {
      window.originalCategories = buttons;
    });
    await categories.nth(5).click({ button: 'right' });
    await categories.nth(6).click();
    assert.deepEqual(
      await categories.evaluateAll((buttons) =>
        buttons.map(
          (b, i) =>
            b === originalCategories[i] &&
            b.classList.contains('active') === (i === 5 || i === 6) &&
            b.getAttribute('aria-pressed') === String(i === 5 || i === 6)
        )
      ),
      Array(10).fill(true)
    );
    const range = dialog.locator('input[type="number"]');
    await range.first().fill('20');
    await range.last().fill('60');
    await dialog.locator('.range-row select').selectOption('4');
    await dialog.locator('input[type="date"]').fill('2026-06-15');
    await dialog.locator('h2').first().click();
    if (process.env.SEARCH_SHOT) {
      await tab.waitForTimeout(230);
      await dialog.screenshot({
        path: '.work/demo-filters-' + locale.slice(0, 2) + '.png',
        // 仅记录完整的筛选面板，不让背后的列表文字从圆角露出来。
        style: '#shell { visibility: hidden }',
      });
    }
    await tab.setViewportSize({ width: 360, height: 580 });
    assert.ok(await dialog.locator('.gallery-filters').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await click(apply, 'dialog');
    const params = await last();
    assert.equal(params.get('f_search'), 'landscape language:"japanese"');
    assert.equal(params.get('f_cats'), String(1023 ^ 256 ^ 32));
    assert.equal(params.get('f_srdd'), '4');
    assert.equal((await stored('filters.home')).language, 'japanese');
    assert.ok((await tab.locator('.filter-summary').textContent()).includes(pages));
  });
}

test('旧快捷搜索、两组同名条件、重命名、侧栏重放与小窗筛选', async (t) => {
  const { tab, click, stored, last, shot } = await open(t);
  await click('风景', '#rail');
  assert.equal((await last()).get('f_spf'), '3');
  await click('筛选与分区');
  await tab.getByLabel('画廊语言').selectOption('chinese');
  await tab.getByPlaceholder('最多页数').fill('2');
  await click('应用筛选');
  await tab.getByText('请检查页数范围。').waitFor();
  await tab.getByPlaceholder('最多页数').fill('40');
  await tab.getByText('仅有种子', { exact: true }).click();
  await tab.getByText('标签', { exact: true }).click();
  await tab.getByPlaceholder('跳到日期').fill('2025-01-02');
  await shot('filter');
  await click('应用筛选');
  const params = await last();
  assert.equal(params.get('f_search'), '风景 language:"chinese"');
  assert.equal(params.get('f_sto'), 'on');
  assert.equal(params.get('f_sft'), 'on');
  await click('固定搜索');
  const saved = await stored('quick');
  assert.equal(saved.length, 3);
  assert.equal(saved[0].data, undefined);
  await click('管理快捷搜索', '#rail');
  await shot('hub');
  await tab.locator('.hub-item').first().getByText('重命名').click();
  await tab.getByPlaceholder('显示名称').fill('中文风景');
  await click('保存');
  await click('关闭');
  await tab.reload();
  await click('中文风景', '#rail');
  assert.deepEqual(await last(), params);
  await shot('results');
  await tab.setViewportSize({ width: 360, height: 580 });
  assert.deepEqual(
    await tab.evaluate(() =>
      [...document.querySelectorAll('#desk, #toolbar, .search, #page')]
        .filter((el) => el.getBoundingClientRect().right > innerWidth || el.clientWidth < el.scrollWidth)
        .map((el) => [el.id || el.className, el.clientWidth, el.scrollWidth])
    ),
    []
  );
  await click('筛选与分区');
  await shot('small');
  assert.ok(await tab.locator('.modal').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await click('重置');
  await click('应用筛选');
  assert.deepEqual(Object.fromEntries(await last()), { f_search: '风景', f_cats: '0' });
  await tab.locator('#query').fill('花园');
  await click('搜索', '#toolbar');
  assert.equal((await last()).get('f_search'), '花园');
  await tab.locator('#query').fill('');
  await shot('suggestions');
  await click('搜索历史', '.suggestions');
  await shot('history');
  await tab.locator('.hub-item').first().getByRole('button', { name: '删除此记录' }).click();
  assert.deepEqual(await stored('search'), ['风景', '山间小路', '灯塔']);
  await click('清空搜索历史');
  await click('清空');
  assert.equal(await stored('search'), null);
  await click('标签收藏', 'dialog');
  await click('追加到搜索框', 'dialog');
  assert.equal(await tab.locator('#query').inputValue(), 'artist:"atelier$"');
  assert.equal((await stored('quick')).length, 3);
});

test('历史关闭后不展示和新增，支持清空；Esc 仅收起建议', async (t) => {
  const { tab, click, stored, last } = await open(t, false);
  const query = tab.locator('#query');
  await query.fill('雨季');
  await query.press('Enter');
  assert.equal((await last()).get('f_search'), '雨季');
  await query.fill('');
  assert.doesNotMatch(await tab.locator('.suggestions').textContent(), /灯塔/);
  await query.press('Escape');
  assert.equal(await tab.locator('.suggestions').count(), 0);
  await tab.getByText('搜索结果', { exact: true }).waitFor();
  await click('历史与快捷搜索');
  assert.doesNotMatch(await tab.locator('.search-hub').textContent(), /灯塔/);
  assert.deepEqual(await stored('search'), ['山间小路', '灯塔']);
  await click('清空搜索历史');
  await click('清空');
  assert.equal(await stored('search'), null);
  assert.equal((await stored('quick')).length, 2);
});

test('从详情收藏标签，重命名后仍以完整命名空间精确搜索，删除不影响旧收藏', async (t) => {
  const { tab, click, stored, last } = await open(t);
  await tab.locator('.tile').first().click();
  await click('artist:blue river', '.tags');
  await click('收藏标签', 'dialog');
  await click('标签收藏', '#rail');
  await tab.locator('.hub-item').first().getByText('重命名').click();
  await tab.getByPlaceholder('显示名称').fill('蓝河');
  await click('保存');
  await click('蓝河', 'dialog');
  assert.equal((await last()).get('f_search'), 'artist:"blue river$"');
  await click('标签收藏', '#rail');
  await tab.locator('.hub-item').first().getByRole('button', { name: '删除' }).click();
  await click('删除', 'dialog');
  assert.deepEqual(
    (await stored('quick')).map((s) => s.query),
    ['风景', 'artist:"atelier$"']
  );
});

test('应用后重开仍保留搜索条件，不记住关键词；重置条件不会重置下载等其它设置', async (t) => {
  const { tab, click, last, stored } = await open(t, false);
  await click('筛选与分区');
  await tab.locator('.category-picker').getByRole('button', { name: 'Manga' }).click({ button: 'right' });
  await tab.getByLabel('画廊语言').selectOption('english');
  await tab.getByPlaceholder('最少页数').fill('23');
  await tab.getByPlaceholder('关键词或标签').fill('第一次');
  await click('应用筛选');
  await tab.waitForSelector('.tile');
  assert.deepEqual(await stored('filters.home'), { exclude: 1019, language: 'english', minPages: 23 });
  await tab.reload();
  await tab.waitForSelector('.tile');
  await tab.locator('#query').fill('第二次');
  await tab.locator('#query').press('Enter');
  const params = await last();
  assert.equal(params.get('f_search'), '第二次 language:"english"');
  assert.equal(params.get('f_spf'), '23');
  assert.equal(params.get('f_cats'), '1019');
  await click('重置筛选');
  assert.equal((await last()).get('f_search'), '第二次');
  assert.deepEqual(await stored('filters.home'), { exclude: 0 });
  assert.equal((await stored('prefs')).history, false);
});

test('无关键词也可固定筛选，键盘从建议重放时不沿用当前分类', async (t) => {
  const { tab, click, stored } = await open(t);
  await click('筛选与分区');
  await tab.locator('.category-picker').getByRole('button', { name: 'Manga' }).click({ button: 'right' });
  await tab.getByLabel('画廊语言').selectOption('english');
  await click('应用筛选');
  await click('固定搜索');
  assert.deepEqual((await stored('quick'))[0], {
    feed: 'home',
    query: '',
    exclude: 1019,
    language: 'english',
  });
  await click('Non-H', '.cats');
  await tab.keyboard.press('/');
  await tab.locator('#query').press('ArrowDown');
  await tab.keyboard.press('Enter');
  await tab.locator('.cats .current').filter({ hasText: '漫画' }).waitFor();
  assert.match(await tab.locator('.filter-summary').textContent(), /英语/);
  assert.deepEqual(await stored('search'), ['山间小路', '灯塔']);
});

test('隐图、版式与组合输入交错：搜索框节点、焦点、草稿和反向选区都保留', async (t) => {
  const { tab, click } = await open(t);
  const field = tab.locator('#query');
  await field.fill('山间小路 蓝色');
  await field.evaluate((el) => {
    window.draftInput = el;
    el.setSelectionRange(1, 5, 'backward');
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  });
  const check = async () =>
    assert.deepEqual(
      await field.evaluate((el) => [
        el === draftInput,
        el === document.activeElement,
        el.value,
        el.selectionStart,
        el.selectionEnd,
        el.selectionDirection,
      ]),
      [true, true, '山间小路 蓝色', 1, 5, 'backward']
    );
  for (const name of ['切换到列表', '显示封面与预览', '隐藏封面与预览', '切换到网格']) {
    await click(name, '#toolbar');
    await check();
  }
  await field.press('Enter');
  assert.equal(await tab.evaluate(() => requests.length), 1);
  await field.evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await check();
  await field.press('Escape');
  await click('Manga', '.cats');
  assert.equal(await field.inputValue(), '山间小路 蓝色');
  assert.equal(await field.evaluate((el) => el === draftInput), true);
});

test('搜索建议只展示 3 个固定、5 条历史和 7 个标签；组合输入和敏感词不查远端', async (t) => {
  const { tab } = await open(t);
  await tab.evaluate(async () => {
    const { configure, put } = await import('/library.js');
    const { Site } = await import('/site.js');
    configure({ suggest: true });
    const series = (type) => Array.from({ length: 12 }, (_, i) => 'art-' + type + i);
    put('search', series('recent'));
    put(
      'quick',
      series('quick').map((query) => ({ query }))
    );
    window.suggestionsSent = [];
    Site.prototype.suggest = async (part) => {
      suggestionsSent.push(part);
      return series('tags');
    };
  });
  const query = tab.locator('#query');
  await query.fill('art');
  await tab.locator('.suggestion').nth(14).waitFor();
  const hints = await tab.locator('.suggestion').allTextContents();
  assert.deepEqual(
    ['quick', 'recent', 'tags'].map((key) => hints.filter((x) => x.includes(key)).length),
    [3, 5, 7]
  );
  await query.evaluate((field) =>
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
  );
  await query.fill('artist');
  await tab.waitForTimeout(460);
  await query.evaluate((field) =>
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
  );
  await query.fill('favnote:private');
  await tab.waitForTimeout(460);
  assert.deepEqual(await tab.evaluate(() => suggestionsSent), ['art']);
  await query.press('Escape');
  assert.equal(await tab.locator('.suggestions').count(), 0);
});
