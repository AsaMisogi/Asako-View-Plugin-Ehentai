import {test, before, after} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from '../.work/node_modules/playwright-core/index.mjs'

// 在 Edge 中运行真正的阅读器。所有资源经本地路由提供，不接触站点、账号或历史。
let browser
before(async () => { browser = await chromium.launch({channel:'msedge', headless:true}) })
after(async () => browser?.close())
const source = name => readFile(new URL('../' + name, import.meta.url), 'utf8')
const shell = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="reader.css"><div id="reader"></div>`
const theme = `:root {
 --canvas:#dfe6d6;--chrome:#eaf0e2;--surface:#f7f9ef;--elevated:#fffff7;--line:#d4dfca;
 --ink:#203b30;--muted:#5c705e;--accent:#34694d;--soft:#deedda;
}`
async function boot(t, opts = {}) {
  const tab = await browser.newPage({viewport:{width:1120, height:760}, hasTouch:true})
  t.after(() => tab.close())
  tab.setDefaultTimeout(4500)
  const errors = []
  tab.on('pageerror', error => errors.push(error))
  t.after(() => assert.deepEqual(errors, []))
  await tab.route('**/*', route => {
    const name = new URL(route.request().url()).pathname.slice(1)
    if (name === 'index.html') return route.fulfill({body:shell, contentType:'text/html'})
    if (['reader.css','style.css','reader.js'].includes(name)) return source(name).then(body =>
      route.fulfill({body, contentType:name.endsWith('css') ? 'text/css' : 'text/javascript'}))
    return route.abort()
  })
  await tab.goto('https://reader.invalid/index.html')
  await tab.addStyleTag({content:theme})
  await tab.evaluate(async ({start=1, pages=23, settings={}, fail, slow}) => {
    const {openReader} = await import('./reader.js')
    const calls = window.calls = {pages:[], loads:[], marks:[], opts:[], cancelled:[], urls:0}
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL
    URL.createObjectURL = blob => { calls.urls++; return create(blob) }
    URL.revokeObjectURL = url => { calls.urls--; return revoke(url) }
    window.stopReading = openReader({
      root:document.getElementById('reader'), title:'四季旅帖 · 風と森の絵本 <絵>',
      pages, start, settings, bookmarks:[],
      progress:n => calls.pages.push(n), saveSettings:patch => calls.opts.push(patch),
      toggleBookmark:n => {
        if (calls.marks.includes(n)) {
          calls.marks = calls.marks.filter(v => v !== n)
          return false
        }
        calls.marks.push(n)
        return true
      },
      native:n => calls.native = n, close:() => stopReading(),
      load:async (n, {signal, retry, prefetch}) => {
        calls.loads.push({n, retry, prefetch})
        if (slow === n) await new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => { calls.cancelled.push(n); reject(signal.reason) })
        })
        if (fail === n && !retry) throw Error('加载出错 <button>假按钮</button>')
        const canvas = document.createElement('canvas')
        canvas.width = 600
        canvas.height = n % 2 ? 900 : 825
        const c = canvas.getContext('2d')
        c.fillStyle = n % 2 ? '#e9d5b0' : '#adcdd4'
        c.fillRect(0,0,600,900)
        c.fillStyle = '#1d5060'
        c.fillRect(48,48,504,105)
        c.font = 'bold 44px sans-serif'
        c.fillStyle = '#fff'
        c.fillText('四季旅帖 · ' + n, 72,116)
        c.fillStyle = '#dc6742'
        c.beginPath()
        c.arc(380,365,130,0,2*Math.PI)
        c.fill()
        for (let j=0;j<4;j++) {
          c.fillStyle = ['#71998d','#32746f','#214653','#13393f'][j]
          c.beginPath()
          c.moveTo(0,900)
          for (let i=0;i<=600;i++) c.lineTo(i, 445 + j*100 + 64*Math.sin(i/120+n+j*2))
          c.lineTo(600,900)
          c.fill()
        }
        return new Promise(resolve => canvas.toBlob(resolve))
      }
    })
  }, opts)
  return tab
}
async function shot(tab, name) {
  if (!process.env.READER_SHOTS) return
  await tab.waitForTimeout(260)
  await tab.screenshot({path:'.work/reader/' + name + '.png'})
}
const showing = (tab, n) => tab.waitForSelector(`[data-page="${n}"] img`)
const call = (tab, id) => tab.click(`[data-r="${id}"]`)

test('封面、双页、右翻、页码、书签和原生交接使用同一真实页码', async t => {
  const p = await boot(t, {settings:{layout:'double', rtl:true}})
  await showing(p,1)
  await p.waitForFunction(() => calls.loads.length === 3)
  assert.equal(await p.locator('.er-page').count(), 1)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(x => x.prefetch)), [false,true,true])
  await p.keyboard.press('ArrowLeft')
  await showing(p,2)
  await showing(p,3)
  await shot(p,'spread')
  assert.equal(await p.evaluate(() => calls.loads.filter(x => x.n === 2).length), 1)
  assert.ok((await p.locator('[data-page="2"]').boundingBox()).x > (await p.locator('[data-page="3"]').boundingBox()).x)
  await p.keyboard.press('g')
  await p.keyboard.type('9')
  await p.keyboard.press('Enter')
  await showing(p,9)
  await p.keyboard.press('b')
  await p.keyboard.press('ArrowRight')
  await showing(p,6)
  await call(p,'more')
  await p.click('[data-jump="9"]')
  await showing(p,9)
  await call(p,'native')
  assert.equal(await p.evaluate(() => calls.native), 9)
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => calls.urls), 0)
})

test('条漫万页直达、当前页锚点、受限解码与键盘缩放', async t => {
  const p = await boot(t,{start:6500,pages:10000,settings:{layout:'strip', preload:0}})
  await showing(p,6500)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(x => x.n)), [6500])
  await p.keyboard.press('End')
  await showing(p,10000)
  await p.keyboard.press('Home')
  await showing(p,1)
  await call(p,'plus')
  await p.waitForFunction(() => document.querySelector('[data-r="reset"]').textContent === '125%')
  await call(p,'reset')
  await p.mouse.move(525,310)
  for (let i=0; i<12; i++) {
    await p.mouse.wheel(0,1450)
    await p.waitForTimeout(40)
  }
  const state = await p.evaluate(() => calls)
  assert.ok(state.pages.at(-1) >= 10)
  assert.ok(state.urls <= 2)
  await p.setViewportSize({width:340,height:700})
  await call(p,'settings')
  await shot(p,'narrow')
  assert.ok(await p.evaluate(() => [...document.querySelectorAll('.er-bar,.er-panel')].every(el => el.scrollWidth <= el.clientWidth)))
})

test('请求中断、错误提示纯文本与手动重试', async t => {
  const p = await boot(t, {slow:1, fail:2, settings:{preload:0}})
  await p.keyboard.press('ArrowRight')
  await p.waitForSelector('.er-error')
  assert.equal(await p.locator('.er-error button').count(), 1)
  assert.deepEqual(await p.evaluate(() => calls.cancelled), [1])
  await call(p,'retry')
  await showing(p,2)
  assert.equal(await p.evaluate(() => calls.loads.at(-1).retry), true)
  await shot(p,'single')
  await p.touchscreen.tap(520,355)
  assert.equal(await p.locator('.er-bar').first().isVisible(), false)
  await p.touchscreen.tap(520,355)
  assert.equal(await p.locator('.er-bar').first().isVisible(), true)
})

test('宽度适配时提示在视口内；拖动进度不请求沿途的页面', async t => {
  const p = await boot(t, {settings:{fit:'width',preload:0}, pages:100, fail:1})
  await p.waitForSelector('.er-error')
  const retry = await p.locator('[data-r="retry"]').boundingBox()
  assert.ok(retry.y > 48 && retry.y + retry.height < 700)
  const track = await p.locator('.er-track').boundingBox()
  await p.mouse.move(track.x + 5, track.y + 9)
  await p.mouse.down()
  await p.mouse.move(track.x + track.width - 2, track.y + 9, {steps:12})
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.n)), [1])
  await p.mouse.up()
  await showing(p,100)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.n)), [1,100])
  assert.equal(await p.locator('.er-screen').evaluate(el => el.scrollTop), 0)
  await p.mouse.move(700,500)
  await p.mouse.down()
  await p.mouse.move(700,200, {steps:5})
  await p.mouse.up()
  assert.ok((await p.locator('.er-screen').evaluate(el => el.scrollTop)) > 250)
  await p.keyboard.press('Control+2')
  assert.equal(await p.locator('.er-screen').evaluate(el => el.scrollTop), 0)
})

test('隐藏窗口暂停预读，预读失败后只在翻到该页时重试', async t => {
  const p = await boot(t, {settings:{preload:2}, fail:2})
  await p.evaluate(() => {
    window.asako = {active:false}
    dispatchEvent(new Event('asako:active'))
  })
  await p.waitForTimeout(300)
  assert.equal(await p.evaluate(() => calls.loads.length), 1)
  await p.evaluate(() => {
    window.asako.active = true
    dispatchEvent(new Event('asako:active'))
  })
  await showing(p,1)
  await p.waitForFunction(() => calls.loads.length >= 2)
  await call(p,'plus')
  await p.waitForTimeout(260)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.n)), [1,2])
  await p.keyboard.press('PageDown')
  await p.waitForSelector('.er-error')
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.prefetch)), [false,true,false])
})

test('主动开启的自动模式在翻页失败时停下，亮度随设置保存', async t => {
  const p = await boot(t, {fail:2, settings:{readSeconds:3,preload:0}})
  await showing(p,1)
  await call(p, 'settings')
  await p.locator('[data-r="brightness"]').press('Home')
  assert.deepEqual(await p.evaluate(() => calls.opts.at(-1)), {brightness:40})
  await p.keyboard.press('Escape')
  await p.keyboard.press('a')
  await p.waitForSelector('.er-error')
  assert.equal(await p.locator('[data-r="auto"]').getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await p.evaluate(() => calls.pages), [1,2])
})
