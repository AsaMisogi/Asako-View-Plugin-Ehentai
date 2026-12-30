import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from '../.work/node_modules/jsdom/lib/api.js';
import {Site, parseGalleryURL, galleryURL} from '../site.js';
import {accountError, errorReason, errorText} from '../errors.js';
import {setLanguage} from '../i18n.js';

// 只用人工构造的页面检查解析及出站协议；不访问真实站点、账号或画廊。
globalThis.DOMParser = new JSDOM('').window.DOMParser;
const eh = 'https://e-hentai.org';
const ex = 'https://exhentai.org';
const ref = {gid: 42, token: '01bcde93ab'};
test('界面错误随语言切换，协议判断和站点原文不变；既有下载记录可重新显示', (t) => {
  t.after(() => setLanguage('zh'));
  const challenge = 'Runtime error: 论坛要求网页验证，请在官方登录页完成验证。 (line 110, position 9)\n in function login';
  const external = '山の写真 {0} / $&';
  const saved = '第 17 页未缓存，请补全下载或在线阅读';
  // 收集固定提示，保证新增的脚本、站点和下载异常也有翻译。带参数的错误单独断言。
  const sources = ['main.rhai', 'site.js', 'library.js'].map(file =>
    readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
  const keys = sources.flatMap(source => Array.from(
    source.matchAll(/(?:throw |(?:Error|DOMException)\()['"]([^'"\r\n]*\p{Script=Han}[^'"\r\n]*)['"](?=[,;)])/gu),
    match => match[1]
  ));
  assert.ok(keys.includes('ExHentai 未确认访问权限'));
  for (const lang of ['en','ja']) {
    setLanguage(lang);
    for (const key of keys) {
      assert.notEqual(errorText(key), key, lang + ': ' + key);
    }
    assert.equal(errorReason(Error(challenge)), '论坛要求网页验证，请在官方登录页完成验证。');
    assert.match(errorText(challenge), lang === 'en' ? /verification/ : /認証/);
    assert.match(errorText(saved), lang === 'en' ? /Page 17/ : /17 ページ目/);
    assert.match(errorText('第 32 页的地址找不到，请重新载入画廊。'), lang === 'en' ? /Page 32/ : /32 ページ目/);
    assert.match(errorText('站点返回 HTTP 503'), /HTTP 503/);
    assert.match(errorText('响应超过 8388608 字节'), lang === 'en' ? /8388608 bytes/ : /8388608 バイト/);
    assert.match(errorText('file_changed'), lang === 'en' ? /file changed/ : /変更/);
    assert.match(errorText('HTTPS 请求失败，请检查地址、网络或证书'), lang === 'en' ? /certificate/ : /証明書/);
    assert.match(errorText(Error('Timeout')), lang === 'en' ? /timed out/ : /タイムアウト/);
    assert.equal(errorText(external), external);
    assert.match(accountError('Runtime error: 论坛要求 Cloudflare 验证，插件无法读取昵称。 (line 1)'), /Cloudflare/);
    assert.match(accountError('站点返回 HTTP 502'), /502/);
    assert.doesNotMatch(accountError('ipb_pass_hash=fixture <title>private</title>'), /ipb_|fixture|private/);
    assert.ok(errorText('站点拒绝了操作：' + external).endsWith(external));
  }
  setLanguage('zh');
  assert.equal(errorText(saved), saved);
});
test('新收藏默认选中第一组，不应误显示已收藏', async () => {
  const popup='<div class="nosel"><div><input type="radio" name="favcat" checked value="0"></div></div>';
  const add=await site(popup+'<input type=submit name=apply value="Add to Favorites">').favoriteInfo(ref);
  assert.equal(add.favcat,null);
  const edit=await site(popup+'<input name=favcat value=favdel>').favoriteInfo(ref);
  assert.equal(edit.favcat,0);
  const partial = site(popup.replace('checked', '') + '<input name=favcat value=favdel>');
  await assert.rejects(partial.favoriteInfo(ref), /无法读取收藏夹/);
});
test('补全元数据校验 gid 和令牌，站点乱序、缺项时不串书', async () => {
  const second={gid:43,token:'deadbeef00'};
  const api=new Site('eh', async m=>{
    assert.deepEqual(m.json,{method:'gdata',gidlist:[[42,ref.token],[43,second.token]],namespace:1});
    return JSON.stringify({gmetadata:[
      {...second,filecount:'210',tags:['other:paint']},
      {...ref,token:'invalid000',filecount:'101',tags:['other:wrong']},
    ]});
  });
  const found=await api.metadata([ref,second]);
  assert.equal(found.size,1);
  assert.equal(found.get(second).pages,210);
  assert.deepEqual(found.get(second).tags,['other:paint']);
});
const path = '/g/42/01bcde93ab/';
const site = (html, name = 'eh') => new Site(name, async () => html);

// 用户中心的额度与是否能重置无关，特别要保留零用量。
test('图片配额：无按钮、连续 strong、重置按钮变体、纯文字及无效上限', async () => {
  const quota = (content) => site('<div class="homebox"><p><strong>1</strong><strong>2</strong></p></div>' +
    '<div class="homebox">' + content + '</div>').quota();
  assert.deepEqual(await quota('<h2>Image Limits</h2><p><strong>2</strong><strong>500</strong></p>' +
    '<p>You are currently at <strong>0</strong> towards a limit of <strong>5,000</strong>.</p>'),
    {used:0,total:5000});
  for (const marker of ['<input value="Reset Limit">', '<input name="reset_imagelimit">', '<h2>Image Limits</h2>'])
    assert.deepEqual(await quota('<p><strong>1,001</strong> / <strong>5,000</strong></p>' + marker),
      {used:1001,total:5000});
  assert.deepEqual(await quota('You are currently at 42 towards a limit of 5,000.'), {used:42,total:5000});
  assert.deepEqual(
    await site('<h2>Image Limits</h2><div class="homebox"><p>You are currently at <strong>0</strong> towards your account limit of <strong>5,000</strong>.</p></div>').quota(),
    {used:0,total:5000},
  );
  await assert.rejects(site('<p>This page requires you to log on.</p>').quota(), /需要登录/);
  assert.equal(await quota('You are currently at 0 towards a limit of 0.'), null);
  assert.equal(await quota('<p><strong>3</strong><strong>6</strong></p>'), null);
});
// 参照 EhViewer HomeParser、JHenTai homePage2ImageLimit 及 EhSyringe 的 home.php 词条。
// 保留普通 IP 页和受限 IP 页共有的解锁按钮、单个 GP 数字，以及页内其他统计。
test('My Home：区分 IP 两种状态、账号用量、仅费用与明确无限制；绝不把 GP 当上限', async () => {
  const home = (content) => site('<div class="stuffbox"><h2>Image Limits</h2><div class="homebox">' +
    '<p>Due to widespread usage of bulk downloaders, high-resolution images can be limited.</p>' +
    content + '</div><h2>EHTracker</h2><div class="homebox"><p><strong>7</strong> / <strong>10</strong></p></div></div>').quota();
  const unlock = '<p>Alternatively, you can unlock a high-resolution quota for 24 hours by spending <strong>20,000</strong> GP.</p>' +
    '<p>Note that for the latter, clearing your cookies will revert you to IP-based limits.</p>' +
    '<form><p><input type="submit" value="Unlock Quota"></p></form>';
  assert.deepEqual(await home('<p>You are currently using IP-based limits. No restrictions are currently in effect.</p>'+unlock), {state:'ip-normal'});
  assert.deepEqual(await home('<p>Due to a high request rate, your IP is currently restricted to lower-resolution images.</p>'+unlock), {state:'ip-restricted'});
  assert.deepEqual(await home('<p><strong>3</strong> days</p>'+unlock), {state:'ip'});
  assert.deepEqual(await home('<p>Unlimited</p>'), {state:'unlimited'});
  const cost = '<p>You can reset your image quota by spending <strong>15,000</strong> GP.</p>' +
    '<form><p><input type="submit" value="Reset Quota"></p></form>';
  assert.deepEqual(await home(cost), {state:'cost-only'});
  assert.deepEqual(await home('<p>You are currently at <strong>0</strong><br> towards your account limit of <strong>5,000</strong>.</p>'+cost), {used:0,total:5000});
  assert.deepEqual(await home('<p><strong>42</strong><br><strong>5,000</strong></p>'+cost), {used:42,total:5000});
  assert.deepEqual(await site('<article>You are currently at <i>1&nbsp;230</i> towards a limit of <b>10&#8239;000</b>.</article>').quota(), {used:1230,total:10000});
  assert.deepEqual(await site('<p>You are currently using IP-based limits. No restrictions are currently in effect.</p>').quota(), {state:'ip-normal'});
  assert.equal(await home('<p>Unrecognized</p>'),null);
  assert.deepEqual(await home('<p><strong>10</strong> / <strong>20,000</strong>GP</p><input value="Reset Quota">'), {state:'cost-only'});
  assert.deepEqual(await site('<p>Unsupported</p>').quota(), {state:'missing'});
  await assert.rejects(site('<title>Just a moment...</title>').quota(), /浏览器验证/);
});

test('同一 My Home 回复只取匹配会员的资料链接，排除站外、重号、登录字段及标题', async () => {
  const link = (id, text, host='forums.e-hentai.org') => '<a href="https://'+host+'/index.php?showuser='+id+'">'+text+'</a>';
  const html = '<title>错误名字</title>'+link('3140','其他会员')+link('314','外站','example.org')+
    link('314&amp;showuser=34','重号')+link('314','ipb_pass_hash=private')+
    '<p>You are currently at 6 towards your account limit of 50.</p>';
  assert.deepEqual(await site(link('314','主站昵称')).accountHome('314'),{name:'主站昵称',quota:{state:'missing'}});
  assert.deepEqual(await site(html).accountHome('314'),{name:'',quota:{used:6,total:50}});
  const requests = [];
  const service = new Site('ex',async (m)=>{requests.push(m);return html+link('314','<b>朝 &amp; 夕</b>')});
  assert.deepEqual(await service.accountHome('314'),{name:'朝 & 夕',quota:{used:6,total:50}});
  assert.deepEqual(requests,[{op:'text',url:eh+'/home.php'}]);
});
const compact = `
  <html><head><base href="https://not-eh.invalid"></head><body>
  <div class="searchtext">Found 4,200 results.</div>
  <table class="itg gltc"><tr><th>标题</th></tr>
  <tr><td class="glcat"><div class="cn">Non-H</div></td>
    <td class="gl2c"><div class="glthumb"><div><img data-src="//ehgt.org/t/cover.jpg" src="data:,"/></div></div>
      <div><div id="posted_42" style="border-color:#4bf;" title="Travel">2024-10-10 10:10</div>
      <div class="ir" style="background-position:-16px -21px;"></div></div></td>
    <td class="gl3c glname"><a href="${path}"><div class="glink">景色 &amp; 光</div></a>
      <div class="gt" title="language:chinese">chinese</div></td>
    <td class="gl4c glhide"><div><a href="/uploader/n">N</a></div><div>61 pages</div></td>
  </tr><tr><td>ad</td></tr></table>
  <a id="uprev" href="https://evil.invalid/?prev=88">Prev</a>
  <a id="unext" href="?next=41-1&amp;f_search=book">Next</a>
  </body></html>`;

const detail = `
  <div id="gd1"><div style="width:250px; height:360px;background:url(&quot;https://ehgt.org/t/cover.png&quot;)"></div></div>
  <h1 id="gn">Quiet</h1><h1 id="gj">静</h1>
  <div id="gdn"><a>Yumi</a></div><div id="gdc"><div class="cs">Non-H</div></div>
  <div id="gdd"><table>
    <tr><td>Posted:</td><td>2024-11-02 11:12</td></tr>
    <tr><td>Parent:</td><td><a href="/g/22/abcd123456/">Old</a></td></tr>
    <tr><td>File Size:</td><td>13.0 MB</td></tr>
    <tr><td>Language:</td><td>English <span>Translated</span></td></tr>
    <tr><td>Length:</td><td>61 pages</td></tr>
    <tr><td>Favorited:</td><td id="favcount">Once</td></tr>
  </table></div>
  <div id="fav"><div class="i" style="background-position:0px -40px"></div><a id="favoritelink">Landscape</a></div>
  <div id="gd5"><a>Torrent Download (3)</a></div><div id="rating_label">Average: 4.79</div><div id="rating_count">111</div>
  <div id="taglist"><div id="td_artist:my_art">my art</div></div>
  <div id="gnd"><a href="/g/44/aaaaabbbbb/">Newer</a></div>
  <table class="ptt"><tr><td>&lt;</td><td>1</td><td>2</td><td>3</td><td>4</td><td>&gt;</td></tr></table>
  <div id="gdt" class="gt200">
    <a href="/s/acbd123456/42-2"><div style='width: 100px; height: 150px; background: url("https://a.hath.network/cm/t/42-0.jpg") -100px 0px no-repeat'></div></a>
    <a href="/s/98f4aba365/42-1?q=drop"><div style='width: 100px; height: 150px; background: url(/t/cover.jpg) 0px 0px'></div></a>
    <a href="https://malicious.invalid/s/1111111111/42-3"></a>
    <a href="/s/1111111111/50-3"></a>
    <a href="javascript:x"></a>
  </div>
  <div id="cdiv"><div class="c1"><div class="c2"><div class="c3">Posted on 10 March 2022, 03:49 by: <a>Lok</a></div>
     <div class="c5"><span>+ 5</span></div></div>
     <div class="c6" id="comment_123">one<br><b>two</b><script>throw 1</script><img src=x onerror="never()"></div>
  </div></div>`;

test('粘贴地址：只认指定站点和正确的画廊路径', () => {
  assert.deepEqual(parseGalleryURL('http://exhentai.org' + path + '?p=1#reviews'), {...ref, site: 'ex'});
  assert.equal(galleryURL('ex', ref), ex + path);
  for (const raw of [eh + '.example' + path, eh + '@exhentai.org' + path, eh + ':8080' + path, eh + '/g/0/abc', null])
    assert.equal(parseGalleryURL(raw), null);
  assert.throws(() => galleryURL('unknown', ref));
  assert.throws(() => galleryURL('eh', {...ref, token: '../aa'}));
});

test('紧凑布局、筛选、游标与跨站跳转', async () => {
  let sent;
  const api = new Site('eh', async data => {sent = data; return compact;});
  const result = await api.list({feed:'home', query:'光 & "book"', exclude:2, minPages:2, maxPages:50, minRating:4, seek:'2024-01-01'});
  assert.deepEqual(Object.fromEntries(new URL(sent.url).searchParams), {f_cats:'2', f_search:'光 & "book"', f_spf:'2', f_spt:'50', f_srdd:'4', seek:'2024-01-01'});
  assert.equal(result.total, 4200);
  assert.equal(result.prev, null);
  assert.equal(result.next, eh + '/?next=41-1&f_search=book');
  assert.deepEqual(result.items, [{
    ...ref, site:'eh', title:'景色 & 光', cover:'https://ehgt.org/t/cover.jpg', category:'Non-H', pages:61, rating:3.5,
    uploader:'N', posted:'2024-10-10 10:10', tags:['language:chinese'], language:'chinese', favcat:6, favName:'Travel', expunged:false,
  }]);
  await api.list({url:result.next});
  assert.equal(sent.url, result.next);
  await assert.rejects(api.list({url:ex + '/?next=3'}), /翻页/);
  await assert.rejects(api.list({minPages:100,maxPages:2}), /页数/);
});

test('简洁、扩展和缩略图布局，排行翻页', async () => {
  const a = '<a href="' + path + '"><div class=glink>Travel</div></a>';
  const minimal = '<table class="itg gltm"><tr><td class=gl1m><div class=cn>Non-H</div></td><td class="gl3m glname">' + a + '</td></tr></table>';
  const ext = '<table class="itg glte"><tr><td class=gl1e>' + a + '</td><td class=gl3e><div>20 pages</div></td></tr></table>';
  const tiles = '<div class="itg gld"><div class=gl1t>' + a + '<div class=gl5t><div><div>8 pages</div></div></div></div></div>';
  for (const [html, pages] of [[minimal, 0],[ext, 20],[tiles, 8]]) {
    const {items} = await site(html, 'ex').list();
    assert.equal(items[0].pages, pages);
    assert.equal(items[0].site, 'ex');
  }
  const rank = compact.split('<a id="uprev"')[0] + '<table class="ptt"><tr><td>&lt;</td><td>1</td><td><a href="?tl=12&amp;p=1">&gt;</a></td></tr></table>';
  let sent;
  const {next} = await new Site('ex', async data => {sent=data; return rank;}).list({feed:'toplist', range:'year'});
  assert.equal(sent.url, eh + '/toplist.php?tl=12&p=0');
  assert.equal(next, eh + '/toplist.php?tl=12&p=1');
});

test('详情：按真实页码还原缩略图，移除外链、错书链接及活动 HTML', async () => {
  const d = await site(detail).detail(ref);
  assert.equal(d.pages, 61);
  assert.equal(d.titleJpn, '静');
  assert.equal(d.parent.gid, 22);
  assert.equal(d.updates[0].title, 'Newer');
  assert.equal(d.cover, 'https://ehgt.org/t/cover.png');
  assert.equal(d.language, 'English');
  assert.equal(d.rating, 4.79);
  assert.equal(d.ratingCount, 111);
  assert.equal(d.favcat, 2);
  assert.equal(d.favoriteCount, 1);
  assert.equal(d.torrentCount, 3);
  assert.deepEqual(d.tags, ['artist:my art']);
  assert.deepEqual(d.comments, [{id:123,author:'Lok',date:'10 March 2022, 03:49',score:5,text:'one\ntwo'}]);
  assert.equal(d.previewPages, 4);
  assert.deepEqual(d.previews, [
    {page:1, url:eh+'/s/98f4aba365/42-1',thumb:eh+'/t/cover.jpg',width:100,height:150,offset:0},
    {page:2, url:eh+'/s/acbd123456/42-2',thumb:'https://a.hath.network/cm/t/42-0.jpg',width:100,height:150,offset:-100},
  ]);
});

test('旧图集缩略图与无标签画廊', async () => {
  const old = '<h1 id="gn">A</h1><p class=gpc>Showing 1 - 1 of 1 images</p><div id=gdt><div class=gdtl><a href="/s/9876543210/42-1"><img src="/img/p.jpg"></a></div></div>';
  const d = await site(old,'ex').detail(ref);
  assert.equal(d.previews[0].thumb, ex + '/img/p.jpg');
  assert.equal(d.favcat, null);
  assert.deepEqual(d.tags, []);
});

test('拼图预览：新版无单位零、纵向定位、背景分拆声明与旧版外层裁切', async () => {
  const gallery =
    '<h1 id=gn>测试</h1><p class=gpc>Showing 1 - 5 of 5 images</p><div id=gdt>' +
    '<a href="/s/9876543210/42-1"><div style="width:100px;height:150px;background:url(/t/s.jpg) 0 0 no-repeat"></div></a>' +
    '<a href="/s/9876543210/42-2"><div style="margin:0"><div style="width:100px;height:150px;background:url(/t/s.jpg) -100px 0 no-repeat"></div></div></a>' +
    '<a href="/s/9876543210/42-3"><div style="width:100px;height:150px;background-position: 0 -150px; background-image:url(/t/s.jpg)"></div></a>' +
    '<a href="/s/9876543210/42-4" style="width:100px;height:150px;background:url(/t/s.jpg) no-repeat -100px -150px"></a>' +
    '<div class=gdtm><div style="width:100px;height:150px;background:url(/t/s.jpg) -200px 0"><a href="/s/9876543210/42-5"><img src="/img/blank.gif"></a></div></div></div>';
  const { previews } = await site(gallery).detail(ref);
  assert.deepEqual(
    previews.map((b) => [b.page, b.offset, b.offsetY || 0]),
    [
      [1, 0, 0],
      [2, -100, 0],
      [3, 0, -150],
      [4, -100, -150],
      [5, -200, 0],
    ]
  );
  assert.ok(previews.every((b) => b.width === 100 && b.height === 150 && b.thumb === eh + '/t/s.jpg'));
});

test('无结果与站点异常不是同一个状态', async () => {
  assert.equal((await site('<p>No hits found</p>').list()).items.length, 0);
  await assert.rejects(site('<html><title>Just a moment...</title></html>').list(), /验证/);
  await assert.rejects(site('<form><input type="password"></form>').list(), /登录/);
  await assert.rejects(site('You have exceeded your image viewing limit').detail(ref), /额度/);
  await assert.rejects(site('<div>unexpected</div>').list(), /没有识别/);
  await assert.rejects(site(compact).list({}, AbortSignal.abort()), {name:'AbortError'});
});

test('读取、修改和删除远端收藏：保存时明确确认', async () => {
  const calls = [];
  const api = new Site('ex', async req => {
    calls.push(req);
    return req.form ? '<p id="favorite-saved">ok</p>' :
      '<div class=nosel><div><input type=radio name=favcat checked value=0><div>Landscapes</div></div></div><textarea name=favnote>海 &amp; 山</textarea>';
  });
  assert.deepEqual(await api.favoriteInfo(ref), {favNames:['Landscapes'], note:'海 & 山', favcat:0});
  await api.favorite(ref, 0, 'notes');
  await api.favorite(ref, -1);
  assert.equal(calls[1].url, ex + '/gallerypopups.php?gid=42&t=01bcde93ab&act=addfav');
  assert.deepEqual(calls[1].form, {favcat:0, favnote:'notes', apply:'Add to Favorites', update:1});
  assert.equal(calls[2].form.favcat, 'favdel');
  await assert.rejects(api.favorite(ref, 10));
  await assert.rejects(site('<p>error</p>').favorite(ref, 1), /未确认/);
});

test('标签建议、半星评分与评论：敏感字段由脚本注入', async () => {
  const calls = [];
  const api = new Site('eh', async req => {
    calls.push(req);
    return JSON.stringify({tags:{abc:{ns:'artist',tn:'a'}}, rating_avg:'4.25', rating_cnt:6, comment_score:0});
  });
  assert.deepEqual(await api.suggest('a'), ['artist:a']);
  assert.deepEqual(await api.rate(ref, 4.5), {rating:4.25,ratingCount:6});
  assert.deepEqual(calls[1].json, {method:'rategallery',rating:9,...ref});
  assert.equal(await api.voteComment(ref, 4, false), 0);
  assert.equal(calls[2].json.comment_vote, -1);
  await api.voteTag(ref, 'name', true);
  assert.equal(calls[3].json.vote, 1);
  await assert.rejects(site('{"error":"forbidden"}').voteComment(ref,4,true), /forbidden/);
  await assert.rejects(site('<p class=br>Comment is too short.</p>').comment(ref, 'abc'), /too short/);
  await site('').comment(ref, 'abc');
});

test('账户、标签组、磁力和统计只暴露应用需要的字段', async () => {
  const tags = '<div id=usertags_outer><div id=usertag_50><div id=tagpreview_50 title="artist:x"></div><input id=tagwatch_50 checked><input id=tagweight_50 value=3></div></div>';
  assert.deepEqual(await site(tags).myTags(), [{id:50,tag:'artist:x',watched:true,hidden:false,weight:3}]);
  await site(tags).addTag('artist:x');
  await assert.rejects(site(tags).removeTag(50), /未能移除/);
  await site('<div id=usertags_outer></div>').removeTag(50);
  assert.deepEqual(await site('<div class=homebox><p><strong>45</strong><br><strong>1,000</strong></p><form><input value="Reset Quota"></form></div>').quota(), {used:45,total:1000});
  const stats = new Site('ex', async req => {
    assert.equal(req.referer, eh + path);
    return '<div class=stuffbox><p><strong>1,400</strong></p></div>';
  });
  assert.deepEqual(await stats.stats(ref), {visits:1400});
  const raw = JSON.stringify([{title:'A &amp; B',hash:'a'.repeat(40)}, {title:'bad', hash:'x'}]);
  assert.deepEqual(await site(raw).torrents(ref), [{title:'A & B',magnet:'magnet:?xt=urn:btih:'+'a'.repeat(40)}]);
});
