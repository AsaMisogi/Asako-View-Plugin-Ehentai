import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {chromium} from '../.work/node_modules/playwright-core/index.mjs';

const read = path => readFileSync(path, 'utf8');
const base = 'https://e-hentai.org/g/123/abcdef1234/';
const gallery = {
  op:'gallery', prefix:'eh-123-abcdef1234', dynamic:true, title:'春', start:1, page:14,
  count:10000, batch:4, index:{1:'abcdef0011'}, proxy:'direct', member:'314',
};

// 只替换联网与会话读取，保留清单加载、动作解析、单页回调和登出撤销的真实宿主路径。
function run(t, messages) {
  const dir = mkdtempSync('.work/dynamic-');
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const script = join(dir, 'fixture.rhai');
  const log = join(dir, 'requests.txt');
  writeFileSync(log, '');
  const fixture = read('main.rhai')
    .replaceAll('https_request(', 'fake_request(')
    .replaceAll('https_session_cookie(', 'fake_cookie(');
  writeFileSync(script, fixture + `
    fn fake_cookie(name, url) {
      if name != "forum" || url != forum() { throw "错误会话"; }
      "ipb_member_id=314; ipb_pass_hash=example"
    }
    fn fake_request(o) {
      if o.proxy != "direct" || !o.headers.Cookie.contains("ipb_member_id=314") { throw "缺少代理或登录"; }
      if !o.url.starts_with("https://e-hentai.org/") { throw "错误来源"; }
      let path = o.url.sub_string(21);
      fs_append(${JSON.stringify(log)}, path + "\\n");
      if path == "g/123/abcdef1234/?p=3&hc=1" {
        let html = "<div id='gdt'><a href='https://invalid.example/s/badbad0000/123-14'></a>";
        html += "<a href='/s/badbad0000/456-14'></a><a href='/s/badbad0000/123-141'></a>";
        html += "<a\\nhref = '/s/abcdef0014/123-14/?extra=1'></a></div>";
        return #{status:200,body:html};
      }
      if path.starts_with("s/") && o.headers.Referer == "${base}" {
        if path.ends_with("-5") { return #{status:429}; }
        if path.ends_with("-6") { return #{status:403}; }
        if path.ends_with("-7") { return #{status:404}; }
        if path.ends_with("-8") { return #{status:200,body:"<img id='img' src='https://ehgt.org/509.gif'>"}; }
        if path.ends_with("-9") { return #{status:200,body:"<img id='img' src='https://ehgt.org.invalid/secret'>"}; }
        return #{status:200,body:"<img id='img' src='https://cdn.hath.network:4444/i?sig=example'>"};
      }
      throw "不应访问此页";
    }
  `);
  const proc = spawnSync('.work/host/target/debug/host.exe', [script, dir], {
    input:messages.map(m => JSON.stringify(m)).join('\n')+'\n', encoding:'utf8',
  });
  assert.equal(proc.status, 0, proc.stderr);
  assert.doesNotMatch(proc.stdout, /example|ipb_pass_hash/);
  return {results:proc.stdout.trim().split('\n').map(line => JSON.parse(line)), requests:read(log)};
}

test('真实宿主：打开整本不取图，复用已知页键，跨组只读目标目录，可续签且登出即撤销', t => {
  const {results, requests} = run(t, [
    gallery, {resolve:1}, {resolve:14}, {resolve:14,reason:'refresh'}, {resolve:15},
    {resolve:10001}, {resolve:1,reason:'prefetch'}, {op:'logout'}, {resolve:1},
  ]);
  assert.deepEqual(results[0], [
    {dynamic:10000, title:'春', page:14, session:'forum', proxy:'direct', prefetch:'none'},
    {data:{count:10000, page:14, start:1}},
  ]);
  const image = [{origin:'https://cdn.hath.network:4444', headers:['referer','user-agent'], expires_at:null}];
  assert.deepEqual(results.slice(1,4), [image, image, image]);
  assert.deepEqual(results.slice(4,7).map(r=>r.error), ['NotFound','InvalidRequest','InvalidRequest']);
  assert.equal(results.at(-1).error, 'Cancelled');
  const group = 'g/123/abcdef1234/?p=3&hc=1\n';
  assert.equal(requests, 's/abcdef0011/123-1\n' + (group+'s/abcdef0014/123-14\n').repeat(2) + group);
});

test('真实宿主：拒绝临时会话、原图、越界或污染的页键，按状态报告登录、限流和不可见', t => {
  const index = Object.fromEntries([5,6,7,8,9].map(n=>[n,'abcdef000'+n]));
  const invalid = [{cookie:'igneous=temporary'}, {original:true}, {batch:0}, {member:'999'},
    {index:{1:'bad/target'}}, {count:10001}, {index:{10001:'abcdef0001'}}];
  const {results,requests} = run(t, [
    ...invalid.map(fields=>({...gallery,...fields})), {...gallery,index}, ...[5,6,7,8,9].map(resolve=>({resolve})),
  ]);
  assert.ok(results.slice(0,invalid.length).every(r=>r.error));
  const errors = results.slice(-5).map(r=>r.error);
  assert.match(errors[0], /^RateLimited/);
  assert.equal(errors[1], 'LoginRequired');
  assert.equal(errors[2], 'NotFound');
  assert.match(errors[3], /^RateLimited/);
  assert.equal(errors[4], 'ResolverFailed');
  assert.equal(requests.trim().split('\n').length, 5);
});

test('原生入口：新版默认按需整本，可选分段；旧版、临时 Cookie 和优先原图保留分段', async t => {
  const browser = await chromium.launch({channel:'msedge',headless:true});
  t.after(()=>browser.close());
  const tab = await browser.newPage({viewport:{width:390,height:710}});
  tab.setDefaultTimeout(4500);
  const errors = [];
  tab.on('pageerror',e=>errors.push(e.message));
  await tab.route('**/*',route=>{
    const {host,pathname} = new URL(route.request().url());
    if (host !== 'asako.invalid' || !/^\/\w+\.(html|css|js)$/.test(pathname)) return route.abort();
    const type = {html:'text/html',js:'text/javascript',css:'text/css'}[pathname.split('.')[1]];
    return route.fulfill({body:read(pathname.slice(1)),contentType:type});
  });
  const sdk = read('../Asako-View/crates/asakoview-app/src/extensions/sdk.js');
  await tab.addInitScript({content:'window.chrome.webview=new EventTarget();'+sdk});
  const dialog = tab.locator('dialog');
  const open = () => tab.getByRole('button',{name:'用 Asako 看图器打开'}).click();
  const click = name => dialog.getByRole('button',{name,exact:true}).click();
  const submit = async () => {
    await click('打开');
    await dialog.waitFor({state:'hidden'});
    return tab.evaluate(()=>calls.at(-1));
  };
  const mount = async dynamic => {
    await tab.goto('https://asako.invalid/index.html',{waitUntil:'domcontentloaded'});
    await tab.evaluate(({dynamic,base})=>{
      const port = chrome.webview;
      const send = data => port.dispatchEvent(new MessageEvent('message',{data}));
      const links = Array.from({length:10},(_,i)=>'<a href="/s/abcdef0011/123-'+(i+1)+'"></a>').join('');
      const detail = '<h1 id="gn">春日旅行</h1><p class="gpc">Showing 1 - 10 of 61 images</p><div id="gdt">'+links+'</div>';
      window.calls = [];
      port.postMessage = ({type,id,data:m})=>{
        if(type!=='invoke') return;
        calls.push(m);
        const data = {status:{loggedIn:true,member:'314'},text:detail,scan:window.cached||[],
          gallery:{start:m.start,count:m.count}}[m.op];
        send({type:'reply',id,data});
      };
      send({type:'asako:visibility',active:true});
      send({type:'init',launch:{url:base},colors:{surface:'#ffffff'},capabilities:{dynamic_gallery:dynamic}});
    },{dynamic,base});
    await open();
  };
  await mount(true);
  assert.equal(await dialog.locator('select').inputValue(),'all');
  await dialog.getByPlaceholder('起始页').fill('57');
  await tab.screenshot({path:'.work/native-dynamic.png',animations:'disabled'});
  const book = await submit();
  assert.deepEqual([book.dynamic,book.start,book.page,book.count,book.batch,book.member], [true,1,57,61,10,'314']);
  assert.equal(book.index[10],'abcdef0011');
  assert.ok(!book.urls && !book.cookie);
  assert.equal(await tab.evaluate(()=>calls.filter(m=>m.op==='text').length),1);
  await open();
  await dialog.locator('select').selectOption('3');
  await dialog.getByPlaceholder('起始页').fill('1');
  assert.equal((await submit()).urls.length,3);
  await tab.getByText('在 Asako 打开下一组 · 4').waitFor();
  await tab.evaluate(async()=> (await import('/library.js')).sessionCookie('igneous=temporary','314'));
  await open();
  assert.equal(await dialog.locator('option[value="all"]').count(),0);
  await dialog.getByPlaceholder('起始页').fill('1');
  const manual = await submit();
  assert.ok(!manual.dynamic && manual.cookie && manual.urls.length===10);
  await tab.evaluate(async()=>{
    const mod=await import('/library.js');
    mod.sessionCookie('','314');
    mod.configure({original:true});
  });
  await open();
  assert.equal(await dialog.locator('option[value="all"]').count(),0);
  await click('取消');
  await tab.evaluate(async()=> (await import('/library.js')).configure({original:false}));
  await open();
  await tab.evaluate(()=>window.cached=Array.from({length:61},(_,i)=>i+1));
  const local = await submit();
  assert.ok(!local.dynamic && !local.urls.length && local.count===61);
  await tab.getByText(/在 Asako 打开下一组/).waitFor({state:'hidden'});
  await mount(false);
  assert.equal(await dialog.locator('option[value="all"]').count(),0);
  assert.deepEqual(errors,[]);
});
