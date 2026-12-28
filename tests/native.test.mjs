// 先运行 python tests/host.py。所有缓存与脚本副本均建于扩展自己的临时目录。
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join, resolve, basename} from 'node:path';

const exe = '.work/host/target/debug/host.exe';
const tmp = mkdtempSync('.work/native-');
after(() => rmSync(tmp, {force: true, recursive: true}));
const fixture = readFileSync('main.rhai', 'utf8')
  .replaceAll('https_request(', 'fake_request(')
  .replaceAll('https_download(', 'fake_download(')
  .replaceAll('https_session_cookie(', 'fake_session_cookie(')
  .replaceAll('https_session_clear(', 'fake_session_clear(')
  + '\n' + readFileSync('tests/native-fixture.rhai', 'utf8');
const prefix = 'eh-123-abcdef1234';
const ex = 'ex-123-abcdef1234';
const url = n => 'https://e-hentai.org/s/abcdef1234/123-' + n;
const cookie = 'ipb_pass_hash=test; ipb_member_id=314; igneous=test';
const page = {prefix, page: 1, original: false};

function run(dir, messages, script, mode = '') {
  const root = join(tmp, dir);
  if (!script) {
    mkdirSync(root, {recursive:true});
    script = join(root, 'offline.rhai');
    writeFileSync(script, fixture + '\nfn test_folder() { ' + JSON.stringify(root) + ' }\n');
  }
  const proc = spawnSync(exe, [script, root, 'handle', mode], {
    input: messages.map(m => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8',
  });
  if (proc.error) throw proc.error;
  assert.equal(proc.status, 0, proc.stderr);
  return proc.stdout.trim().split('\n').map(line => JSON.parse(line));
}

test('真实宿主：状态不回传口令，入口限定论坛与剪贴板，缺页返回 null', () => {
  const a = run('basic', [{op:'status'}, {op:'status', cookie}, {op:'forum'},
    {op:'copy', text:'春'}, {op:'chunk', ...page, offset:0}, {op:'logout'}], 'main.rhai');
  assert.deepEqual(a[0], [{data:{loggedIn:false, member:'', ex:false}}]);
  assert.deepEqual(a[1], [{data:{loggedIn:true, member:'314', ex:true}}]);
  assert.match(a[2][0].action, /forums\.e-hentai\.org\/index\.php\?act=Login/);
  assert.match(a[3][0].action, /Copy\("春"/);
  assert.deepEqual(a[4], [{data:null}]);
  assert.deepEqual(a[5], a[0]);
});

const signin = username => ({op:'login',username,password:'fixture & 测试'});
const guest = [{data:{loggedIn:false, member:'', ex:false}}];
const member = [{data:{loggedIn:true, member:'314', ex:false}}];
// 密码登录可立即显示用户名，但后续 status 不保存或回送它。
const signed = (name = 'success') => [{data:{...member[0].data,name}}];
const calls = dir => readFileSync(join(tmp,dir,'calls.txt'),'utf8');

test('论坛表单：仅 POST 一次，识别成功会话、禁止切号覆盖，退出后可再登', () => {
  mkdirSync(join(tmp,'login'));
  writeFileSync(join(tmp,'login','session.txt'), 'ipb_member_id=0; ipb_pass_hash=deleted');
  const a = run('login', [
    {op:'status'}, signin('success'), {op:'status'}, signin('success'), {op:'web_login'},
    {op:'logout'}, {op:'status'}, {...signin('via-proxy'),proxy:'direct'},
    {op:'status',cookie:'igneous=fixture'}, {op:'status'},
  ]);
  assert.deepEqual(a[0], guest);
  assert.deepEqual(a[1], signed());
  assert.deepEqual(a[2], member);
  assert.match(a[3].error, /请先退出/);
  assert.match(a[4].error, /请先退出/);
  assert.deepEqual(a[5], guest);
  assert.deepEqual(a[6], guest);
  assert.deepEqual(a[7], signed('via-proxy'));
  assert.deepEqual(a[8], [{data:{loggedIn:true,member:'314',ex:true}}]);
  assert.deepEqual(a[9], member);
  assert.equal(calls('login'), 'POST\nPOST\n');
  assert.doesNotMatch(JSON.stringify(a), /fixture|PassWord|pass_hash/);
});

test('挑战、限流、密码错误、失效及传输中断：不重试，不保留失败会话', () => {
  // 页面去掉 Rhai 固定包装后，据此前缀切到网页登录引导。
  const challenge = /^(?:Runtime error: )?论坛要求网页验证/;
  const cases = [
    ['forbidden', challenge], ['wait', challenge], ['header', challenge], ['challenge', challenge], ['captcha', challenge],
    ['limit', /登录过于频繁/], ['incorrect', /用户名或密码错误/],
    ['expired', /未确认登录/], ['network', /模拟传输失败/],
  ];
  const a = run('errors', cases.flatMap(([name]) => [signin(name), {op:'status'}]));
  cases.forEach(([name, reason], i) => {
    assert.match(a[2*i].error, reason, name);
    assert.deepEqual(a[2*i+1], guest, name);
  });
  assert.equal(calls('errors'), 'POST\n'.repeat(cases.length));
  assert.equal(readFileSync(join(tmp,'errors','session.txt'),'utf8'), '');
  assert.doesNotMatch(JSON.stringify(a), /fixture|PassWord|pass_hash/);
});

test('网页登录声明：只允许固定论坛和 E 站来源，不允许请求方覆盖会话和字段', () => {
  const forum = 'https://forums.e-hentai.org/index.php';
  const expected = {
    action:'web_login', url:forum+'?act=Login&CODE=00', session:'forum', cookie_url:forum,
    required_cookies:['ipb_member_id','ipb_pass_hash'], allowed_origins:['https://forums.e-hentai.org','https://e-hentai.org'],
  };
  const a = run('web', [
    {op:'web_login',url:'https://elsewhere.invalid',session:'attack',required_cookies:['x'],allowed_origins:['*']},
    {op:'web_login',proxy:'direct'}, {op:'status'}, {op:'web_login',cookie},
  ],'main.rhai');
  assert.deepEqual(a[0], [expected]);
  assert.deepEqual(a[1], [{...expected,proxy:'direct'}]);
  assert.deepEqual(a[2], guest);
  assert.match(a[3].error, /请先退出/);
});

test('原生网页登录：检查版本戳，合成持久会话跨进程恢复，退出后保持游客状态', () => {
  // 不模拟 Rhai 动作或会话存储，仅以测试数据代替人工在 WebView2 中的输入。
  // 新进程和独立根目录同时验证 DPAPI 读回、插件隔离和退出落盘。
  const login = {op:'web_login'}, status = {op:'status'};
  const a = run('persistent', [status,login,status,login], 'main.rhai', 'commit-login');
  assert.deepEqual(a[0],guest);
  assert.equal(a[1][0].action,'web_login');
  assert.deepEqual(a[2],member);
  assert.match(a[3].error,/请先退出/);
  assert.deepEqual(run('isolated',[status],'main.rhai'), [guest]);
  assert.deepEqual(run('persistent',[status,{op:'logout'},status],'main.rhai'),[member,guest,guest]);
  assert.deepEqual(run('persistent',[status],'main.rhai'),[guest]);
});

test('拒绝占位论坛凭据，Ex 失效不影响 E 站会话', () => {
  const a = run('cookies', [
    ...['0', 'deleted', 'null', 'undefined', ''].map(h => ({op:'status',cookie:'ipb_member_id=314; ipb_pass_hash='+h})),
    {op:'status', cookie:'ipb_member_id=00; ipb_pass_hash=test'},
    ...['mystery', 'deleted', 'null', '0'].map(v => ({op:'status', cookie:'ipb_member_id=314; ipb_pass_hash=test; igneous='+v})),
  ]);
  a.slice(0,6).forEach(row => assert.match(row.error,/有效/));
  a.slice(6).forEach(row => assert.deepEqual(row, member));
});

const favorites = {op:'text',url:'https://e-hentai.org/favorites.php',member:'314',captureSession:true};
const sorted = {...favorites,url:favorites.url+'?inline_set=fs_f&favcat=0&f_search=a%26b+%E6%98%A5'};
const log = dir => readFileSync(join(tmp,dir,'favorites.log'),'utf8').trim().split('\n');
const data = value => [{data:value}];

test('用户资料：拒绝串号，限定论坛凭据，名称按链接、资料栏、标题提取纯文本', () => {
  const dir = 'profile', root = join(tmp,dir);
  mkdirSync(root);
  const req = {op:'profile', member:'314', proxy:'direct', url:'https://elsewhere.invalid/'};
  const manual = {...req,cookie:'ipb_member_id=314; ipb_pass_hash=fixtureOnly; igneous=ignore; sp=sort'};
  const title = '<title>  秋 &amp; 冬 - E-Hentai Forums </title>';
  const profile = '<div id="profilename"> <em>星河</em> </div>';
  const own = '<a href="index.php?x=1&amp;showuser=314&amp;view=full"> <b>春 &amp; 夏</b> &lt;海&gt; &quot;山&quot; &#39;月&#039; </a>';
  writeFileSync(join(root,'profile.html'), title + profile +
    '<script>var secret="fixtureOnly";</script><a href="?showuser=3140">别人</a>' + own);
  const a = run(dir,[{op:'profile'},{...manual,member:'315'},manual,signin('success'),req,{op:'status'}]);
  assert.deepEqual(a[0],data({loggedIn:false,member:'',name:''}));
  assert.match(a[1].error,/账号已改变/);
  const expected = data({member:'314',name:'春 & 夏 <海> "山" \'月\''});
  assert.deepEqual(a.slice(2),[expected,signed(),expected,member]);
  assert.equal(calls(dir),'profile\nPOST\nprofile\n');
  assert.doesNotMatch(JSON.stringify(a),/fixtureOnly|igneous|ipb_|<script|<a |<b>/);
  for (const [html,name] of [[title+profile,'星河'],[title,'秋 & 冬'],
    ['<SCRIPT type="text/javascript">var a="<a href=\'?showuser=314\'>fake</a>";</SCRIPT><div id="profilename"><div>朝禊</div></div>','朝禊'],
    ['<title>白夜 - Viewing Profile - E-Hentai Forums</title>','白夜'],
    ['<script>if(a < b && c > d) foo("<a href=\'?showuser=314\'>fake</a>")</SCRIPT>' +
      '<table class="ipbtable"><tr><td><DIV\nID = \'profilename\'><div><div>朝</div> 日</div><br>Rank</DIV></td></tr></table>', '朝 日'],
    ['<div class="home"><b><a title="春 > 秋" HREF="https://forums.e-hentai.org/index.php?showuser=314">四季</a></b></div>', '四季'],
    ['<!-- <a href="?showuser=314">假名</a> --><a href="https://elsewhere.invalid/?showuser=314">假名</a>' +
      '<a href="?showuser=314&amp;showuser=999">假名</a><span id="profilename"><b>星<script>privateBody</script></b>Rank</span>', '星'],
    ['<div id="profilename"><span>cf_clearance=privateBody</span></div>', ''],
    ['<script>var s = "id";</SCRIPT ><a title=\' href="?showuser=314" \' href="?showuser=3140">别名</a>'+
      '<DIV title="other id here" ID="profilename"><b>正确名</b></DIV>', '正确名'],
    ['same', '朝日'],
    ['<a href="?showuser=314">'+'月'.repeat(130)+'</a>','月'.repeat(120)],
    ['<title>Just a moment…</title>',''],['<span id=profilename>fixtureOnly</span>','']]) {
    writeFileSync(join(root,'profile.html'), html);
    assert.deepEqual(run(dir,[req]),[data({member:'314',name})]);
  }
});

test('账户检查：论坛验证、登录跳转、限流与网络错误可区分；资料入口只打开当前会员', () => {
  const dir = 'account-check', root = join(tmp,dir);
  mkdirSync(root);
  const auth = {member:'314', proxy:'direct', cookie:'ipb_member_id=314; ipb_pass_hash=fixtureOnly; igneous=ignore'};
  const profile = {...auth,op:'profile'};
  const home = {...auth,op:'text',url:'https://e-hentai.org/home.php'};
  for (const [body,forumReason,homeReason] of [
    ['challenge',/Cloudflare/,/浏览器验证/],
    ['header-only',/Cloudflare/,/浏览器验证/],
    ['forbidden',/拒绝访问/,/拒绝访问/],
    ['throttle',/频繁/,/频繁/],
    ['offline',/超时/,/超时/],
    ['bounce',/要求跳转/,/E-Hentai 要求重新登录/],
    ['foreign',/要求跳转/,/要求跳转/],
    ['other',/要求跳转/,/要求跳转/],
  ]) {
    writeFileSync(join(root,'profile.html'),body);
    writeFileSync(join(root,'home.html'),body);
    const a=run(dir,[profile,home]);
    assert.match(a[0].error,forumReason,body);
    assert.match(a[1].error,homeReason,body);
    assert.doesNotMatch(JSON.stringify(a),/fixtureOnly|privateBody|ipb_|<title>|ignore/);
  }
  assert.equal(calls(dir),'profile\nhome\n'.repeat(8));
  const open={...auth,op:'openProfile',url:'https://elsewhere.invalid/'};
  writeFileSync(join(root,'home.html'),'<script>privateBody</script><p>Image Limits</p>');
  const a=run(dir,[open,{...open,member:'315'},{op:'openProfile'},home]);
  assert.match(a[0][0].action,/https:\/\/forums\.e-hentai\.org\/index\.php\?showuser=314"/);
  assert.doesNotMatch(JSON.stringify(a),/fixtureOnly|privateBody|ipb_|elsewhere|ignore/);
  assert.match(a[1].error,/账号已改变/);
  assert.match(a[2].error,/请先登录/);
  assert.deepEqual(a[3],data('<p>Image Limits</p>'));
});

test('收藏排序的 302：只提交一次设置，立即使用更新的同源偏好并保留分组和搜索', () => {
  const ex = {...favorites,url:'https://exhentai.org/favorites.php'};
  const a = run('pref', [
    signin('success'), {...sorted,capture_session:'forum',session:'outside'}, favorites, ex,
    {...ex,url:ex.url+'?inline_set=fs_p'}, favorites, ex, {op:'status'},
    {...favorites,url:'https://e-hentai.org/g/123/abcdef1234/'},
    {op:'logout'}, signin('success'), favorites, ex,
  ]);
  assert.deepEqual(a, [
    signed(),data('filtered'),data('sorted'),data('default'),data('sorted'),data('sorted'),data('sorted'),member,
    data('<p>春</p>'),guest,signed(),data('default'),data('default'),
  ]);
  assert.deepEqual(log('pref'),Array(10).fill('capture'));
  assert.doesNotMatch(JSON.stringify(a),/fixtureOnly|intruder|ipb_|sk=|sp=|uconfig=/);
});

test('旧宿主、游客、手动 Cookie 均不读写偏好会话，也不能指定捕获名称', () => {
  const a = run('plain', [
    {...favorites,member:''}, signin('success'), sorted,
    {...sorted,captureSession:undefined}, {...favorites,captureSession:false},
    {...favorites,captureSession:'forum'}, {...favorites,cookie:cookie+'; sp=manual'},
    {...favorites,cookie:'igneous=manual'}, favorites,
  ]);
  assert.deepEqual(a, [
    data('default'),signed(),data('filtered'),data('filtered'),data('default'),
    data('default'),data('manual'),data('default'),data('sorted'),
  ]);
  assert.deepEqual(log('plain'),['plain','capture','capture','plain','plain','plain','plain','plain','plain','capture']);
});

test('排序跳转不得换站或改路径；换号后不带入旧偏好，不继续旧请求', () => {
  const change = word => ({...favorites,url:favorites.url+'?f_search='+word+'&inline_set=fs_p'});
  const a = run('switch', [
    signin('success'),change('foreign'),change('other'),change('switch'),favorites,{...favorites,member:'789'},
  ]);
  assert.match(a[1].error,/跳转/);
  assert.match(a[2].error,/排序跳转/);
  assert.match(a[3].error,/账号已改变/);
  assert.match(a[4].error,/账号已改变/);
  assert.deepEqual(a[5],data('default'));
  assert.deepEqual(log('switch'),Array(4).fill('capture'));
});

test('拒绝路径穿越、错误书页、任意站点、越权发帖与不安全的跳转', () => {
  const a = run('invalid', [
    {op:'remove', prefix:'eh-123-0123/../xy'},
    {op:'clear', keep:['../book']},
    {op:'download', ...page, url:url(2)},
    {op:'text', url:'https://e-hentai.org@attacker.example/'},
    {op:'text', url:'https://e-hentai.org/g/123/%2e%2e/'},
    {op:'text', url:'https://e-hentai.org/home.php', form:{reset:1},cookie},
    {op:'text', url:url(1)},
    {op:'download', ...page, page:5, url:url(5)},
    {op:'download', ...page, page:6, url:url(6)},
    {op:'thumb', nonce:'a'.repeat(32), url:'https://ehgt.org.attacker.example/first.gif?x=1&y=2'},
    {op:'login',username:'',password:'example'},
  ]);
  const errors = [/画廊标识/,/保留列表/,/不符/,/端口/,/站点接口/,/表单/,/站点接口/,/配额/,/图源/,/图源/,/请填写论坛用户名/];
  a.forEach((r, i) => assert.match(r.error, errors[i]));
});

test('批量补齐仅透传站点允许的 1–25 本，不使用账号写入参数', () => {
  const pair = [123,'abcdef1234'];
  const req = gidlist => ({op:'text',url:'https://api.e-hentai.org/api.php',
    json:{method:'gdata',gidlist,namespace:9,extra:true}});
  const a = run('metadata', [req(Array(25).fill(pair)), req(Array(26).fill(pair)),
    req([[0,'abcdef1234']]),req([[123,'../invalid']]),req([])]);
  assert.equal(a[0][0].data,'metadata');
  for (const err of a.slice(1)) assert.match(err.error,/画廊/);
});

test('评分和收藏用原生请求，剔除 API 密钥和私人 Tracker 链接', () => {
  const referer = 'https://e-hentai.org/g/123/abcdef1234/';
  const base = {op:'text', cookie, referer};
  const a = run('session', [
    {...base, url:referer},
    {...base, url:'https://api.e-hentai.org/api.php', json:{method:'rategallery', gid:123, token:'abcdef1234', rating:8}},
    {...base, url:'https://e-hentai.org/gallerypopups.php', form:{favcat:3, favnote:'', update:1}},
    {...base, url:'https://e-hentai.org/gallerytorrents.php'},
  ]);
  assert.deepEqual(a[0], [{data:'<p>春</p>'}]);
  assert.deepEqual(a[1], [{data:'{"rating_cnt":4}'}]);
  assert.deepEqual(a[2], [{data:'<p id="favorite-saved">ok</p>'}]);
  assert.deepEqual(JSON.parse(a[3][0].data), [{hash:'0011223344556677889900112233445566778899',title:'春'}]);
});

test('图片解析、换线、原图跳转、已缓存页复用与本地/混排图集顺序', () => {
  const download = {op:'download', ...page, url:url(1), cookie};
  const gallery = {op:'gallery', ...page, title:'春', count:2, start:1, page:2, proxy:'direct'};
  const a = run('read', [
    download, {...download, url:''}, {...download, original:true}, {...download,page:7,url:url(7),retry:true},
    {op:'chunk', ...page, offset:2}, {op:'scan', prefix}, {op:'scan', prefix, original:true},
    {...gallery, urls:['',url(2)]}, {...download,page:2,url:url(2)}, {...gallery,urls:[]},
    {...gallery,start:3,page:4,urls:[url(3),url(4)]},
    {op:'clear', keep:[prefix]}, {op:'scan', prefix}, {op:'remove', prefix}, {op:'scan', prefix},
  ]);
  for (const i of [0,1,2,3,8]) assert.deepEqual(a[i], [{data:{size:12}}]);
  assert.deepEqual(a[4], [{data:{size:12, offset:2, base64:Buffer.from('F89a012345').toString('base64'), mime:'image/gif'}}]);
  assert.deepEqual(a[5], [{data:[1,7]}]);
  assert.deepEqual(a[6], [{data:[1]}]);
  assert.deepEqual(a[7], [{online:2, title:'春', page:2}, {data:{start:1,count:2,page:2}}]);
  assert.equal(a[9][0].page, 2);
  assert.deepEqual(a[9][0].local.map(p => p.split(/[\\/]/).at(-1)), ['1.gif','2.gif']);
  assert.deepEqual(a[10], [{online:2, title:'春', page:2}, {data:{start:3,count:2,page:4}}]);
  assert.deepEqual(a[12], [{data:[1,2,7]}]);
  assert.deepEqual(a[14], [{data:[]}]);
});

test('本机整本必须返回 OpenGallery，不能因带标题或归属 ID 而变成在线只读图集', () => {
  const root = join(tmp, 'local-gallery', 'pages', prefix, 'normal');
  mkdirSync(root, {recursive:true});
  for (const name of ['1.gif','2.r.gif']) writeFileSync(join(root, name), 'GIF89a012345');
  const local = {op:'gallery', prefix, original:false, title:'本地', start:1, count:2, page:2,
    offline:true, urls:[], gallery_id:'a'.repeat(32)};
  const result = run('local-gallery', [local, {...local,count:3}, {...local,dynamic:true},
    {...local,urls:[url(1),url(2)]}, {...local,offline:false}], 'main.rhai');
  assert.deepEqual(Object.keys(result[0][0]).sort(), ['local','page']);
  assert.equal(result[0][0].page, 2);
  assert.deepEqual(result[0][0].local.map(p=>basename(p)), ['1.gif','2.r.gif']);
  assert.deepEqual(result[0][1].data, {start:1,count:2,page:2,offline:true});
  assert.match(result[1].error,/第 3 页未缓存/);
  assert.match(result[2].error,/离线阅读/);
  assert.match(result[3].error,/离线阅读/);
  assert.equal(result[4][0].gallery_id, local.gallery_id);
});

const prepare = {op:'prepareBook',prefix,original:false,count:4,title:"../水彩·春 $(1+1) ' & 路:径? 🎨",
  path:'D:\\bad', legacy:false,migrate:false};
const selected = (name, suffix = 'Custom') => {
  const root = resolve(tmp,name);
  const folder = join(root,'pages',prefix,'normal');
  const dest = resolve(tmp,name+' '+suffix);
  mkdirSync(folder,{recursive:true});
  mkdirSync(dest);
  writeFileSync(join(root,'download-dir.txt'),dest);
  return {root,folder,dest};
};
const images = dir => readdirSync(dir).filter(s => /\.(jpg|png|gif|webp)$/.test(s)).sort();

test('单副本书库：迁移已有页，补页直接写入外部，跨进程扫描、分块与本机图集都用相同原件', () => {
  const {folder,dest} = selected('custom',"独立读本 & 测试 '([1])");
  writeFileSync(join(folder,'1.jpg'),'GIF89a012345');
  writeFileSync(join(folder,'2.r.gif'),Buffer.from('iVBORw0KGgoAAAAN','base64'));
  writeFileSync(join(folder,'3.webp'),'RIFF0000WEBP');
  writeFileSync(join(folder,'ignore.txt'),'unrelated');
  const download = {op:'download',...page,page:4,url:url(4),cookie};
  const scan = {op:'scan',prefix};
  const a = run('custom', [prepare,scan,download,scan,{op:'asset',...page},
    {op:'chunk',...page,offset:2}, {op:'resetDownloadDir'}]);
  assert.equal(a[0].error, undefined);
  const dir = a[0][0].data;
  assert.equal(dir.custom,true);
  assert.equal(join(dest,basename(dir.path)),dir.path);
  assert.match(basename(dir.path),/水彩·春 \$\(1\+1\) ' & 路 径.*🎨 \[EH-123 标准\]$/);
  assert.deepEqual(a[1],data([1,2,3]));
  assert.deepEqual(a[2],data({size:12}));
  assert.deepEqual(a[3],data([1,2,3,4]));
  assert.deepEqual(a[4],data({external:true}));
  assert.equal(a[5][0].data.base64,Buffer.from('F89a012345').toString('base64'));
  assert.equal(a[6][0].data.custom,false);
  assert.deepEqual(images(folder),[]);
  assert.equal(readFileSync(join(folder,'ignore.txt'),'utf8'),'unrelated');
  const names = ['00001.gif','00002.png','00003.webp','00004.gif'];
  assert.deepEqual(images(dir.path), names);
  const gallery = {op:'gallery', prefix, count:4,start:1,page:2,offline:true,urls:[]};
  const b = run('custom', [{op:'clear',keep:[]}, {op:'bookDir',prefix}, prepare,scan,gallery,
    {...gallery,dynamic:true,offline:false},{op:'evict',items:[page]},{op:'remove',prefix},scan],'main.rhai');
  assert.deepEqual(b[1],data(dir));
  assert.deepEqual(b[2],data(dir));
  assert.deepEqual(b[3],data([1,2,3,4]));
  assert.deepEqual(b[4][0].local,names.map(n=>join(dir.path,n)));
  assert.match(b[5].error,/分段看图/);
  assert.deepEqual(images(dir.path),names);
  assert.deepEqual(b[8],data([]));
});

test('断点移动：绑定私有任务不随设置切换；中断后不能读旧缓存，重试接管同一目标，目录身份异常时停用', () => {
  const {folder,dest} = selected('resume');
  writeFileSync(join(folder,'1.gif'),'GIF89a012345');
  const migrate = {...prepare,migrate:true};
  const scan = {op:'scan',prefix};
  const a = run('resume',[{...prepare,legacy:true},prepare,migrate,{op:'chooseBookDir',prefix}], 'main.rhai');
  assert.deepEqual(a[0],data({path:folder,custom:false}));
  assert.deepEqual(a[1],a[0]);
  assert.equal(a[2].error,undefined);
  const dir = a[2][0].data;
  assert.match(a[3].error,/已确定/);
  // 模拟提交位置后应用退出：目标已有一些页，某些文件还在源目录。
  rmSync(join(folder,'ready.download'));
  writeFileSync(join(folder,'2.gif'),'GIF89a678901');
  const b = run('resume',[scan,migrate,scan], 'main.rhai');
  assert.match(b[0].error,/未完成/);
  assert.deepEqual(b[1],data(dir));
  assert.deepEqual(b[2],data([1,2]));
  assert.equal(readdirSync(dest).length,1);
  assert.deepEqual(images(folder),[]);
  writeFileSync(join(dir.path,'.asv-hentai'),'other-book',{flag:'r+'});
  writeFileSync(join(folder,'1.gif'),'GIF89a000000');
  const r = run('resume',[prepare,scan,{op:'asset',...page},{op:'chunk',...page,offset:0},
    {op:'download',...page,url:url(1),cookie}]);
  for (const result of r) assert.match(result.error,/标识不符/);
  assert.equal(readFileSync(join(dir.path,'00001.gif'),'utf8'),'GIF89a012345');
});

test('旧独立副本只能显式迁移，逐页校验；同长度冲突不动原件，修正后接管不另建目录', () => {
  const {folder,dest} = selected('old');
  const old = join(dest,'旧画册');
  mkdirSync(old);
  writeFileSync(join(folder,'export-dir.txt'),old);
  for(const n of [1,2]) {
    writeFileSync(join(folder,n+'.gif'),'GIF89a012345');
    writeFileSync(join(old,'0000'+n+'.gif'),n===2?'GIF89a012346':'GIF89a012345');
  }
  const m = {...prepare,count:2,migrate:true};
  const a = run('old',[prepare,m],'main.rhai');
  assert.deepEqual(a[0],data({path:folder,custom:false}));
  assert.match(a[1].error,/内容不一致/);
  assert.deepEqual(images(folder),['1.gif','2.gif']);
  writeFileSync(join(old,'00002.gif'),'GIF89a012345');
  const b = run('old',[m,{op:'scan',prefix}], 'main.rhai');
  assert.deepEqual(b[0],data({path:old,custom:true}));
  assert.deepEqual(b[1],data([1,2]));
  assert.deepEqual(images(folder),[]);
  assert.deepEqual(readdirSync(dest),['旧画册']);
});

test('跨卷复制分支：重启后核对暂存页的已有字节再续写，冲突时保留原件', () => {
  const {root,folder} = selected('cross');
  // 强制走与其他卷相同的分支，测试不会访问 .work 之外的磁盘或启动窗口。
  const script = join(root,'cross.rhai');
  writeFileSync(script,readFileSync('main.rhai','utf8')
    .replace('[IO.Path]::GetPathRoot($src) -eq [IO.Path]::GetPathRoot($file)', '$false'));
  const dir = run('cross',[prepare],script)[0][0].data;
  rmSync(join(folder, 'ready.download'));
  const bytes = Buffer.alloc(1024 * 1024 + 15, 0x37);
  bytes.write('GIF89a');
  const filename = join(folder,'1.gif');
  writeFileSync(filename, bytes);
  const part = join(dir.path,readFileSync(join(dir.path,'.asv-hentai'),'utf8').slice(0,12)+'.00001.gif.part');
  writeFileSync(part,'unrelated');
  assert.match(run('cross',[prepare],script)[0].error,/冲突/);
  assert.deepEqual(readFileSync(filename), bytes);
  assert.equal(readFileSync(part,'utf8'),'unrelated');
  writeFileSync(part,bytes.subarray(0,1024 * 1024 + 2));
  assert.deepEqual(run('cross',[prepare],script)[0],data(dir));
  assert.deepEqual(readFileSync(join(dir.path,'00001.gif')), bytes);
  assert.deepEqual(images(folder),[]);
});

test('另存为只选择一次，不改默认目录，排队重启仍绑定该位置；已绑定任务不可重选，按画质隔离', () => {
  const {root,dest} = selected('once');
  const once = resolve(tmp,'仅这次');
  mkdirSync(once);
  const script = join(root,'pick-one.rhai');
  // 仅替换交互式选择动作。实际初始化、迁移、默认设置和文件操作走真实脚本。
  writeFileSync(script,readFileSync('main.rhai','utf8').replace('fn windows_folders(request) {',
    'fn windows_folders(request) { if request.choose == true { return '+JSON.stringify(once)+'; }'));
  const choose = {op:'chooseBookDir',prefix,path:'C:\\other'};
  const a = run('once',[choose,choose,{op:'downloadDir'}],script);
  assert.deepEqual(a[0],data({path:once,custom:true}));
  assert.match(a[1].error,/已确定/);
  assert.deepEqual(a[2],data({path:dest,custom:true}));
  const b = run('once',[prepare,choose,{...prepare,original:true}],'main.rhai');
  assert.equal(b[0][0].data.path.startsWith(once+'\\'),true);
  assert.match(b[1].error,/已确定/);
  assert.equal(b[2][0].data.path.startsWith(dest+'\\'),true);
});

test('脚本只允许三种文件夹提示，首次命名随语言切换，已有绑定不重命名', () => {
  const {root} = selected('locales');
  const script = join(root,'picker.rhai');
  // 用脚本接收选择窗的实际参数，不启动交互窗口，也不接受来自页面的任意提示。
  writeFileSync(script,readFileSync('main.rhai','utf8').replace('fn windows_folders(request) {',
    'fn windows_folders(request) { if request.choose == true { throw request.prompt; }'));
  const a = run('locales',[
    {op:'chooseBookDir', prefix, language:'en'},
    {op:'chooseDownloadDir', language:'ja'},
    {op:'chooseDownloadDir', language:'unknown', prompt:'other'},
    {...prepare, language:'ja'}, {...prepare, language:'en'},
    {...prepare, language:'en', original:true},
  ],script);
  assert.match(a[0].error, /this gallery only/);
  assert.match(a[1].error, /既定の保存先/);
  assert.match(a[2].error, /默认下载文件夹/);
  assert.match(a[3][0].data.path, /EH-123 標準\]$/);
  assert.deepEqual(a[3], a[4]);
  assert.match(a[5][0].data.path, /EH-123 Original\]$/);
});

test('选择和打开目录：仿真仅替换交互入口，忽略页面路径，取消保留配置，拒绝非目录和路径穿越', () => {
  const root = resolve(tmp,'pick');
  const custom = resolve(tmp,'目标文件夹');
  const folder = join(root,'pages',prefix,'original');
  const file = join(root,'fake.exe');
  mkdirSync(folder,{recursive:true});
  mkdirSync(custom);
  writeFileSync(file,'not an application');
  const script = join(root,'folders.rhai');
  writeFileSync(script, readFileSync('main.rhai','utf8')
    .replace('exec(explorer, [dir.path])', 'fake_explorer(explorer, [dir.path])')
    .replace('exec(exe, [','fake_chooser(exe, [') +
    '\nfn fake_explorer(exe,a) { if !exe.ends_with("explorer.exe") || a.len()!=1 { throw "调用越界"; } #{success:true} }\n' +
    'fn fake_chooser(exe,a) { if !exe.ends_with("powershell.exe") { throw "调用越界"; } let p=' +
    JSON.stringify(join(root,'picked')) + '; let v=if fs_exists(p) { "" } else { '+JSON.stringify(custom)+
    ' }; fs_write(p,"1"); #{success:true, code:0,stdout_truncated:false,stdout:v} }\n');
  const open = {op:'openDir',path:'C:\\ignored'};
  const choose = {op:'chooseDownloadDir',path:file};
  const a = run('pick', [open,choose,choose,open,{...open,prefix,original:true},
    {...open,prefix:'../outside'},{op:'resetDownloadDir'}],script);
  assert.deepEqual(a[0],data({path:join(root,'pages'),custom:false}));
  assert.deepEqual(a[1],data({path:custom,custom:true}));
  assert.deepEqual(a[2],data(null));
  assert.deepEqual(a[3],a[1]);
  assert.deepEqual(a[4],data({path:folder,custom:false}));
  assert.match(a[5].error,/画廊标识/);
  assert.deepEqual(a[6],a[0]);
  for (const bad of [file, root+'\\..\\pick', '\\\\remote\\share', root+'\\foo:stream']) {
    writeFileSync(join(root,'download-dir.txt'),bad);
    assert.match(run('pick',[open],script)[0].error,/文件夹|本机磁盘|路径无效/);
  }
});

test('私有资源从校验过的页缓存登记，分块读回、释放及拒绝越界路径', () => {
  const asset = {op:'asset', ...page};
  const get = {readAsset:'asset-1', offset:3, length:4};
  const a = run('assets', [
    asset, {op:'download', ...page, url:url(1), cookie},
    {...asset,path:'../test.txt'}, get, {...get,offset:12},
    {op:'release',id:'asset-1'}, get, {...asset,prefix:'../cache'},
  ]);
  assert.deepEqual(a[0],[{data:null}]);
  assert.deepEqual(a[2],[{data:{id:'asset-1',mime:'image/gif',size:12}}]);
  assert.deepEqual(a[3],[{size:12,bytes:[...Buffer.from('89a0')]}]);
  assert.deepEqual(a[4],[{size:12,bytes:[]}]);
  assert.deepEqual(a[5],[{data:true}]);
  assert.match(a[6].error,/invalid_asset/);
  assert.match(a[7].error,/画廊标识/);
});

test('缩略图无个人凭据、不保留临时响应；对 200 错误页也做格式检查', () => {
  const req = {op:'thumb',nonce:'a'.repeat(32),cookie};
  const a = run('thumbs', [
    {...req,url:'https://ehgt.org/first.gif?x=1&y=2'}, {...req,url:'https://s.exhentai.org/bad'},
  ]);
  assert.equal(a[0][0].data.mime, 'image/gif');
  assert.match(a[1].error, /缩略图/);
  assert.deepEqual(readdirSync(join(tmp, 'thumbs', 'previews')), []);
});

test('单页换线：坏图可替换，下载失败保留上一版，不影响相邻页', () => {
  const dir = join(tmp, 'retry', 'pages', prefix, 'normal');
  mkdirSync(dir, {recursive:true});
  for (const name of ['1.gif', '8.jpg', '9.gif']) writeFileSync(join(dir, name), 'GIF89a-invalid');
  const retry = {op:'download', ...page, retry:true, url:url(1)};
  const a = run('retry', [
    retry, {op:'scan', prefix}, {op:'chunk', ...page, offset:0},
    {...retry, page:8, url:url(8)}, {op:'scan', prefix}, retry,
  ]);
  assert.deepEqual(a[0], [{data:{size:12}}]);
  assert.deepEqual(a[1], [{data:[1,8,9]}]);
  assert.equal(a[2][0].data.size, 12);
  assert.match(a[3].error, /有效图片/);
  assert.deepEqual(a[4], a[1]);
  assert.deepEqual(a[5], a[0]);
  assert.equal(readFileSync(join(dir, '1.gif'), 'utf8'), 'GIF89a012345');
  for (const name of ['8.jpg', '9.gif']) assert.equal(readFileSync(join(dir, name), 'utf8'), 'GIF89a-invalid');
});

test('多格式缓存分块续读，不误删登录资料或普通文件', () => {
  const dir = join(tmp, 'cache', 'pages', ex, 'normal');
  mkdirSync(dir, {recursive:true});
  const data = Buffer.alloc(1048577);
  data.write('RIFF0000WEBP');
  writeFileSync(join(dir, '9.webp'), data);
  writeFileSync(join(dir, '10.png'), Buffer.from('iVBORw0KGgoAAAAN','base64'));
  writeFileSync(join(dir, '11.jpg'), Buffer.from('/9j/4AAQSkZJRgAB','base64'));
  writeFileSync(join(dir, '12.jpg'), '<p>登录验证</p>');
  writeFileSync(join(tmp, 'cache', 'pages', 'keep.txt'), 'keep');
  const a = run('cache', [
    {op:'scan', prefix:ex}, {op:'chunk', prefix:ex, page:9, offset:1048576},
    {op:'clear', keep:[]}, {op:'scan', prefix:ex},
  ]);
  assert.deepEqual(a[0], [{data:[9,10,11]}]);
  assert.deepEqual(a[1], [{data:{size:data.length, offset:1048576, base64:'AA==', mime:'image/webp'}}]);
  assert.deepEqual(a[3], [{data:[]}]);
  assert.deepEqual(readdirSync(join(tmp, 'cache', 'pages')), ['keep.txt']);
});

test('跨账号的写操作不提交，自动淘汰仅作用于指定书目、画质和页码', () => {
  const base = join(tmp, 'evict', 'pages', prefix);
  for (const quality of ['normal','original']) {
    const dir=join(base,quality);
    mkdirSync(dir,{recursive:true});
    for(const file of ['1.gif','2.r.gif'])writeFileSync(join(dir,file),'GIF89a012345');
  }
  const out=run('evict',[
    {op:'text',cookie,member:'999',url:'https://e-hentai.org/gallerypopups.php',form:{favcat:4}},
    {op:'evict',items:[{...page,page:2}]},
    {op:'scan',prefix},{op:'scan',prefix,original:true}
  ]);
  assert.match(out[0].error,/账号已改变/);
  assert.deepEqual(out[2],[{data:[1]}]);
  assert.deepEqual(out[3],[{data:[1,2]}]);
});
