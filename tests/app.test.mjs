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
async function mount(t, web = false, shared = false) {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1220, height: 820 } });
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
    await tab.addInitScript(() =>
      localStorage.setItem('shiori.1.prefs', JSON.stringify({ exclude: 767, proxy: 'direct' })),
    );
  await tab.goto('https://asako.invalid/index.html', { waitUntil: 'commit' });
  await tab.waitForLoadState('domcontentloaded');
  await tab.evaluate(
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
          } else {
            data =
              '<div id="galpop"><input type="radio" name="favcat" value="2" ' +
              (favorite?.favcat === 2 ? 'checked' : '') +
              '><textarea name="favnote">' +
              (favorite?.favnote || '') +
              '</textarea></div>';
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
        if (m.op === 'gallery') data = { count: m.count, start: m.start };
        if (m.op === 'download') {
          cache.set(m.page, sample(m.page - 1));
          data = { size: cache.get(m.page).size };
        }
        setTimeout(() => dispatch({ type: 'reply', id, data }), m.op === 'download' ? 60 : 6);
      };
      dispatch({ type: 'asako:visibility', active: true });
      dispatch({
        type: 'init',
        colors,
        capabilities: { web_login: web, read_bytes: shared, read_asset: shared },
      });
    },
    { colors, list, detail, web, shared },
  );
  const click = (name, root = 'body') => tab.locator(root).getByRole('button', { name, exact: true }).click();
  const shot = async (name) => {
    await tab.waitForTimeout(320);
    await tab.screenshot({ path: '.work/' + name + '.png' });
  };
  await tab.waitForSelector('.tile img[src]');
  return { tab, click, shot, errors };
}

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

test('真实 SDK：首次打开、搜索、收藏、阅读、离线续传、浅深色、站点切换和小窗', async (t) => {
  const { tab, click, shot, errors } = await mount(t);
  assert.equal(await tab.title(), 'ASV-Hentai');
  assert.equal(await tab.locator('.brand strong').textContent(), 'ASV-Hentai');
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
  await tab.locator('input[placeholder="输入分组名称"]').fill('插画');
  await click('保存');
  await click('开始阅读');
  await tab.waitForSelector('.er-stage img');
  await tab.keyboard.press('ArrowRight');
  await tab.keyboard.press('b');
  await shot('reading');
  await tab.locator('[data-r="back"]').click();
  await click('下载管理', '.synopsis');
  await click('下载管理', '#rail');
  await shot('jobs');
  await click('暂停');
  await click('继续');
  await click('Asako');
  await tab.locator('dialog').waitFor({ state: 'hidden' });
  assert.equal(await tab.evaluate(() => calls.find((c) => c.op === 'gallery').count), 7);
  await tab.locator('dialog').waitFor({ state: 'hidden' });
  await click('书签', '#rail');
  assert.equal(await tab.locator('.row-body .active').count(), 1);
  await click('我的收藏', '#rail');
  await click('插画');
  assert.equal(await tab.locator('.tile').count(), 1);
  await click('设置');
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
  await click('云端收藏', '#page');
  await tab.locator('dialog select').selectOption('2');
  await tab.getByPlaceholder('收藏备注').fill('测试分组');
  await click('保存', 'dialog');
  await click('收藏夹 2', '#page');
  assert.equal(await tab.getByPlaceholder('收藏备注').inputValue(), '测试分组');
  await click('取消收藏', 'dialog');
  await click('移除', 'dialog');
  await tab.locator('#page').getByRole('button', { name: '云端收藏', exact: true }).waitFor();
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
