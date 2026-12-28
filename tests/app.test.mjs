import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '../.work/node_modules/playwright-core/index.mjs';

// 通过 Asako 自己的 SDK 驱动完整界面。替换的是 WebView 消息端口，所有书目和图片均为本地合成。
const colors = {
  canvas: '#ece9e2',
  chrome: '#f4f2ec',
  surface: '#faf9f5',
  elevated: '#ffffff',
  line: '#e2ddd2',
  ink: '#1e1d1a',
  muted: '#6a655d',
  accent: '#2b627a',
  soft: '#e3eef3',
};
const dark = {
  canvas: '#131417',
  chrome: '#191b20',
  surface: '#1f2229',
  elevated: '#262a33',
  line: '#2b2f3a',
  ink: '#ecebe6',
  muted: '#9298a6',
  accent: '#5b9ec2',
  soft: '#273947',
};
const titles = [
  '夏天的尾巴 · 海边的铁道',
  '四季日和 02',
  '群山之间',
  '海岸线画集 2024',
  '关于颜色的旅行笔记',
  '生活在这里',
  '日落前的风',
  '水彩练习 · 旅行途中',
  '北国纪行',
  '明日的风景',
];
const list =
  '<table class="itg">' +
  titles
    .map(
      (s, i) => `<tr><td><div class="cn">Non-H</div>
<div class="glthumb"><img data-src="https://ehgt.org/t/${i}.jpg"></div>
<div id="posted_${i}">2025-02-01</div><div class="ir" style="background-position:-16px -21px;"></div>
<div class="glname"><a href="/g/${i + 1}/afecef1234/"><div class="glink">${s}</div></a><div class="gt" title="language:chinese"></div></div>
<div class="gl4c"><div><a href="/uploader/a">Atelier</a></div><div>7 pages</div></div></td></tr>`,
    )
    .join('') +
  '</table>';
const detail = `<h1 id="gn">${titles[0]}</h1><h1 id="gj">夏の終わり</h1>
<div id="gd1"><img src="https://ehgt.org/t/0.jpg"></div>
<div id="gdn"><a>Atelier</a></div><div id="gdc"><div class="cs">Non-H</div></div><div id="gdd"><table>
<tr><td>Length:</td><td>7 pages</td></tr><tr><td>File Size:</td><td>5.2 MB</td></tr><tr><td>Language:</td><td>Chinese</td></tr>
<tr><td>Posted:</td><td>2025-02-01</td></tr><tr><td>Favorited:</td><td>101 times</td></tr></table></div>
<div id="rating_label">Average: 4.56</div><div id="rating_count">35</div>
<div id="taglist"><div id="td_artist:atelier"></div><div id="td_language:chinese"></div><div id="td_other:artbook"></div></div>
<div id="gdt">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<a href="/s/afecef1234/1-${n}"><img src="https://ehgt.org/t/${n}.jpg"></a>`).join('')}</div>`;
const file = async (name) => readFile(name, 'utf8');
async function mount(t, web = false, shared = false, legacy = false, language = 'zh-CN') {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ locale: language, viewport: { width: 1220, height: 820 } });
  tab.setDefaultTimeout(4000);
  const errors = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  tab.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await tab.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    const name = u.pathname.slice(1);
    if (u.host !== 'asako.invalid' || !/^\w+\.(html|css|js|svg)$/.test(name)) return route.abort();
    return route.fulfill({
      body: await file(name),
      contentType: { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' }[
        name.split('.')[1]
      ],
    });
  });
  const sdk = await file('../Asako-View/crates/asakoview-app/src/extensions/sdk.js');
  const buffers = shared
    ? 'window.released=0;window.chrome.webview.releaseBuffer=()=>window.released++;'
    : '';
  await tab.addInitScript({ content: `window.chrome.webview=new EventTarget();` + buffers + sdk });
  // 在模块初始化读取本地设置之前模拟升级前的分类与代理配置。
  if (web)
    await tab.addInitScript(() => {
      if (!localStorage.getItem('shiori.1.prefs'))
        localStorage.setItem('shiori.1.prefs', JSON.stringify({ exclude: 767, proxy: 'direct' }));
    });
  if (legacy)
    await tab.addInitScript((title) => {
      localStorage.setItem('shiori.1.prefs', JSON.stringify({ start: 'shelf', size: 145 }));
      const item = { site: 'eh', gid: 1, token: 'afecef1234', title, pages: 7 };
      localStorage.setItem('shiori.1.b.eh-1-afecef1234', JSON.stringify({ item, shelf: '插画', added: 42 }));
    }, titles[0]);
  await tab.goto('https://asako.invalid/index.html', { waitUntil: 'commit' });
  await tab.waitForLoadState('domcontentloaded');
  const initHost = () =>
    tab.evaluate(
      ({ colors, list, detail, web, shared }) => {
        const port = window.chrome.webview;
        const dispatch = (window.send = (data) => port.dispatchEvent(new MessageEvent('message', { data })));
        const sample = (n) => {
          const canvas = document.createElement('canvas');
          canvas.width = 480;
          canvas.height = 660;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = ['#367991', '#d59164', '#588078', '#716297', '#cc7941'][n % 5];
          ctx.fillRect(0, 0, 480, 660);
          ctx.fillStyle = '#ffedc9';
          ctx.beginPath();
          ctx.arc(295, 190 + n * 9, 70, 0, 2 * Math.PI);
          ctx.fill();
          ctx.fillStyle = '#122b4b88';
          ctx.beginPath();
          ctx.lineTo(0, 380);
          ctx.lineTo(260, 248 + n * 9);
          ctx.lineTo(480, 500);
          ctx.lineTo(480, 660);
          ctx.lineTo(0, 660);
          ctx.fill();
          ctx.font = '32px serif';
          ctx.fillStyle = '#fff';
          ctx.fillText('STUDY  /  ' + (n + 1), 36, 578);
          const base64 = canvas.toDataURL('image/png').split(',')[1];
          return { base64, size: atob(base64).length, mime: 'image/png' };
        };
        const cache = new Map();
        window.calls = [];
        let signedIn = false,
          pending,
          favorite = null;
        window.signOutElsewhere = () => {
          signedIn = false;
          window.dispatchEvent(new StorageEvent('storage', { key: 'shiori.1.session-change' }));
        };
        window.completeWeb = (ok, error) => {
          if (!pending) throw Error('当前没有待处理的网页登录');
          if (ok) signedIn = true;
          dispatch({ type: 'reply', id: pending, data: { ok: true }, error });
          pending = null;
        };
        // 模拟宿主异步归还共享缓冲区；实际的分块、取消、字节复制和释放仍由 SDK 与扩展完成。
        window.blocks = [];
        window.peak = 0;
        let active = 0;
        port.postMessage = ({ data: m, id, type, assetId, offset, length }) => {
          if (type === 'read_asset') {
            window.peak = Math.max(window.peak, ++active);
            window.blocks.push([assetId, offset, length]);
            setTimeout(() => {
              --active;
              const buffer = new Uint8Array(length).fill(Number(assetId.slice(6)) + (offset ? 10 : 0)).buffer;
              port.dispatchEvent(
                Object.assign(new Event('sharedbufferreceived'), {
                  additionalData: { type: 'asako:bytes', id },
                  getBuffer: () => buffer,
                }),
              );
            }, 15);
            return;
          }
          if (type === 'cancel' && id === pending) window.cancelled = true;
          if (type !== 'invoke') return;
          const { password, cookie, ...fields } = m;
          window.calls.push(cookie ? { ...fields, cookie: true } : fields);
          if (m.op === 'web_login') {
            pending = id;
            return;
          }
          if (m.op === 'text' && m.url.startsWith('https://exhentai.org/') && !signedIn && !m.cookie) {
            dispatch({ type: 'reply', id, error: 'Runtime error: ExHentai 未确认访问权限 (line 314)' });
            return;
          }
          if (m.op === 'login') {
            setTimeout(
              () =>
                dispatch({
                  type: 'reply',
                  id,
                  error: 'Runtime error: 论坛要求网页验证，请在官方登录页完成验证。 (line 12)',
                }),
              6,
            );
            return;
          }
          let data = null;
          if (m.op === 'text') data = m.url.includes('/g/') ? detail : list;
          if (m.op === 'text' && window.autoPages) {
            const url = new URL(m.url);
            if (url.pathname === '/' && url.searchParams.has('next')) {
              if (!window.nextTried) {
                window.nextTried = true;
                return dispatch({ type: 'reply', id, error: 'Timeout' });
              }
              data = list.replace('/g/1/', '/g/11/').replace('夏天的尾巴 · 海边的铁道', '远山与云');
            } else if (url.pathname === '/') {
              data += '<a id="unext" href="?next=10">下一页</a>';
            } else if (url.pathname.startsWith('/g/')) {
              const second = url.searchParams.get('p') === '1';
              const start = second ? 19 : 1;
              data =
                detail.split('<div id="gdt">')[0].replace('7 pages', '36 pages') +
                '<div id="gdt">' +
                Array.from(
                  { length: 18 },
                  (_, i) =>
                    '<a href="/s/afecef1234/1-' +
                    (start + i) +
                    '"><img src="https://ehgt.org/t/' +
                    (start + i) +
                    '.jpg"></a>',
                ).join('') +
                '</div>';
            }
          }
          if (m.url?.includes('/favorites.php')) {
            const change = m.url.includes('?inline_set=fs_f');
            const ordered = change && !window.rejectOrder;
            data =
              '<div class="searchnav"><select><option selected>' +
              (ordered ? 'Favorited Time' : 'Published Time') +
              '</option></select></div>' +
              list;
            if (window.manyFavorites) {
              const offset = Number(new URL(m.url).searchParams.get('next') || 0);
              data = data
                .replace(/\/g\/(\d+)\//g, (_, gid) => '/g/' + (Number(gid) + offset) + '/')
                .replace(/class="glink">/g, '$&' + offset + ' · ');
              if (offset < 30)
                data += '<a id="unext" href="/favorites.php?next=' + (offset + 10) + '">下一页</a>';
            }
            if (change && window.holdOrder) {
              window.finishOrder = () => dispatch({ type: 'reply', id, data });
              return;
            }
          }
          if (m.url?.includes('/g/1/') && favorite)
            data += `<div id="fav"><div class="i" style="background-position:0px -${favorite.favcat * 19 + 2}px"></div><a id="favoritelink">收藏夹 ${favorite.favcat}</a></div>`;
          if (m.json?.method === 'gdata')
            data = JSON.stringify({
              gmetadata: m.json.gidlist.map(([gid, token]) => ({
                gid,
                token,
                filecount: '7',
                tags: [gid === 1 ? 'artist:atelier' : 'artist:atelier studio', 'language:chinese'],
              })),
            });
          // 收藏夹只在本次测试页面内存中存在。先读分组与备注，再提交并重新打开核对。
          if (m.url?.includes('/gallerypopups.php')) {
            if (m.form) {
              favorite = m.form.favcat === 'favdel' ? null : m.form;
              data = '<p id="favorite-saved">ok</p>';
            } else if (window.failFavoriteRead) {
              window.failFavoriteRead = false;
              dispatch({ type: 'reply', id, error: 'Timeout' });
              return;
            } else {
              // 新建时站点也会默认勾选 0 号收藏夹，不能误判成已收藏。
              const action = favorite
                ? '<input type="radio" name="favcat" value="favdel">'
                : '<input name="apply" value="Add to Favorites">';
              data = `<div id="galpop"><input type="radio" name="favcat" value="${favorite?.favcat ?? 0}" checked>
              ${action}<textarea name="favnote">${favorite?.favnote || ''}</textarea></div>`;
            }
          }
          if (m.op === 'logout') signedIn = false;
          if (m.op === 'status' || m.op === 'logout')
            data = {
              loggedIn: !!m.cookie || signedIn,
              ex: !!m.cookie,
              member: m.cookie ? '123' : signedIn ? '456' : '',
            };
          if (m.op === 'thumb') data = sample(+m.url.match(/(\d+)\.jpg/)[1]);
          if (m.op === 'scan') data = Array.from(cache.keys());
          if (m.op === 'chunk') data = cache.get(m.page) || null;
          if (m.op === 'asset') {
            data = { id: 'asset-' + m.page, size: 1048576 + 11, mime: 'image/png' };
            window.onRegister?.(m.page);
          }
          if (m.op === 'gallery') data = { count: m.count, start: m.start, offline: m.offline };
          if (m.op === 'chooseDownloadDir') window.custom = true;
          if (m.op === 'resetDownloadDir') window.custom = false;
          if (m.op === 'chooseBookDir' && !window.cancelOnce) {
            window.onceDir = 'E:\\单次下载';
            data = { custom: true, path: window.onceDir };
          }
          if (m.op === 'prepareBook') {
            if (m.migrate || window.savedDir === undefined) {
              window.savedDir = window.onceDir || (window.custom ? 'D:\\画册' : '');
              window.onceDir = '';
            }
            data = { custom: !!window.savedDir, path: window.savedDir || 'C:\\ASV\\pages' };
          }
          if (['downloadDir', 'resetDownloadDir', 'chooseDownloadDir', 'openDir'].includes(m.op))
            data = { custom: !!window.custom, path: window.custom ? 'D:\\画册' : 'C:\\ASV\\pages' };
          if (m.op === 'download') {
            if (window.pauseTransfers) return;
            cache.set(m.page, sample(m.page - 1));
            data = { size: cache.get(m.page).size };
          }
          setTimeout(() => dispatch({ type: 'reply', id, data }), m.op === 'download' ? 60 : 6);
        };
        dispatch({ type: 'asako:visibility', active: true });
        dispatch({
          type: 'init',
          colors,
          capabilities: { web_login: web, read_bytes: shared, read_asset: shared, capture_session: web },
        });
      },
      { colors, list, detail, web, shared },
    );
  await initHost();
  const click = (name, root = 'body') => tab.locator(root).getByRole('button', { name, exact: true }).click();
  const shot = async (name) => {
    await tab.waitForTimeout(320);
    await tab.screenshot({ path: '.work/' + name + '.png' });
  };
  await tab.waitForSelector(legacy ? '.empty' : '.tile img[src]');
  return { tab, click, shot, errors, initHost };
}

// 从系统语言启动，测试实际界面，不通过替换 DOM 文案制作截图。模拟站点的书名
// 在所有语言下应逐字保留；截图只含测试数据，不能放入任何真实登录信息。
const languages = [
  ['zh-CN', 'zh', '设置', '登录', '取消', '云端收藏', '更多下载选项', '另存为…', '开始阅读'],
  [
    'en-US',
    'en',
    'Settings',
    'Sign in',
    'Cancel',
    'Favorites',
    'More download options',
    'Save as…',
    'Start reading',
  ],
  [
    'ja-JP',
    'ja',
    '設定',
    'ログイン',
    'キャンセル',
    'お気に入り',
    'ダウンロードのその他の操作',
    '名前を付けて保存…',
    '読む',
  ],
];
for (const [system, lang, settings, login, cancel, favorites, more, save, start] of languages)
  test('跟随系统、登录和下载演示，切换语言保留书名和查询：' + lang, async (t) => {
    const { tab, click, errors, initHost } = await mount(t, true, false, false, system);
    const tag = lang === 'zh' ? 'zh-CN' : lang;
    const check = async () => {
      assert.equal(await tab.locator('html').getAttribute('lang'), tag);
      assert.equal(await tab.locator('.tile').first().locator('strong').innerText(), titles[0]);
      assert.equal(await tab.getByRole('button', { name: favorites, exact: true }).count(), 1);
    };
    await check();
    const capture = async (name, selector) => {
      await tab.waitForTimeout(240);
      const path = '.work/demo-' + name + '-' + lang + '.png';
      if (selector) await tab.locator(selector).screenshot({ path, style: '#shell{visibility:hidden}' });
      // 登录结果已经反映在侧栏，截图不保留瞬时通知，避免它遮挡书目。
      else await tab.screenshot({ path, style: '#notice{visibility:hidden}' });
    };
    await click(login, '#rail');
    await capture('login', 'dialog');
    await click(cancel, 'dialog');
    await tab.locator('.tile').first().click();
    await tab.waitForSelector('.preview img[src]');
    await tab.getByRole('button', { name: start, exact: true }).waitFor();
    await click(more);
    await tab.getByRole('menuitem', { name: save, exact: true }).waitFor();
    await capture('download');
    await tab.keyboard.press('Escape');
    await tab.keyboard.press('Backspace');
    await tab.waitForSelector('.tile');
    const q = 'artist:"旅行" $& {0}';
    await tab.locator('#query').fill(q);
    await click(settings, '#rail');
    const choice = tab.locator('#ui-language');
    assert.equal(await choice.inputValue(), 'auto');
    await capture('settings', 'dialog');
    const override = lang === 'en' ? 'ja' : 'en';
    await choice.selectOption(override);
    assert.equal(await tab.locator('html').getAttribute('lang'), override);
    assert.equal(await tab.locator('#query').inputValue(), q);
    assert.equal(await tab.locator('dialog h2').innerText(), override === 'en' ? 'Settings' : '設定');
    await tab.reload({ waitUntil: 'domcontentloaded' });
    await initHost();
    await tab.waitForSelector('.tile');
    assert.equal(await tab.locator('html').getAttribute('lang'), override);
    await click(override === 'en' ? 'Settings' : '設定', '#rail');
    await choice.selectOption('auto');
    await tab.setViewportSize({ width: 360, height: 670 });
    await tab.waitForTimeout(120);
    assert.ok(await tab.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await tab.locator('dialog .modal header button').click();
    await tab.setViewportSize({ width: 1220, height: 820 });
    await tab.waitForSelector('.tile');
    await check();
    const [block, category, open, account, order] = {
      zh: ['全局屏蔽', '分类', '打开登录窗口', '管理账号', '收藏日期'],
      en: ['Blocklist', 'Categories', 'Open sign-in window', 'Manage account', 'Date added'],
      ja: ['ブロック設定', 'カテゴリー', 'ログイン画面を開く', 'アカウント管理', '登録日'],
    }[lang];
    await click(block, '#rail');
    await click(category, 'dialog .rule-tabs');
    await tab.locator('.blocked-categories input').last().check();
    await capture('block', 'dialog');
    await tab.locator('dialog .modal header button').click();
    await click(login, '#rail');
    await click(open, 'dialog');
    await tab.evaluate(() => completeWeb(true));
    await tab.getByRole('button', { name: account, exact: true }).waitFor();
    await click(favorites, '#rail');
    await click(order, '.favorite-sort');
    await tab.getByRole('button', { name: order, pressed: true }).waitFor();
    await tab.waitForSelector('.tile img[src]');
    await capture('favorites');
    assert.deepEqual(errors, []);
  });

test('连续浏览：延迟加载下一页、超时重试、跨页去重、预览自动展开并恢复位置', async (t) => {
  const { tab, click, errors } = await mount(t);
  await tab.setViewportSize({ width: 700, height: 540 });
  await tab.evaluate(() => (window.autoPages = true));
  await tab.locator('#query').fill('山');
  await tab.locator('#query').press('Enter');
  await tab.waitForSelector('.stream-end', { state: 'attached' });
  assert.equal(await tab.locator('.tile').count(), 10);
  assert.equal(await tab.evaluate(() => window.nextTried), undefined);
  await tab.evaluate(() => (document.querySelector('#page').scrollTop = 5000));
  await click('重试', '.stream-end');
  await tab.locator('.tile').nth(10).waitFor();
  assert.equal(await tab.locator('.tile').count(), 11);
  assert.equal(await tab.locator('.tile').last().getByText('远山与云').count(), 1);
  const scroll = await tab.locator('#page').evaluate((el) => el.scrollTop);
  assert.ok(scroll > 500);
  await tab.locator('.tile').first().click();
  await tab.waitForSelector('.preview');
  assert.equal(await tab.locator('.preview').count(), 18);
  await tab.evaluate(() => (document.querySelector('#page').scrollTop = 6000));
  await tab.locator('.preview').nth(35).waitFor();
  assert.equal(await tab.locator('.preview').last().innerText(), '36');
  assert.equal(await tab.evaluate(() => calls.filter((m) => m.url?.includes('p=1')).length), 1);
  await tab.locator('.preview').last().click();
  await tab.waitForSelector('.er-stage [data-page="36"] img');
  await tab.locator('[data-r="back"]').click();
  assert.equal(await tab.locator('.preview').count(), 36);
  assert.ok(await tab.locator('#page').evaluate((el) => el.scrollTop > 500));
  await click('返回', '#toolbar');
  await tab.locator('.tile').nth(10).waitFor();
  assert.equal(await tab.locator('.tile').count(), 11);
  assert.deepEqual(errors, []);
});

test('全局分类屏蔽和重置独立于普通搜索条件', async (t) => {
  const { tab, click, shot, errors } = await mount(t);
  await click('全局屏蔽', '#rail');
  await click('分类', 'dialog');
  await tab.getByRole('checkbox', { name: '非成人' }).check();
  await shot('category150');
  await click('保存规则');
  await tab.getByText('本页内容已全部屏蔽').waitFor();
  await click('全局屏蔽', '#rail');
  await tab.locator('dialog .rule-tabs button').filter({ hasText: '分类' }).click();
  await click('全部取消', 'dialog');
  await click('保存规则');
  await tab.waitForSelector('.tile');
  assert.equal(await tab.locator('.tile').count(), 10);
  assert.deepEqual(errors, []);
});

test('云端收藏升序滚到底只补下一批，重排后不跟着列表底部连续请求', async (t) => {
  const { tab, click, errors } = await mount(t, true);
  await tab.setViewportSize({ width: 920, height: 540 });
  await click('登录');
  await click('打开登录窗口');
  await tab.evaluate(() => {
    window.manyFavorites = true;
    completeWeb(true);
  });
  await tab.getByRole('button', { name: '管理账号' }).waitFor();
  await click('云端收藏', '#rail');
  await click('降序');
  await tab.locator('#page').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await tab.locator('.tile').nth(19).waitFor();
  await tab.getByText('仅对已合并的 2 页排序').waitFor();
  assert.deepEqual(
    await tab.locator('.tile strong').allTextContents(),
    [10, 0].flatMap((n) => [...titles].reverse().map((t) => n + ' · ' + t)),
  );
  assert.ok(
    await tab.locator('#page').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight > 430),
  );
  await tab.locator('#page').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await tab.locator('.tile').nth(29).waitFor();
  assert.equal(await tab.locator('.tile').count(), 30);
  assert.deepEqual(errors, []);
});

test('真实 SDK：排序不弹窗、切换中能取消、失败保留卡片、成功只调用一次，换序复用图片节点', async (t) => {
  const { tab, click, shot, errors } = await mount(t, true);
  await click('登录');
  await click('打开登录窗口');
  await tab.evaluate(() => completeWeb(true));
  await tab.getByRole('button', { name: '管理账号' }).waitFor();
  await click('云端收藏', '#rail');
  await tab.locator('.tools select').selectOption('f0');
  await tab.getByRole('button', { name: '发布日期', pressed: true }).waitFor();
  await tab.locator('#query').fill('云与海');
  await tab.locator('#query').press('Enter');
  await tab.getByRole('button', { name: '发布日期', pressed: true }).waitFor();
  const names = () => tab.locator('.tile strong').allTextContents();
  await tab.evaluate(() => (window.holdOrder = true));
  await click('收藏日期');
  await tab.locator('.favorite-sort [aria-busy=true]').waitFor();
  assert.equal(await tab.locator('dialog[open]').count(), 0);
  await click('收藏日期');
  await click('阅读日期');
  await tab.evaluate(() => {
    window.finishOrder();
    window.holdOrder = false;
    window.rejectOrder = true;
  });
  assert.equal(await tab.locator('.favorite-sort .active').innerText(), '阅读日期');
  assert.equal(await tab.evaluate(() => calls.filter((m) => m.url?.includes('inline_set')).length), 1);
  await click('收藏日期');
  await tab
    .locator('.favorite-scope')
    .getByText(/保留当前列表/)
    .waitFor();
  assert.deepEqual(await names(), titles);
  assert.equal(await tab.locator('dialog[open]').count(), 0);
  await tab.evaluate(() => {
    window.rejectOrder = false;
    calls.length = 0;
  });
  await click('重试', '.favorite-scope');
  await tab.getByRole('button', { name: '收藏日期', pressed: true }).waitFor();
  await tab.locator('.tile img[src]').first().waitFor();
  await tab.evaluate(() => ((window.firstImage = document.querySelector('.tile img')), true));
  await click('降序');
  assert.deepEqual(await names(), [...titles].reverse());
  await click('阅读日期');
  await click('发布日期');
  await click('收藏日期');
  assert.deepEqual(await names(), [...titles].reverse());
  await click('升序');
  assert.deepEqual(await names(), titles);
  assert.ok(await tab.evaluate(() => document.querySelector('.tile img') === window.firstImage));
  const req = await tab.evaluate(() => calls.filter((m) => m.op === 'text'));
  assert.equal(req.length, 1);
  assert.equal(req[0].captureSession, true);
  assert.deepEqual(Object.fromEntries(new URL(req[0].url).searchParams), {
    inline_set: 'fs_f',
    f_search: '云与海',
    favcat: '0',
  });
  assert.equal(await tab.locator('.tools select').inputValue(), 'f0');
  await shot('sort141');
  assert.deepEqual(errors, []);
});

test('真实 SDK：共享读取串行、前台翻页优先、取消登记时仍回收资源', async (t) => {
  const { tab, errors } = await mount(t, false, true);
  const result = await tab.evaluate(async (colors) => {
    send({ type: 'context', colors });
    const { Book } = await import('/library.js');
    const book = new Book({ site: 'eh', gid: '1', token: 'afecef1234', pages: 3 });
    const reading = book.load(1, { prefetch: true });
    const current = book.load(2);
    const cancelled = new AbortController();
    // 让取消准确发生在登记已发出、编号还未返回的间隙，不依赖轮询和机器速度。
    window.onRegister = (page) => {
      if (page === 3) cancelled.abort();
    };
    const obsolete = book.load(3, { signal: cancelled.signal }).catch((e) => e.name);
    const blobs = await Promise.all([reading, current]);
    const samples = await Promise.all(
      blobs.map(async (b) => {
        const a = new Uint8Array(await b.arrayBuffer());
        return [b.type, b.size, a[0], a.at(-1)];
      }),
    );
    return { samples, cancel: await obsolete, blocks, peak, released };
  }, dark);
  assert.deepEqual(result.samples, [
    ['image/png', 1048587, 1, 11],
    ['image/png', 1048587, 2, 12],
  ]);
  assert.equal(result.cancel, 'AbortError');
  assert.equal(result.peak, 1);
  assert.equal(result.released, 4);
  assert.deepEqual(
    result.blocks.map((x) => x[2]).sort((a, b) => a - b),
    [11, 11, 1048576, 1048576],
  );
  assert.equal(result.blocks.at(-1)[0], 'asset-1');
  await tab.waitForFunction(() => calls.filter((c) => c.op === 'release').length === 3);
  assert.deepEqual(
    await tab.evaluate(() =>
      calls
        .filter((c) => c.op === 'release')
        .map((c) => c.id)
        .sort(),
    ),
    ['asset-1', 'asset-2', 'asset-3'],
  );
  assert.equal(await tab.evaluate(() => calls.some((c) => c.op === 'chunk')), false);
  assert.deepEqual(errors, []);
});

test('真实 SDK：跨站切换、标签收藏与全局精确过滤，回看时不重复查元数据', async (t) => {
  const { tab, click, shot, errors } = await mount(t);
  await tab.locator('.tile').first().click();
  await tab.getByText('artist:atelier', { exact: true }).first().click();
  await click('收藏标签', 'dialog');
  await click('标签收藏', '#rail');
  await tab.locator('dialog').getByText('artist:atelier', { exact: true }).first().waitFor();
  await shot('tags14');
  await click('关闭', 'dialog');
  await click('返回', '#toolbar');
  await click('全局屏蔽', '#rail');
  await tab.getByLabel('标签屏蔽规则').fill(' Artist:Atelier ');
  await shot('rules14');
  await click('保存规则');
  await tab.waitForSelector('.list-notice button');
  assert.equal(await tab.locator('button.tile').count(), 9);
  assert.equal(await tab.locator('.tile').filter({ hasText: titles[0] }).count(), 0);
  await click('切换到列表');
  await tab.waitForSelector('.list-notice button');
  assert.equal(await tab.evaluate(() => calls.filter((c) => c.json?.method === 'gdata').length), 1);
  await click('设置');
  await click('切换到 ExHentai', 'dialog');
  await tab.getByText('登录后访问 ExHentai').waitFor();
  await click('切换到 E-Hentai', '#rail');
  await tab.waitForSelector('.list-notice button');
  assert.equal(await tab.locator('button.tile').count(), 9);
  assert.deepEqual(errors, []);
});

test('旧版分组只读找回，启动设置改指云端，不上传已有记录', async (t) => {
  const { tab, click, errors } = await mount(t, false, false, true);
  await tab.getByText('登录后查看云端收藏').waitFor();
  const prefs = await tab.evaluate(() => JSON.parse(localStorage.getItem('shiori.1.prefs')));
  assert.equal(prefs.start, 'favorites');
  assert.equal(prefs.size, 145);
  await click('设置');
  await click('查看旧版收藏记录');
  await click('插画');
  assert.equal(await tab.locator('.tile').count(), 1);
  assert.equal(await tab.locator('.tile .flag').count(), 0);
  assert.ok(!(await tab.evaluate(() => calls.some((c) => c.op === 'text'))));
  await tab.locator('.tile').click();
  await click('收藏', '#page');
  await click('取消', 'dialog');
  assert.ok(!(await tab.evaluate(() => calls.some((c) => c.form))));
  const record = await tab.evaluate(() => JSON.parse(localStorage.getItem('shiori.1.b.eh-1-afecef1234')));
  assert.equal(record.shelf, '插画');
  assert.equal(record.added, 42);
  assert.deepEqual(errors, []);
});

test('另存为只选本书的目录：取消不建任务，确认不动默认设置，插件和 Asako 直接读本地', async (t) => {
  const { tab, click, shot, errors } = await mount(t, true, true);
  await click('下载管理', '#rail');
  await click('选择文件夹');
  await tab.getByText('D:\\画册', { exact: true }).waitFor();
  await click('最新发布', '#rail');
  await tab.locator('.tile').first().click();
  await tab.waitForSelector('.preview img[src]');
  await click('更多下载选项');
  const save = tab.getByRole('menuitem', { name: '另存为…' });
  await save.waitFor();
  await shot('save-as151');
  await tab.keyboard.press('Escape');
  assert.ok(!(await save.isVisible()));
  await click('更多下载选项');
  await click('更多下载选项');
  assert.ok(!(await save.isVisible()));
  await tab.setViewportSize({ width: 370, height: 690 });
  await tab.evaluate(() => {
    window.cancelOnce = true;
  });
  await click('更多下载选项');
  await save.waitFor();
  const rect = await save.boundingBox();
  assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 370 && rect.y + rect.height <= 690);
  await shot('save-as-small151');
  await save.click();
  await tab.waitForSelector('#download-book:enabled');
  assert.equal(await tab.locator('.job').count(), 0);
  assert.equal(
    await tab.evaluate(() => calls.some((m) => m.op === 'prepareBook' || m.op === 'download')),
    false,
  );
  await tab.setViewportSize({ width: 1220, height: 820 });
  await tab.evaluate(() => {
    window.cancelOnce = false;
  });
  await tab.getByRole('button', { name: '更多下载选项' }).press('ArrowDown');
  await save.click();
  await tab.getByRole('button', { name: '已下载' }).waitFor();
  assert.deepEqual(
    await tab.evaluate(() => [
      window.savedDir,
      calls.filter((m) => m.op === 'chooseDownloadDir').length,
      calls.filter((m) => m.op === 'chooseBookDir').length,
      calls.filter((m) => m.op === 'prepareBook').map((m) => [m.legacy, m.migrate]),
      calls.filter((m) => m.op === 'download').length,
    ]),
    ['E:\\单次下载', 1, 2, [[false, false]], 7],
  );
  await click('已下载');
  await tab.getByText('D:\\画册', { exact: true }).waitFor();
  await tab
    .locator('.job')
    .getByText(/自选目录/)
    .waitFor();
  assert.equal(await tab.getByRole('button', { name: '移动到下载目录' }).count(), 0);
  await tab.evaluate(() => {
    calls.length = 0;
  });
  await click('阅读', '.book-row');
  await tab.waitForSelector('.er-stage img');
  assert.ok(await tab.evaluate(() => calls.some((m) => m.op === 'chunk')));
  assert.ok(await tab.evaluate(() => !calls.some((m) => ['asset', 'download', 'text'].includes(m.op))));
  await tab.locator('[data-r="back"]').click();
  await click('Asako');
  await tab.locator('dialog').waitFor({ state: 'hidden' });
  assert.ok(await tab.evaluate(() => calls.some((m) => m.op === 'gallery' && m.offline)));
  await click('删除下载');
  await tab.getByText(/不删除自选目录/).waitFor();
  await click('取消', 'dialog');
  assert.deepEqual(errors, []);
});

test('真实 SDK：首次打开、搜索、收藏、阅读、离线续传、浅深色、站点切换和小窗', async (t) => {
  const { tab, click, shot, errors } = await mount(t);
  assert.equal(await tab.title(), 'ASV-Hentai');
  assert.equal(await tab.locator('.brand strong').textContent(), 'ASV-Hentai');
  assert.equal(
    await tab.locator('.logo path').getAttribute('d'),
    (await file('plugin.toml')).match(/icon = "([^"]+)"/)[1],
  );
  assert.equal(await tab.getByRole('button', { name: '我的收藏' }).count(), 0);
  assert.equal(await tab.locator('.intro,#welcome').count(), 0);
  assert.deepEqual(await tab.evaluate(() => calls.slice(0, 2).map((c) => c.op)), ['status', 'text']);
  assert.equal(await tab.locator('.tile').count(), 10);
  await shot('library');
  await click('Non-H', '.cats');
  await tab.waitForSelector('.tile img[src]');
  assert.ok(await tab.evaluate(() => calls.some((c) => c.url?.includes('f_cats=767'))));
  await click('筛选与分区');
  await tab.locator('input[placeholder="最少页数"]').fill('3');
  await click('应用筛选');
  await tab.waitForSelector('.tile img[src]');
  assert.ok(await tab.evaluate(() => calls.some((c) => c.url?.includes('f_spf=3'))));
  await tab.locator('#query').fill('landscape');
  await tab.locator('#query').press('Enter');
  await click('固定搜索');
  await tab.locator('.tile').first().click();
  await tab.waitForSelector('.preview img[src]');
  await shot('detail');
  await click('收藏');
  await tab.getByPlaceholder('论坛密码').waitFor();
  await click('取消', 'dialog');
  assert.ok(!(await tab.evaluate(() => calls.some((c) => c.url?.includes('gallerypopups')))));
  // 此用例要在下载进行中验证暂停，不让预读提前缓存整套七页样本。
  await tab.evaluate(async () => (await import('/library.js')).configure({ preload: 0 }));
  await click('开始阅读');
  await tab.waitForSelector('.er-stage img');
  await tab.keyboard.press('ArrowRight');
  await tab.keyboard.press('b');
  await shot('reading');
  await tab.locator('[data-r="back"]').click();
  await tab.evaluate(() => {
    window.pauseTransfers = true;
  });
  await click('下载', '.synopsis');
  await click('下载管理', '#rail');
  await shot('jobs');
  await click('暂停');
  await tab.evaluate(() => {
    window.pauseTransfers = false;
  });
  await click('选择文件夹');
  await tab.getByText('D:\\画册', { exact: true }).waitFor();
  await click('继续');
  await click('Asako');
  await tab.locator('dialog').waitFor({ state: 'hidden' });
  assert.equal(await tab.evaluate(() => calls.find((c) => c.op === 'gallery').count), 7);
  assert.ok(await tab.evaluate(() => calls.find((c) => c.op === 'gallery').offline));
  assert.equal(await tab.evaluate(() => calls.some((c) => c.op === 'exportBook')), false);
  await click('移动到下载目录');
  await click('移动', 'dialog');
  await tab
    .locator('.job')
    .getByText(/自选目录/)
    .waitFor();
  assert.equal(await tab.evaluate(() => calls.filter((c) => c.op === 'prepareBook' && c.migrate).length), 1);
  await click('打开所在目录');
  assert.ok(await tab.evaluate(() => calls.find((c) => c.op === 'openDir')?.prefix));
  await click('检查并补全缺页');
  await tab.getByText(/本机文件完整/).waitFor();
  assert.equal(await tab.evaluate(() => calls.some((c) => c.op === 'exportBook')), false);
  await shot('saved151');
  await tab.setViewportSize({ width: 360, height: 720 });
  assert.ok(await tab.locator('#page').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await shot('jobs-narrow151');
  await tab.setViewportSize({ width: 1220, height: 820 });
  await tab.locator('dialog').waitFor({ state: 'hidden' });
  await click('书签', '#rail');
  assert.equal(await tab.locator('.row-body .active').count(), 1);
  await click('设置');
  assert.equal(await tab.getByText('查看旧版收藏记录').count(), 0);
  await shot('settings');
  await click('完成');
  await click('登录');
  assert.equal(await tab.getByRole('button', { name: '网页登录', exact: true }).count(), 0);
  await shot('login');
  await tab.getByPlaceholder('论坛密码').fill('not submitted');
  await click('取消');
  assert.equal(await tab.getByPlaceholder('论坛密码').inputValue(), '');
  await click('登录');
  await tab.getByPlaceholder('论坛用户名').fill('fixture');
  await tab.getByPlaceholder('论坛密码').fill('dummy');
  await click('登录', 'dialog');
  await tab.getByText(/此版 AsakoView 不支持内置登录窗/).waitFor();
  assert.equal(await tab.getByPlaceholder('论坛密码').inputValue(), '');
  assert.equal(await tab.evaluate(() => calls.filter((c) => c.op === 'login').length), 1);
  assert.ok(!(await tab.evaluate(() => calls.some((c) => c.op === 'web_login'))));
  await click('Cookie');
  await click('在系统浏览器打开论坛');
  assert.ok(await tab.evaluate(() => calls.some((c) => c.op === 'forum')));
  await tab.locator('[placeholder="粘贴 Cookie"]').fill('ipb_member_id=123; ipb_pass_hash=synthetic');
  await click('载入 Cookie');
  await tab.locator('dialog').waitFor({ state: 'hidden' });
  assert.ok(!(await tab.evaluate(() => JSON.stringify(localStorage).includes('synthetic'))));
  await click('云端收藏', '#rail');
  await tab.locator('.tools select').selectOption('f2');
  await click('阅读日期', '.tools');
  await click('降序', '.tools');
  await tab.getByRole('button', { name: '升序' }).waitFor();
  await shot('sort14');
  await tab.locator('#query').fill('rail');
  await tab.locator('#query').press('Enter');
  await tab.waitForSelector('.tile img[src]');
  assert.ok(
    await tab.evaluate(() =>
      calls.some((c) => c.url?.includes('f_search=rail') && c.url.includes('favcat=2')),
    ),
  );
  await click('切换 E / Ex 站点');
  await click('ExHentai');
  await tab.waitForSelector('.tile img[src]');
  assert.ok(await tab.evaluate(() => calls.some((c) => c.url?.startsWith('https://exhentai.org/'))));
  await tab.evaluate((colors) => send({ type: 'context', colors }), dark);
  await click('切换到列表');
  await shot('night');
  await tab.setViewportSize({ width: 385, height: 680 });
  await shot('narrow');
  await tab.locator('.tile').first().click();
  await tab.waitForSelector('.preview');
  await shot('small-detail');
  assert.ok(
    await tab.evaluate(
      () => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth,
    ),
  );
  assert.deepEqual(errors, []);
});

test('默认收藏夹回读超时：只读重试，不重复提交或伪造收藏状态', async (t) => {
  const { tab, click, errors } = await mount(t, true);
  await click('登录');
  await click('打开登录窗口');
  await tab.evaluate(() => completeWeb(true));
  await tab.getByRole('button', { name: '管理账号' }).waitFor();
  await tab.locator('.tile').first().click();
  await click('收藏', '#page');
  await tab.locator('dialog select').waitFor();
  assert.equal(await tab.getByText('取消收藏', { exact: true }).count(), 0);
  await tab.evaluate(() => (window.failFavoriteRead = true));
  await click('保存', 'dialog');
  await tab.getByText('未能确认收藏状态').waitFor();
  assert.equal(await tab.locator('#page .cloud-favorite').getAttribute('aria-pressed'), 'false');
  await click('重新查看');
  await tab.getByText('取消收藏', { exact: true }).waitFor();
  await click('关闭', 'dialog');
  assert.equal(await tab.locator('#page .cloud-favorite').getAttribute('title'), '管理云端收藏 · 收藏夹 0');
  await click('设置', '#rail');
  await tab.locator('#ui-language').selectOption('en');
  await tab.locator('dialog .modal header button').click();
  assert.equal(
    await tab.locator('#page .cloud-favorite').getAttribute('title'),
    'Manage favorite · Folder 0',
  );
  assert.deepEqual(await tab.evaluate(() => calls.filter((c) => c.form).map((c) => c.form.favcat)), [0]);
  await tab.keyboard.press('Backspace');
  assert.equal(await tab.locator('.tile .flag').count(), 1);
  assert.deepEqual(errors, []);
});

test('跨窗口改语言后退出账号：安全关书，返回新语言的历史页', async (t) => {
  const { tab, click, errors } = await mount(t, true);
  await click('登录', '#rail');
  await click('打开登录窗口');
  await tab.evaluate(() => completeWeb(true));
  await tab.getByRole('button', { name: '管理账号' }).waitFor();
  await tab.locator('.tile').first().click();
  await click('开始阅读', '#page');
  await tab.waitForSelector('#reader .er-stage img');
  // 模拟另一个 WebView 的两次存储变更。阅读中不重排正在看的书页。
  await tab.evaluate(() => {
    const key = 'shiori.1.prefs';
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    localStorage.setItem(key, JSON.stringify({ ...saved, uiLanguage: 'ja' }));
    window.dispatchEvent(new StorageEvent('storage', { key }));
  });
  assert.equal(await tab.locator('html').getAttribute('lang'), 'zh-CN');
  await tab.evaluate(() => signOutElsewhere());
  await tab.waitForSelector('#reader .er-reader', { state: 'detached' });
  assert.equal(await tab.locator('html').getAttribute('lang'), 'ja');
  assert.equal(await tab.locator('#page h1').innerText(), '閲覧履歴');
  await tab.getByRole('button', { name: 'ログイン', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test('真实 SDK 对接 web_login：未登录时 EX 回退、取消、超时、失败与成功回读', async (t) => {
  const { tab, click, shot, errors } = await mount(t, true);
  assert.ok(await tab.evaluate(() => calls.find((c) => c.op === 'text').url.includes('f_cats=767')));
  await click('切换 E / Ex 站点');
  await click('ExHentai');
  await tab.getByText('登录后访问 ExHentai').waitFor();
  await click('返回 E-Hentai');
  await tab.waitForSelector('.tile img[src]');
  await click('登录');
  await shot('web-login');
  await click('账号密码');
  await tab.getByPlaceholder('论坛用户名').fill('fixture');
  await tab.getByPlaceholder('论坛密码').fill('dummy');
  await click('登录', 'dialog');
  await tab.getByText(/请切换到「网页登录」/).waitFor();
  await click('网页登录');
  await click('打开登录窗口');
  assert.deepEqual(await tab.evaluate(() => calls.find((c) => c.op === 'web_login')), {
    op: 'web_login',
    proxy: 'direct',
  });
  await click('取消');
  assert.equal(await tab.evaluate(() => window.cancelled), true);
  // 关窗后才到达的无效回复不应触发状态回读、误登录或新的弹窗。
  await tab.evaluate(() => completeWeb(false));
  assert.equal(await tab.evaluate(() => calls.filter((c) => c.op === 'status').length), 1);
  await click('登录');
  await click('打开登录窗口');
  await tab.evaluate(() => completeWeb(false, 'Timeout'));
  await tab.getByText(/网页登录超时/).waitFor();
  for (const [error, message] of [
    ['navigation_failed', /论坛登录页未能打开/],
    ['commit_failed', /保存登录状态失败/],
    ['busy', /已有登录/],
  ]) {
    await click('打开登录窗口');
    await tab.evaluate((e) => completeWeb(false, e), error);
    await tab.getByText(message).waitFor();
  }
  await click('打开登录窗口');
  await tab.evaluate(() => completeWeb(false));
  await tab.getByText(/未识别到完整的登录信息/).waitFor();
  await click('打开登录窗口');
  await tab.evaluate(() => completeWeb(true));
  await tab.getByRole('button', { name: '管理账号' }).waitFor();
  await tab.waitForFunction(() => calls.some((c) => c.op === 'text' && c.member === '456' && !c.cookie));
  assert.ok(!(await tab.evaluate(() => JSON.stringify(localStorage).includes('dummy'))));
  await tab.locator('.tile').first().click();
  await tab.getByPlaceholder('跳到页码').fill('4');
  await click('收藏', '#page');
  await tab.locator('dialog select').selectOption('2');
  await tab.getByPlaceholder('收藏备注').fill('测试分组');
  await click('保存', 'dialog');
  await tab.locator('.synopsis .cloud-favorite[aria-pressed=true]').waitFor();
  assert.equal(await tab.locator('#page .cloud-favorite').count(), 1);
  assert.equal(await tab.getByPlaceholder('跳到页码').inputValue(), '4');
  assert.equal(await tab.locator('#page .cloud-favorite').getAttribute('title'), '管理云端收藏 · 收藏夹 2');
  await shot('favorite-saved');
  await click('返回', '#toolbar');
  assert.equal(await tab.locator('.tile .flag').count(), 1);
  await tab.locator('.tile').first().click();
  await click('已收藏', '#page');
  assert.equal(await tab.getByPlaceholder('收藏备注').inputValue(), '测试分组');
  await click('关闭', 'dialog');
  await click('返回', '#toolbar');
  await tab.locator('.tile').first().click({ button: 'right' });
  await click('已收藏', 'dialog');
  await click('取消收藏', 'dialog');
  await click('移除', 'dialog');
  await tab.locator('dialog').waitFor({ state: 'hidden' });
  assert.equal(await tab.locator('.tile .flag').count(), 0);
  await tab.locator('.tile').first().click();
  await tab.locator('#page').getByRole('button', { name: '收藏', exact: true }).waitFor();
  assert.equal(await tab.evaluate(() => JSON.stringify(localStorage).includes('测试分组')), false);
  assert.equal(await tab.evaluate(() => localStorage.getItem('shiori.1.b.eh-1-afecef1234')), null);
  assert.deepEqual(
    await tab.evaluate(() => calls.filter((c) => c.form).map((c) => [c.member, c.form.favcat])),
    [
      ['456', 2],
      ['456', 'favdel'],
    ],
  );
  await click('管理账号');
  await tab.getByText('未提供 igneous').waitFor();
  await click('退出登录');
  await click('清除会话');
  await tab.getByRole('button', { name: '登录', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});
