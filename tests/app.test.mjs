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
async function mount(t, web = false, shared = false, legacy = false, language = 'zh-CN', restored = false, controls = false) {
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
      ({ colors, list, detail, web, shared, restored, controls }) => {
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
        // 模拟已恢复会话，故意扣住首个名称回复，确保首屏和面板都不等待论坛。
        window.holdProfile = restored;
        let signedIn = restored,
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
        window.controls = [];
        port.postMessage = ({ data: m, id, type, assetId, offset, length, collapsed }) => {
          if (type === 'view_bars' || type === 'view_fullscreen')
            window.controls.push([type, collapsed ?? !!document.fullscreenElement]);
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
          if (m.op === 'profile') {
            // 用 DOM 信号等待请求，不依赖受页面 CSP 限制的轮询表达式。
            document.documentElement.dataset.profiles = window.calls.filter(c=>c.op==='profile').length;
            data = {member:m.member,name:m.cookie ? '临时读者' : '山岸 · Haru'};
            if (window.holdProfile) {
              window.finishProfile = (name, error, member=m.member) => dispatch({type:'reply',id,data:{member,name},error});
              return;
            }
          }
          if (m.op === 'text') data = m.url.includes('/g/') ? detail : list;
          if (m.json?.method === 'tagsuggest')
            data = JSON.stringify({ tags: [{ ns: 'other', tn: 'full color' }] });
          if (m.url?.includes('/mytags?'))
            data = '<div id="usertags_outer"><div id="usertag_5"><span id="tagpreview_5" title="other:full color"></span><input id="tagwatch_5" checked></div></div>';
          if (m.url === 'https://e-hentai.org/home.php') {
            if (window.homeError) return dispatch({ type: 'reply', id, error: window.homeError });
            data = window.homeHTML ??
              '<div class="homebox"><p>You are currently at <strong>0</strong> towards a limit of <strong>5,000</strong>.</p></div>';
          }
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
            if (window.emptyFolder && new URL(m.url).searchParams.get('favcat') === window.emptyFolder)
              data = data.replace(list, '<table class="itg"></table>');
            if (window.lateDates) {
              data = data
                .replace('Published Time', 'Favorited Time')
                .replaceAll('2025-02-01', '')
                .replaceAll('7 pages', '');
            }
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
                posted: window.lateDates ? 1700000000 + gid * 86400 : undefined,
                tags: [gid === 1 ? 'artist:atelier' : 'artist:atelier studio', 'language:chinese'],
              })),
            });
          // 收藏夹只在本次测试页面内存中存在。先读分组与备注，再提交并重新打开核对。
          if (m.url?.includes('/gallerypopups.php')) {
            if (m.form) {
              favorite = m.form.favcat === 'favdel' ? null : m.form;
              if (window.failReadBack) window.failFavoriteRead = true;
              data = '<p id="favorite-saved">ok</p>';
            } else if (window.failFavoriteRead) {
              window.failFavoriteRead = false;
              dispatch({ type: 'reply', id, error: 'Timeout' });
              return;
            } else {
              if (window.savedElsewhere) favorite = window.savedElsewhere;
              // 新建时站点也会默认勾选 0 号收藏夹，不能误判成已收藏。
              const action = favorite
                ? '<input type="radio" name="favcat" value="favdel">'
                : '<input name="apply" value="Add to Favorites">';
              data = `<div id="galpop"><input type="radio" name="favcat" value="${favorite?.favcat ?? 0}" checked>
              ${action}<textarea name="favnote">${favorite?.favnote || ''}</textarea></div>`;
              if (window.namedFavorite)
                data += '<div class="nosel"><div><div>旅先スケッチ · ' + 'Atelier'.repeat(9) + '</div></div></div>';
            }
          }
          if (m.op === 'logout') signedIn = false;
          if (m.op === 'status' || m.op === 'logout')
            data = {
              loggedIn: !!m.cookie || signedIn,
              ex: !!m.cookie,
              member: m.cookie ? '123' : signedIn ? '456' : '',
            };
          if (m.op === 'thumb') {
            // 长度与声明一致但无法解码：会真实进入内存和 IDB，不能靠重挂 img 通过。
            data =
              window.badThumb === m.url
                ? { base64: 'AAAA', size: 3, mime: 'image/png' }
                : sample(+m.url.match(/(\d+)\.jpg/)[1]);
          }
          if (window.badThumb && m.op === 'text' && !m.url.includes('/g/'))
            data = data.replace('https://ehgt.org/t/0.jpg', window.badThumb);
          if (m.json?.method === 'gdata' && window.omitFirst) {
            const rows = JSON.parse(data);
            rows.gmetadata.shift();
            data = JSON.stringify(rows);
          }
          if (m.op === 'text' && window.holdText?.test(m.url)) {
            window.held.push((response = data) => dispatch({ type: 'reply', id, data: response }));
            document.documentElement.dataset.held = window.held.length;
            return;
          }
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
            if (m.page === 6) document.documentElement.dataset.stageSix = 'true';
            if (window.pauseTransfers) {
              document.documentElement.dataset.transfer = 'ready';
              window.transfer = (received) => dispatch({ type: 'progress', id, received, total: 1048576 });
              return;
            }
            cache.set(m.page, sample(m.page - 1));
            data = { size: cache.get(m.page).size };
          }
          setTimeout(() => dispatch({ type: 'reply', id, data }), m.op === 'download' ? 60 : 6);
        };
        dispatch({ type: 'asako:visibility', active: true });
        dispatch({
          type: 'init',
          colors,
          capabilities: { web_login: web, read_bytes: shared, read_asset: shared, capture_session: web, view_controls: controls },
          immersive: false, barsCollapsed: false,
        });
      },
      { colors, list, detail, web, shared, restored, controls },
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
    const { tab, click, errors, initHost } = await mount(t, true, false, false, system, false, true);
    const tag = lang === 'zh' ? 'zh-CN' : lang;
    const check = async () => {
      assert.equal(await tab.locator('html').getAttribute('lang'), tag);
      assert.equal(await tab.locator('.tile').first().locator('strong').innerText(), titles[0]);
      assert.equal(await tab.getByRole('button', { name: favorites, exact: true }).count(), 1);
    };
    await check();
    // 横向拥挤应限制在可滚动的分类条，不能把整个 WebView 撑宽。
    const widths = [990, 810, 620, 430, 340];
    const fit = async (selector) => {
      for (const width of widths) {
        await tab.setViewportSize({ width, height: 680 });
        const wide = await tab
          .locator(selector)
          .evaluateAll((nodes) =>
            nodes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.id || el.className),
          );
        assert.deepEqual(wide, [], lang + ' @ ' + width + 'px: ' + wide);
      }
      await tab.setViewportSize({ width: 1220, height: 820 });
    };
    await fit('#toolbar, .search, #page, .cards');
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
    assert.equal(await tab.locator('.tags .tag-original').count(), lang === 'zh' ? 2 : 0);
    await click(more);
    await tab.getByRole('menuitem', { name: save, exact: true }).waitFor();
    await capture('download');
    await tab.keyboard.press('Escape');
    await fit('#page, .summary, .synopsis, .metrics, .details .actions');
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
    await fit('#page, .favorite-tools, .favorite-sort');
    await tab.evaluate(() => (window.namedFavorite = true));
    await tab.locator('.tile').first().click();
    await tab.locator('.synopsis .cloud-favorite').click({ button: 'right' });
    for (const cat of [3, 0, 4]) await tab.locator(`.folder-choice input[value="${cat}"]`).check();
    await capture('favorite-editor', 'dialog');
    await fit('dialog, .modal, .folder-grid, .folder-choice');
    await tab.locator('dialog footer .primary').click();
    await tab.locator('.favorite-location').click();
    await tab.locator('.folder-choice input[value="3"]').uncheck();
    await tab.locator('dialog footer .primary').click();
    await tab.locator('.favorite-location').getByText('+1').waitFor();
    await fit('#page, .synopsis, .details .actions, .favorite-action');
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
  // 自动追加后最后一行还在缓冲区外；滚到那里再记录实际可见锚点。
  await tab.locator('.preview').last().scrollIntoViewIfNeeded();
  await tab.locator('.preview:last-child img.ready').waitFor();
  const anchor = await tab.evaluate(() => {
    const el = document.querySelector('.preview:last-child');
    window.retained = [el, el.parentElement, el.querySelector('img'), el.querySelector('img').src];
    return document.querySelector('#page').scrollTop;
  });
  await tab.locator('.preview').last().click();
  await tab.waitForSelector('.er-stage [data-page="36"] img');
  await tab.locator('[data-r="back"]').click();
  assert.equal(await tab.locator('.preview').count(), 36);
  assert.ok(await tab.locator('#page').evaluate((el) => el.scrollTop > 500));
  assert.equal(await tab.locator('#page').evaluate((el) => el.scrollTop), anchor);
  assert.ok(
    await tab.evaluate(async () => {
      const [el, list, image, url] = retained;
      await image.decode();
      return (
        document.activeElement === el &&
        list === document.querySelector('.previews') &&
        image === el.querySelector('img') &&
        image.src === url &&
        image.naturalWidth > 0
      );
    }),
  );
  await tab.getByRole('button', { name: '继续阅读 · 36' }).waitFor();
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

test('中英标签：详情、收藏、建议和关注显示释义，精确检索与存储保留原标签', async (t) => {
  const { tab, click, shot, errors } = await mount(t, true, false, false, 'zh-CN', true);
  await click('切换到列表');
  assert.match(await tab.locator('.tile .by.ellipsis').first().innerText(), /中文 · language:chinese/);
  await tab.locator('.tile').first().click();
  await tab.locator('.tags').waitFor();
  await tab.waitForSelector('.preview img[src]');
  await shot('tags-bilingual');
  await click('画集 · other:artbook', '.tags');
  assert.equal(await tab.locator('dialog strong').innerText(), '画集 · other:artbook');
  await click('收藏标签', 'dialog');
  await tab.locator('#rail .shortcut').filter({ hasText: '画集 · other:artbook' }).waitFor();
  const saved = await tab.evaluate(() => JSON.parse(localStorage.getItem('shiori.1.quick')));
  assert.deepEqual(saved[0], { tag: 'other:artbook', query: 'other:"artbook$"' });
  await click('标签收藏', '#rail');
  await click('画集 · other:artbook', 'dialog');
  assert.equal(await tab.inputValue('#query'), 'other:"artbook$"');
  await tab.fill('#query', 'tree ful');
  await click('全彩 · other:full color', '.suggestions');
  assert.equal(await tab.inputValue('#query'), 'tree other:"full color$"');
  await click('关注标签', '#rail');
  await click('全彩 · other:full color', '#page');
  assert.equal(await tab.inputValue('#query'), 'other:"full color$"');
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
  await tab.waitForSelector('[data-transfer]', { state: 'attached' });
  await tab.evaluate(() => {
    window.jobRefs = [...document.querySelector('.job').children];
    for (let i = 1; i <= 8; i++) transfer(i * 65536);
  });
  await tab
    .locator('.job')
    .getByText(/50%.*B\/s/)
    .waitFor();
  assert.ok(
    await tab.evaluate(() => jobRefs.every((n, i) => n === document.querySelector('.job').children[i])),
  );
  await shot('jobs');
  await click('暂停');
  await tab.locator('.all-jobs[title="继续未完成"][aria-label="继续未完成"]').waitFor();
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
  await tab.evaluate(() => (window.failReadBack = true));
  await click('收藏', '#page');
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

test('一键收藏：连点只写一次，点夹名增选本机分组、改云端位置，分组可见且可移除', async (t) => {
  const { tab, click, shot, errors } = await mount(t, true, false, false, 'zh-CN', true);
  await tab.locator('.tile').first().click();
  await tab.locator('.cloud-favorite').evaluate((button) => {
    button.click();
    button.click();
  });
  const posted = () => tab.evaluate(() => calls.filter((c) => c.form).map((c) => c.form.favcat));
  const folder = tab.locator('#page .favorite-location');
  await folder.waitFor();
  assert.equal(await tab.locator('dialog[open]').count(), 0);
  assert.equal(await folder.innerText(), '收藏夹 0');
  assert.deepEqual(await posted(), [0]);
  await folder.click();
  const box = (i) => tab.locator(`.folder-choice input[value="${i}"]`);
  assert.ok(await box(0).isChecked());
  await box(3).check();
  await box(5).check();
  await shot('favorites-multiple');
  await click('保存', 'dialog');
  await folder.getByText('+2').waitFor();
  assert.deepEqual(await posted(), [0], '仅改本机分组不重写云端');
  const network = await tab.evaluate(() => calls.filter((c) => c.op === 'text').length);
  await tab.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.includes('favoriteExtra.'));
    const row = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...row, folders: [3, 5, 9] }));
    window.dispatchEvent(new StorageEvent('storage', { key }));
  });
  await folder.getByText('+3').waitFor();
  assert.equal(await tab.evaluate(() => calls.filter((c) => c.op === 'text').length), network);
  await folder.click();
  assert.ok(await box(3).isChecked());
  await box(9).uncheck();
  await tab.getByRole('button', { name: '将「收藏夹 3」设为云端收藏夹' }).click();
  await box(0).uncheck();
  await click('保存', 'dialog');
  await folder.getByText('+1').waitFor();
  assert.match(await folder.innerText(), /收藏夹 3/);
  assert.deepEqual(await posted(), [0, 3]);
  await tab.evaluate(() => (window.emptyFolder = '5'));
  await click('云端收藏', '#rail');
  await tab.locator('.favorite-tools select').selectOption('f5');
  await tab.locator('.tile .local-favorite').waitFor();
  assert.equal(await tab.locator('.tile').count(), 1);
  await tab.locator('.tile').first().click({ button: 'right' });
  await click('管理分组', 'dialog');
  await click('取消收藏', 'dialog');
  await click('移除', 'dialog');
  await tab.locator('#page .empty').waitFor();
  assert.deepEqual(await posted(), [0, 3, 'favdel']);
  assert.equal(await tab.evaluate(() => Object.keys(localStorage).some((k) => k.includes('favoriteExtra.'))), false);
  assert.deepEqual(errors, []);
});

test('收藏写入后回读不符：保留实际状态，不把未确认的附加分组写入本机', async (t) => {
  const { tab, click, errors } = await mount(t, true, false, false, 'zh-CN', true);
  await tab.locator('.tile').first().click();
  await tab.locator('.synopsis .cloud-favorite').click({ button: 'right' });
  await tab.locator('.folder-grid input[value="1"]').check();
  await tab.locator('.folder-grid input[value="2"]').check();
  await tab.evaluate(() => (window.savedElsewhere = { favcat: 8, favnote: '' }));
  await click('保存', 'dialog');
  await tab.getByText('收藏状态与预期不同，请重新检查收藏夹。').waitFor();
  assert.equal(await tab.locator('#page .favorite-location').innerText(), '收藏夹 8');
  assert.equal(await tab.evaluate(() => Object.keys(localStorage).some((k) => k.includes('favoriteExtra.'))), false);
  assert.deepEqual(errors, []);
});

test('右键打开收藏选择器，首次勾选云端夹；过时的卡片左键不会覆盖站外备注和位置', async (t) => {
  const { tab, click, errors } = await mount(t, true, false, false, 'zh-CN', true);
  await tab.locator('.tile').first().click({ button: 'right' });
  await tab.locator('dialog .cloud-favorite').click({ button: 'right' });
  await tab.locator('.folder-grid').waitFor();
  assert.equal(await tab.locator('.folder-grid input').count(), 10);
  assert.equal(await tab.locator('.folder-grid input:checked').count(), 0);
  assert.equal(await tab.getByRole('button', { name: '保存', exact: true }).isDisabled(), true);
  await tab.locator('.folder-grid input[value="8"]').check();
  assert.match(await tab.locator('.folder-hint').innerText(), /收藏夹 8/);
  await click('关闭', 'dialog');
  await tab.evaluate(() => (window.savedElsewhere = { favcat: 7, favnote: '保留已有备注' }));
  await tab.locator('.tile').first().click({ button: 'right' });
  await click('收藏', 'dialog');
  await tab.locator('dialog .favorite-location').click();
  assert.equal(await tab.getByPlaceholder('收藏备注').inputValue(), '保留已有备注');
  assert.equal(await tab.locator('.folder-grid input:checked').inputValue(), '7');
  assert.deepEqual(await tab.evaluate(() => calls.filter((c) => c.form)), []);
  assert.deepEqual(errors, []);
});

test('工具栏与沉浸全屏独立：只有图标能进入，跨页面保持，收起时仍可直接退出', async t => {
  const old = await mount(t)
  assert.equal(await old.tab.locator('.fullscreen').count(), 0)
  assert.deepEqual(await old.tab.evaluate(() => window.controls), [])
  const {tab, click, shot, errors} = await mount(t, true, false, false, 'zh-CN', false, true)
  const sync = (barsCollapsed, immersive = false) => tab.evaluate(
    data => send(data), {type:'context', colors, barsCollapsed, immersive})
  const posted = () => tab.evaluate(() => window.controls.splice(0))
  assert.deepEqual(await posted(), [['view_bars', false]])
  await tab.fill('#query', 'draft')
  await sync(true)
  await tab.locator('#toolbar').waitFor({state:'hidden'})
  const full = () => tab.evaluate(() => document.fullscreenElement === document.documentElement)
  assert.equal(await full(), false)
  assert.equal(await tab.locator('.exit-corner').isVisible(), false)
  await tab.click('.restore-bars')
  await tab.locator('#toolbar').waitFor()
  assert.equal(await tab.inputValue('#query'), 'draft')
  assert.deepEqual(await posted(), [['view_bars', false]])
  await tab.keyboard.press('Shift+F')
  await tab.click('.collapse-bars')
  await tab.click('.restore-bars')
  assert.equal(await full(), false)
  assert.deepEqual(await posted(), [['view_bars', true], ['view_bars', false]])
  await tab.click('#toolbar .fullscreen')
  await tab.waitForSelector('#toolbar .fullscreen[aria-pressed=true]')
  await shot('view-library')
  await tab.locator('.tile').first().click()
  await click('开始阅读', '#page')
  await tab.waitForSelector('.er-page img')
  assert.equal(await full(), true)
  await shot('view-reader')
  await tab.click('.er-screen')
  await tab.waitForSelector('.er-quiet')
  assert.equal(await full(), true)
  assert.ok(await tab.locator('.exit-corner').isVisible())
  assert.deepEqual(await posted(), [['view_fullscreen', true], ['view_bars', true]])
  await sync(true)
  await sync(false)
  await tab.waitForSelector('.er-reader:not(.er-quiet)')
  assert.deepEqual(await posted(), [])
  await tab.keyboard.press('f')
  await tab.keyboard.press('f')
  assert.deepEqual(await posted(), [['view_bars', true], ['view_bars', false]])
  await tab.click('.er-top .fullscreen')
  await tab.waitForSelector('.er-top .fullscreen[aria-pressed=false]')
  await tab.keyboard.press('Shift+F')
  await sync(false, true) // 原有的窗口内无边框模式不动工具栏
  assert.equal(await tab.locator('.er-quiet').count(), 0)
  await sync(true, true)
  await sync(true, false)
  assert.equal(await tab.locator('.er-quiet').count(), 1)
  await tab.click('.er-screen')
  await tab.click('[data-r=focus]')
  await tab.click('.er-screen')
  assert.equal(await full(), false)
  assert.deepEqual(await posted(), [['view_fullscreen', false], ['view_bars', false], ['view_bars', true], ['view_bars', false]])
  for (const width of [550, 501, 391, 371, 350, 340, 320]) {
    await tab.setViewportSize({width,height:680})
    assert.ok(await tab.locator('[data-r=focus]').isVisible())
    assert.ok(await tab.locator('.er-top .fullscreen').isVisible())
    const overflow = await tab.locator('.er-top').evaluate(el => el.scrollWidth - el.clientWidth)
    assert.ok(overflow <= 1, width + 'px 下顶栏溢出 ' + overflow + 'px')
  }
  await shot('view-reader-narrow')
  await tab.click('.er-top .fullscreen')
  await tab.waitForSelector('.er-top .fullscreen[aria-pressed=true]')
  await tab.keyboard.press('Backspace')
  await tab.waitForSelector('#toolbar .fullscreen[aria-pressed=true]')
  assert.ok(await tab.locator('.collapse-bars').isVisible())
  await tab.evaluate(() => send({type:'exit_fullscreen'}))
  await tab.waitForSelector('#toolbar .fullscreen[aria-pressed=false]')
  assert.deepEqual(await posted(), [['view_fullscreen', true], ['view_fullscreen', false]])
  await tab.click('#toolbar .fullscreen')
  await tab.waitForSelector('#toolbar .fullscreen[aria-pressed=true]')
  await tab.keyboard.press('f')
  await tab.click('.exit-corner')
  await tab.waitForSelector('.exit-corner', {state:'hidden'})
  assert.equal(await full(), false)
  assert.ok(await tab.locator('.restore-bars').isVisible())
  assert.deepEqual(await posted(), [['view_fullscreen', true], ['view_bars', true], ['view_fullscreen', false]])
  await tab.click('.restore-bars')
  await tab.emulateMedia({reducedMotion:'reduce'})
  await tab.setViewportSize({width:360,height:700})
  await sync(true)
  assert.equal(await tab.locator('#toolbar').evaluate(el => el.getAnimations().length), 0)
  await tab.keyboard.press('/')
  assert.equal(await tab.evaluate(() => document.activeElement.id), 'query')
  assert.deepEqual(errors, [])
})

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

test('账号资料：已登录首屏不阻塞，面板合并请求，配额与名称并行刷新，退出丢弃旧回复', async (t) => {
  const {tab,click,shot,errors} = await mount(t,true,false,false,'zh-CN',true);
  const manage = tab.getByRole('button',{name:'管理账号',exact:true});
  const profiles = () => tab.evaluate(()=>calls.filter(c=>c.op==='profile'));
  await tab.waitForSelector('html[data-profiles="1"]');
  assert.deepEqual(await tab.evaluate(()=>calls.slice(0,2).map(c=>c.op)),['status','text']);
  assert.equal(await manage.innerText(), '已登录');
  await manage.click();
  await tab.getByText('正在读取…').waitFor();
  assert.deepEqual(await profiles(),[{op:'profile',member:'456',proxy:'direct'}]);
  await tab.evaluate(()=>finishProfile('山岸 · Haru'));
  await tab.locator('dialog .account-name').getByText('山岸 · Haru').waitFor();
  await click('完成','dialog');
  assert.equal(await manage.innerText(),'山岸 · Haru');
  assert.match(await manage.getAttribute('title'),/山岸 · Haru.*#456/);
  await shot('profile-rail');
  await manage.click();
  assert.equal((await profiles()).length,1);
  await click('检查账号与图片配额');
  await tab.getByText('已用配额：0 / 5000').waitFor();
  assert.equal((await profiles()).length,2);
  await tab.evaluate(()=>finishProfile('海与山 · Aoi'));
  await tab.locator('dialog .account-name').getByText('海与山 · Aoi').waitFor();
  await shot('profile-account');
  await click('检查账号与图片配额');
  await tab.waitForSelector('html[data-profiles="3"]');
  await click('完成','dialog');
  // 关弹窗后迟到的资料可以更新当前账号的侧栏，但不能改写另一个弹窗。
  await click('设置','#rail');
  await tab.evaluate(()=>finishProfile('<img>'+'海'.repeat(75)));
  await tab.locator('.rail-footer button').filter({hasText:'<img>'}).waitFor();
  assert.equal(await tab.locator('.rail-footer img').count(),0);
  assert.equal(await tab.locator('#modal-title').innerText(),'设置');
  assert.ok(await tab.locator('.rail-footer .ellipsis').evaluate(el=>el.scrollWidth>el.clientWidth));
  await click('完成','dialog');
  await manage.click();
  await click('检查账号与图片配额');
  await tab.waitForSelector('html[data-profiles="4"]');
  await tab.evaluate(()=>signOutElsewhere());
  await tab.getByRole('button',{name:'登录',exact:true}).waitFor();
  await tab.evaluate(()=>finishProfile('旧会员'));
  assert.equal(await tab.locator('.rail-footer button').first().innerText(),'登录');
  assert.doesNotMatch(await tab.evaluate(()=>JSON.stringify(localStorage)),/旧会员|海与山|山岸/);
  assert.deepEqual(errors,[]);
});

test('账号面板：论坛验证和 IP 配额分别呈现、主站请求去重，失败后可恢复', async t => {
  const {tab,click,shot,errors} = await mount(t,true,false,false,'zh-CN',true);
  const check = () => click('检查账号与图片配额','dialog');
  const homes = () => tab.evaluate(()=>calls.filter(c=>c.url?.endsWith('/home.php')).length);
  const challenge = 'Runtime error: 论坛要求 Cloudflare 验证，插件无法读取昵称。 (line 302, position 29)';
  await tab.waitForSelector('html[data-profiles="1"]');
  await tab.evaluate(() => {
    window.homeHTML = '<h2>Image Limits</h2><div class="homebox"><p>You are currently using IP-based limits. No restrictions are currently in effect.</p><p>Unlock: <strong>20,000</strong> GP</p><input value="Unlock Quota"></div>';
  });
  await click('管理账号');
  await check();
  await tab.getByText(/按 IP 计算，当前未受限/).waitFor();
  await tab.evaluate(err=>finishProfile('',err),challenge);
  await tab.getByText(/Cloudflare/).waitFor();
  await tab.getByText('需网页验证').waitFor();
  assert.equal(await homes(),1);
  assert.doesNotMatch(await tab.locator('dialog').innerText(),/20,000|站点未提供配额|Runtime error/);
  assert.equal(await tab.evaluate(()=>calls.some(c=>c.op==='openProfile')),false);
  await shot('profile-ip');
  await click('在浏览器查看论坛资料');
  assert.deepEqual(await tab.evaluate(()=>calls.find(c=>c.op==='openProfile')),{op:'openProfile',member:'456',proxy:'direct'});
  await tab.evaluate(()=>{
    window.homeHTML = '<a href="https://forums.e-hentai.org/index.php?showuser=456">主站读者</a>' +
      '<p>Due to a high request rate, your IP is currently restricted to lower-resolution images.</p>';
  });
  await check();
  await tab.waitForSelector('html[data-profiles="2"]');
  await tab.evaluate(()=>finishProfile(''));
  await tab.getByText(/只能查看低分辨率/).waitFor();
  await tab.locator('dialog .account-name').getByText('主站读者').waitFor();
  await tab.getByText(/资料页中未找到/).waitFor();
  assert.equal(await homes(),2);
  await tab.evaluate(()=>window.homeError='Runtime error: E-Hentai 要求重新登录，请更新会话后再检查 (line 4)');
  await check();
  await tab.waitForSelector('html[data-profiles="3"]');
  await tab.evaluate(()=>finishProfile('','ipb_pass_hash=privateBody <title>private</title>'));
  await tab.getByText(/要求重新登录/).waitFor();
  await tab.getByText(/请求未完成/).waitFor();
  assert.doesNotMatch(await tab.locator('dialog').innerText(),/private|ipb_|低分辨率/);
  await tab.evaluate(()=>{window.homeError=''; window.homeHTML=undefined;});
  await check();
  await tab.waitForSelector('html[data-profiles="4"]');
  await tab.evaluate(()=>finishProfile('论坛读者'));
  await tab.getByText('已用配额：0 / 5000').waitFor();
  await tab.locator('dialog .account-name').getByText('论坛读者').waitFor();
  assert.doesNotMatch(await tab.locator('dialog').innerText(),/主站读者|要求重新登录|请求未完成|查看论坛资料/);
  assert.deepEqual(errors,[]);
});

test('本地显示名：按会员隔离，重载保留，清空后恢复论坛名称，不发送给宿主',async t=>{
  const {tab,click,shot,errors,initHost} = await mount(t,true,false,false,'zh-CN',true);
  const manage = tab.getByRole('button',{name:'管理账号',exact:true});
  const edit = async (label,value) => {
    await click(label,'dialog');
    await tab.getByPlaceholder('本地显示名').fill(value);
    await click('保存','dialog');
  };
  await tab.waitForSelector('html[data-profiles="1"]');
  await manage.click();
  await edit('设置本地显示名','  海边 <img>  ');
  assert.equal(await manage.innerText(),'海边 <img>');
  await tab.getByText('海边 <img>',{exact:true}).last().waitFor();
  await tab.evaluate(()=>finishProfile('论坛读者'));
  await tab.locator('dialog').getByText('论坛读者').waitFor();
  assert.equal(await manage.innerText(),'海边 <img>');
  assert.equal(await tab.locator('dialog img').count(),0);
  await edit('修改本地显示名','本机读者');
  assert.equal(await manage.innerText(),'本机读者');
  await click('检查账号与图片配额');
  await tab.getByText('已用配额：0 / 5000').waitFor();
  await tab.evaluate(()=>finishProfile('', 'Timeout'));
  await tab.locator('dialog').getByText(/连接超时/).waitFor();
  await shot('profile-alias');
  await tab.evaluate(()=>window.holdProfile=false);
  await click('更新临时 Cookie');
  await tab.getByPlaceholder('粘贴 Cookie').fill('ipb_member_id=123; ipb_pass_hash=synthetic');
  await click('载入 Cookie');
  await manage.getByText('临时读者').waitFor();
  await manage.click();
  await tab.getByRole('button',{name:'设置本地显示名'}).waitFor();
  assert.doesNotMatch(await tab.locator('dialog').innerText(),/本机读者/);
  assert.doesNotMatch(await tab.evaluate(()=>JSON.stringify(calls)),/本机读者|海边 <img>/);
  await tab.reload();
  await initHost();
  await tab.waitForSelector('html[data-profiles="1"]');
  assert.equal(await manage.innerText(),'本机读者');
  await manage.click();
  await tab.locator('dialog').getByText('本机读者').waitFor();
  await tab.evaluate(()=>finishProfile('论坛读者'));
  await click('修改本地显示名');
  await click('清空','dialog');
  assert.equal(await manage.innerText(),'论坛读者');
  assert.doesNotMatch(await tab.evaluate(()=>JSON.stringify(localStorage)),/本机读者|海边 <img>|论坛读者|synthetic|临时读者/);
  assert.deepEqual(errors,[]);
});

test('资料回复会员不匹配时不更新昵称，也不自动发起主站查询', async t => {
  const {tab, click, errors} = await mount(t,true,false,false,'zh-CN',true);
  await tab.waitForSelector('html[data-profiles="1"]');
  await click('管理账号');
  await tab.evaluate(()=>finishProfile('其他账号',null,'457'));
  await tab.getByText(/登录账号已改变/).waitFor();
  assert.equal(await tab.evaluate(()=>calls.filter(c=>c.url?.endsWith('/home.php')).length),0);
  assert.doesNotMatch(await tab.locator('dialog').innerText(),/其他账号/);
  assert.deepEqual(errors,[]);
});

test('临时会话：资料失败不挡配额，重新打开账号面板重试并显示名称', async t => {
  const {tab,click,errors} = await mount(t);
  await tab.evaluate(()=>window.holdProfile=true);
  await click('登录','#rail');
  await click('Cookie');
  await tab.getByPlaceholder('粘贴 Cookie').fill('ipb_member_id=123; ipb_pass_hash=synthetic');
  await click('载入 Cookie');
  await tab.waitForSelector('html[data-profiles="1"]');
  await click('管理账号');
  await tab.evaluate(()=>finishProfile('', 'Timeout'));
  await tab.getByText('暂未获取').waitFor();
  assert.equal(await tab.locator('#problem').innerText(),'');
  await click('完成','dialog');
  await tab.evaluate(()=>window.holdProfile=false);
  await click('管理账号');
  await tab.locator('dialog .account-name').getByText('临时读者').waitFor();
  assert.deepEqual(await tab.evaluate(()=>calls.filter(c=>c.op==='profile').map(c=>[c.member,c.cookie])),
    [['123',true],['123',true]]);
  assert.deepEqual(errors,[]);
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
  await tab.locator('.synopsis .cloud-favorite').click({ button: 'right' });
  await tab.locator('.folder-grid input[value="2"]').check();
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

// 人为扣住站点回复，分别检查点击同帧、80ms 之后和收到回包后的外壳。
test('常驻壳：冷切分类、快捷同步、详情和双向切站不重建侧栏或丢滚动', async (t) => {
  const { tab, click, errors, shot } = await mount(t);
  await tab.setViewportSize({ width: 990, height: 520 });
  const state = await tab.evaluate(() => {
    window.held = [];
    window.holdText = /f_cats=/;
    const list = document.querySelector('.rail-items');
    list.scrollTop = 133;
    window.fixed = ['#rail', '.rail-items', '#toolbar', '#query', '.cats', '.site-selector', '.switch'].map(
      (s) => [s, document.querySelector(s)],
    );
    document.querySelector('.cats [title=Manga]').click();
    return [
      list.scrollTop,
      document.querySelector('.cats .current').title,
      document.querySelector('.cats').offsetHeight > 0,
      !!document.querySelector('.ghost'),
    ];
  });
  assert.deepEqual(state, [133, 'Manga', true, false]);
  const check = async () => {
    assert.ok(
      await tab.evaluate(() =>
        fixed.every(
          ([selector, el]) =>
            (selector === '.cats' && document.querySelector('.details')) ||
            document.querySelector(selector) === el,
        ),
      ),
    );
    assert.equal(await tab.locator('.rail-items').evaluate((el) => el.scrollTop), 133);
  };
  await tab.waitForSelector('[data-held="1"]', { state: 'attached' });
  await tab.waitForSelector('.skeleton .ghost .meta');
  await check();
  await shot('stage-b-skeleton');
  await click('Non-H', '.cats');
  await tab.waitForSelector('[data-held="2"]', { state: 'attached' });
  await tab.evaluate(() => {
    holdText = null;
    held[1]();
    held[0]();
  });
  await tab.locator('button.tile').first().waitFor();
  assert.equal(await tab.locator('.cats .current').getAttribute('title'), 'Non-H');
  await check();
  await tab.evaluate(() => {
    const key = 'shiori.1.quick';
    const publish = (items) => {
      localStorage.setItem(key, JSON.stringify(items));
      dispatchEvent(new StorageEvent('storage', { key }));
    };
    const q = { query: '', feed: 'home', exclude: 767 };
    publish([q]);
    window.fixed.push(['.shortcut', document.querySelector('.shortcut')]);
    publish([{ ...q, name: '测试重命名' }, { query: '山' }]);
    window.holdText = /\/g\//;
  });
  assert.equal(await tab.locator('.pin-search').textContent(), '取消固定');
  assert.equal(await tab.locator('.shortcut').first().textContent(), '测试重命名');
  await check();
  await tab.locator('button.tile').first().click();
  await tab.waitForSelector('[data-held="3"]', { state: 'attached' });
  assert.equal(await tab.locator('.summary h1').textContent(), titles[0]);
  await tab.locator('.summary .cover img.ready').waitFor();
  await check();
  await tab.evaluate(() => {
    holdText = null;
    held[2]();
  });
  await tab.waitForSelector('.preview');
  await click('返回', '#toolbar');
  await check();
  await click('切换到 ExHentai', '#rail');
  await tab.getByText('登录后访问 ExHentai').waitFor();
  await check();
  await click('切换到 E-Hentai', '#rail');
  await tab.waitForSelector('button.tile');
  await check();
  assert.equal(await tab.locator('.site-selector [aria-pressed=true]').textContent(), 'E-Hentai');
  await tab.setViewportSize({ width: 810, height: 580 });
  await click('导航菜单');
  assert.equal(await tab.locator('.hamburger').getAttribute('aria-expanded'), 'true');
  await tab.keyboard.press('Escape');
  assert.ok(
    await tab
      .locator('.hamburger')
      .evaluate(
        (b) =>
          document.activeElement === b &&
          b.getAttribute('aria-expanded') === 'false' &&
          b.getAttribute('aria-controls') === 'rail',
      ),
  );
  assert.deepEqual(errors, []);
});

test('详情标签 A→B→A：忽略迟到的第一次磁力结果，保留原按钮', async (t) => {
  const { tab, click, errors } = await mount(t);
  await tab.locator('button.tile').first().click();
  await tab.waitForSelector('.preview');
  // 模拟已进入解析阶段、无法取消的请求，单靠 SDK 的 abort 不能使测试通过。
  await tab.evaluate(async () => {
    const { Site } = await import('/site.js');
    window.jobs = [];
    Site.prototype.torrents = (book, signal) => new Promise((resolve) => jobs.push({ resolve, signal }));
    window.savedButtons = [...document.querySelectorAll('.details .tabs button')];
  });
  await click('磁力', '.tabs');
  await click('评论', '.tabs');
  await click('磁力', '.tabs');
  assert.deepEqual(await tab.evaluate(() => jobs.map((x) => x.signal.aborted)), [true, false]);
  await tab.evaluate(() => jobs[1].resolve([{ title: '新结果' }]));
  await tab.getByText('新结果').waitFor();
  await tab.evaluate(() => jobs[0].resolve([{ title: '旧结果' }]));
  assert.equal(await tab.locator('.tab-body strong').textContent(), '新结果');
  assert.ok(
    await tab.evaluate(() => savedButtons.every((b, i) => document.querySelector('.tabs').children[i] === b)),
  );
  assert.deepEqual(errors, []);
});

test('封面解码失败后原位重试：清掉两级坏缓存再取图，不能触发详情', async (t) => {
  const { tab, click, errors } = await mount(t);
  await tab.evaluate(() => {
    window.badThumb = 'https://ehgt.org/t/914.jpg';
  });
  await click('重新载入');
  const retry = tab.locator('button.tile .thumb-retry');
  await retry.waitFor();
  await tab.evaluate(() => {
    window.badThumb = null;
    window.tile = document.querySelector('button.tile');
  });
  await retry.press('Enter');
  await tab.locator('button.tile').first().locator('img.ready').waitFor();
  assert.equal(await tab.evaluate(() => calls.filter((m) => m.url?.endsWith('/914.jpg')).length), 2);
  assert.ok(await tab.evaluate(() => tile.isConnected && tile.querySelector('img').naturalWidth > 0));
  assert.equal(await tab.locator('.details,.thumb-retry').count(), 0);
  assert.deepEqual(errors, []);
});

test('标签核对部分失败只重补漏项，不重取列表或重建其余卡片', async (t) => {
  const { tab, click, errors } = await mount(t);
  await tab.evaluate(async () => {
    window.omitFirst = true;
    (await import('/library.js')).configure({ blockedTags: 'artist:no-match' });
  });
  await click('重新载入');
  await tab.locator('.list-notice button').getByText(/重试/).waitFor();
  assert.equal(await tab.locator('button.tile').count(), 9);
  await tab.evaluate(() => {
    window.omitFirst = false;
    window.old = document.querySelector('button.tile');
    calls.length = 0;
  });
  await tab.locator('.list-notice button').click();
  await tab.locator('button.tile').nth(9).waitFor();
  assert.deepEqual(
    await tab.evaluate(() =>
      calls.filter((c) => c.op === 'text').map((c) => c.json?.gidlist.map(([gid]) => gid)),
    ),
    [[1]],
  );
  assert.ok(await tab.evaluate(() => document.querySelectorAll('button.tile')[1] === old));
  assert.deepEqual(errors, []);
});

test('本地历史：按书键搜索、原位续读、定向设置与单行移除均保留相邻节点', async (t) => {
  const { tab, click, errors } = await mount(t);
  await tab.evaluate(async () => {
    const { patchBook, configure } = await import('/library.js');
    configure({ preload: 0 });
    for (let i = 1; i <= 12; i++) {
      const item = {
        site: 'eh',
        gid: i,
        token: 'afecef1234',
        title: '旅途 ' + i,
        pages: 7,
        cover: 'https://ehgt.org/t/' + i + '.jpg',
      };
      patchBook(item, { page: 1, seen: i });
    }
  });
  await click('阅读历史', '#rail');
  await click('切换到列表', '#toolbar');
  const local = tab.getByPlaceholder('在此查找');
  await tab.evaluate(() => {
    window.lastRow = document.querySelector('.book-row:last-child');
  });
  await local.evaluate((field) => {
    field.dispatchEvent(new CompositionEvent('compositionstart'));
    field.value = '旅途 1';
    field.dispatchEvent(new InputEvent('input', { isComposing: true }));
  });
  await tab.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await tab.locator('.book-row').count(), 12);
  await local.evaluate((field) => field.dispatchEvent(new CompositionEvent('compositionend')));
  await tab.locator('.book-row').nth(4).waitFor({ state: 'detached' });
  assert.equal(await tab.locator('.book-row').count(), 4);
  await local.fill('');
  await tab.locator('.book-row').nth(11).waitFor();
  await tab.locator('.book-row').last().scrollIntoViewIfNeeded();
  const top = await tab.evaluate(() => document.querySelector('#page').scrollTop);
  assert.ok(top > 500);
  await tab.locator('.book-row').last().getByText('续读 1').click();
  await tab.waitForSelector('.er-stage img');
  await tab.keyboard.press('ArrowRight');
  await tab.waitForSelector('.er-stage [data-page="2"] img');
  await tab.locator('[data-r="back"]').click();
  assert.equal(await tab.locator('#page').evaluate((el) => el.scrollTop), top);
  assert.equal(await tab.locator('.book-row').count(), 12);
  await tab.locator('.book-row').last().getByText('续读 2').waitFor();
  await click('设置', '#rail');
  await tab.locator('dialog select:has(option[value="210"])').selectOption('210');
  await tab.locator('dialog select:has(option[value="double"])').selectOption('double');
  await click('完成', 'dialog');
  await tab.waitForSelector('#shell[style*="210px"]');
  await tab.locator('.book-row').nth(10).getByRole('button', { name: '移除历史' }).click();
  await tab.locator('.book-row').nth(11).waitFor({ state: 'detached' });
  assert.equal(await tab.locator('.book-row').count(), 11);
  assert.equal(await tab.locator('.heading .count').textContent(), '11');
  assert.ok(await tab.evaluate(() => document.querySelector('.book-row:last-child') === lastRow));
  assert.deepEqual(errors, []);
});

test('阅读器接线：仅当前页与下一页回读图像，远页预读只落盘', async (t) => {
  const { tab, click, errors } = await mount(t);
  await tab.locator('button.tile').first().click();
  await click('开始阅读');
  await tab.waitForSelector('html[data-stage-six]', { state: 'attached' });
  assert.deepEqual(
    await tab.evaluate(() => calls.filter((m) => m.op === 'chunk').map((m) => m.page)),
    [1, 2],
  );
  await tab.locator('[data-r="back"]').click();
  assert.deepEqual(errors, []);
});

// 从同一组书来回切换，验证的不只是工具栏图标，还要检查布局、封面和交互。
test('历史网格与列表：保留查找和输入法状态，续读及单条移除不重建邻居', async (t) => {
  const {tab, click, shot, errors} = await mount(t);
  await tab.evaluate(async titles => {
    const {patchBook, configure} = await import('/library.js');
    configure({preload:0});
    titles.forEach((title, i) => patchBook({
      site:'eh', gid:i+1, token:'afecef1234', title, category:'Non-H', pages:7,
      cover:'https://ehgt.org/t/' + i + '.jpg',
    }, {page:i%5+1, seen:Date.now()-i*86400000}));
  }, titles);
  await click('阅读历史', '#rail');
  const items = tab.locator('.cards.grid .history-item');
  const search = tab.getByPlaceholder('在此查找');
  assert.equal(await items.count(), titles.length);
  await items.first().locator('img.ready').waitFor();
  await shot('history-grid');
  await items.first().evaluate(el => { window.firstHistory = el; window.firstCover = el.querySelector('img'); });
  await search.evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart'));
    el.value = '海';
    el.dispatchEvent(new InputEvent('input', {isComposing:true}));
  });
  await tab.evaluate(()=>new Promise(requestAnimationFrame));
  assert.equal(await items.count(), titles.length);
  await search.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend')));
  await items.nth(2).waitFor({state:'detached'});
  assert.equal(await items.count(), 2);
  await click('切换到列表', '#toolbar');
  assert.equal(await search.inputValue(), '海');
  assert.equal(await tab.locator('.cards.list .book-row').count(), 2);
  await search.fill('');
  await tab.locator('.book-row').nth(9).waitFor();
  await shot('history-list');
  await search.fill('海');
  await tab.locator('.book-row').nth(2).waitFor({state:'detached'});
  await click('切换到网格', '#toolbar');
  assert.equal(await search.inputValue(), '海');
  assert.equal(await items.count(), 2);
  assert.equal(await tab.locator('.book-row').count(), 0);
  await items.first().getByText('续读 1').click();
  await tab.waitForSelector('.er-stage img');
  await tab.keyboard.press('ArrowRight');
  await tab.waitForSelector('.er-stage [data-page="2"] img');
  await tab.locator('[data-r="back"]').click();
  await items.first().getByText('续读 2').waitFor();
  assert.ok(Math.abs(await items.first().locator('.progress').evaluate(el=>parseFloat(el.style.width))-200/7)<0.01);
  await items.last().getByRole('button', {name:'移除历史'}).click();
  await items.nth(1).waitFor({state:'detached'});
  assert.equal(await items.count(), 1);
  assert.ok(await items.first().evaluate(el=>el===firstHistory && el.querySelector('img')===firstCover));
  await items.first().locator('.tile').click();
  await tab.waitForSelector('.synopsis');
  assert.deepEqual(errors, []);
});

// 对照用户截图：标题两侧不应再露出与中间不同颜色的窄条。
test('设置弹窗：浅深色与窄窗的粘性标题同色、左右满宽', async (t) => {
  const {tab, click, shot, errors} = await mount(t);
  await click('设置', '#rail');
  for (const [theme, width, name] of [[colors,1220,'light'],[dark,1220,'dark'],[dark,620],[colors,350]]) {
    await tab.setViewportSize({width, height:820});
    await tab.evaluate(colors=>send({type:'context', colors}), theme);
    if (name) await shot('settings-' + name);
    const same = await tab.locator('.modal').evaluate(el=>{
      const head = el.querySelector('header');
      const bounds = head.getBoundingClientRect();
      const left = el.getBoundingClientRect().left + el.clientLeft;
      return [
        getComputedStyle(el).backgroundColor === getComputedStyle(head).backgroundColor,
        !getComputedStyle(head).backgroundColor.includes('rgba'),
        Math.abs(bounds.left-left)<1 && Math.abs(bounds.right-left-el.clientWidth)<1,
        getComputedStyle(head).borderBottomWidth,
      ];
    });
    assert.deepEqual(same, [true,true,true,'1px']);
  }
  assert.deepEqual(errors, []);
});

test('迟到的弹窗回调不能关掉新窗口或把错误写进新窗口', async (t) => {
  const { tab, click, errors } = await mount(t);
  for (const fail of [true, false]) {
    await tab.evaluate(async (fail) => {
      const { confirm } = await import('/ui.js');
      confirm(
        '异步操作',
        '离线样本',
        '执行',
        () =>
          new Promise((resolve, reject) => {
            window.finishAction = () => (fail ? reject(Error('旧错误')) : resolve());
          }),
      );
    }, fail);
    await click('执行');
    await click('取消');
    await click('设置', '#rail');
    await tab.evaluate(() => finishAction());
    assert.equal(await tab.locator('dialog[open] #modal-title').textContent(), '设置');
    assert.equal(await tab.locator('#problem').textContent(), '');
    await click('完成');
  }
  assert.deepEqual(errors, []);
});

test('收藏日期后补：按当前发布顺序移动原卡片，保持可见锚点和窗口内位置', async (t) => {
  const { tab, click, errors } = await mount(t, true);
  await click('登录');
  await click('打开登录窗口');
  await tab.evaluate(() => {
    completeWeb(true);
    window.lateDates = true;
    window.held = [];
    window.holdText = /api\.php/;
    localStorage.setItem('shiori.1.favoriteSort.eh', JSON.stringify({ by: 'posted', asc: false }));
  });
  await tab.getByRole('button', { name: '管理账号' }).waitFor();
  await click('切换到列表');
  await click('云端收藏', '#rail');
  await tab.waitForSelector('[data-held="1"]', { state: 'attached' });
  await tab.setViewportSize({ width: 900, height: 388 });
  await tab.evaluate(() => {
    const page = document.querySelector('#page');
    const rows = document.querySelectorAll('button.tile');
    window.anchor = rows[3];
    page.scrollTop = anchor.getBoundingClientRect().top - 70;
  });
  await tab.locator('#toolbar.scrolled').waitFor();
  await tab.locator('button.tile').nth(3).locator('img.ready').waitFor();
  const y = await tab.evaluate(() => {
    const before = anchor.getBoundingClientRect().top;
    held[0]();
    return before;
  });
  await tab.locator('button.tile').first().getByText(titles[9]).waitFor();
  assert.deepEqual(await tab.locator('button.tile strong').allTextContents(), [...titles].reverse());
  const actual = await tab.evaluate(() => anchor.getBoundingClientRect().top);
  assert.ok(Math.abs(actual - y) < 1, '当前书目相对窗口位置变化：' + (actual - y));
  assert.deepEqual(errors, []);
});
