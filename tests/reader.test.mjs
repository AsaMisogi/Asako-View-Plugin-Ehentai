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
    if (['reader.css','style.css','reader.js','i18n.js'].includes(name)) return source(name).then(body =>
      route.fulfill({body, contentType:name.endsWith('css') ? 'text/css' : 'text/javascript'}))
    return route.abort()
  })
  await tab.goto('https://reader.invalid/index.html')
  await tab.addStyleTag({content:theme})
  await tab.evaluate(async ({start=1, pages=23, settings={}, fail, slow, timeout, demo=false}) => {
    const {openReader} = await import('./reader.js')
    const {setLanguage} = await import('./i18n.js')
    const calls = window.calls = {pages:[], loads:[], previews:[], marks:[], opts:[], cancelled:[], urls:0}
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL
    URL.createObjectURL = blob => { calls.urls++; return create(blob) }
    URL.revokeObjectURL = url => { calls.urls--; return revoke(url) }
    // 主图与底栏预览使用同一本虚构插画集的相同画面，缩略图不经过 load。
    // 只由页码决定配色和山脊线，切换语言不会改动书名或画面内容。
    function landscape(n,thumb) {
      const canvas = document.createElement('canvas')
      const height = !demo && n % 2 === 0 ? 825 : 900
      canvas.width = thumb ? 144 : 600
      canvas.height = height * canvas.width / 600
      const c = canvas.getContext('2d')
      c.scale(canvas.width/600,canvas.height/900)
      const [sky, sun, deep, ink] = [
        ['#f6d99e','#ee7648','#38736a','#163a40'],
        ['#476393','#ffedb5','#264561','#13243a'],
        ['#eed9b7','#e48359','#ad6455','#552e36'],
        ['#87bbb8','#fdf5d3','#377384','#153546'],
        ['#d89987','#fcdf95','#69586c','#232836'],
        ['#aac9d9','#fff2ce','#5a7f94','#203948'],
      ][n%6]
      const grad = c.createLinearGradient(0,0,0,540)
      grad.addColorStop(0, sky)
      grad.addColorStop(1, '#f6e3bf')
      c.fillStyle = grad
      c.fillRect(0,0,600,900)
      const x0 = 150 + (n*43)%300, y0 = 215+(n*38)%140
      c.fillStyle = sun
      c.beginPath()
      c.arc(x0,y0,94,0,Math.PI*2)
      c.fill()
      let seed=n*299
      const random=()=>((seed=seed*16807%2147483647)/2147483647)
      if (n%6===1) {
        c.fillStyle='#fffce2'
        for (let j=0; j<130; j++) c.fillRect(random()*600,random()*450,1+random()*2,2)
      } else {
        c.strokeStyle=ink
        c.lineWidth=2.5
        for (let j=0; j<6; j++) {
          const x=(x0 <300?350:55)+j*27+random()*12, y=245-j*21+random()*60
          const r=4+random()*10
          c.beginPath()
          c.moveTo(x-r,y-r*.4)
          c.quadraticCurveTo(x-r,y-r*.4,x,y+r*.3)
          c.quadraticCurveTo(x+r*.4,y-r*.4,x+r,y-r*.4)
          c.stroke()
        }
      }
      for (let j=0; j<6; j++) {
        const ridge=x=>425+j*74+77*Math.sin(x/150+n+j*1.9)+25*Math.cos(x/55+n+j)
        c.fillStyle=j<3?deep:ink
        c.globalAlpha=[.3,.45,.65,.55,.78,1][j]
        c.beginPath()
        c.moveTo(0,900)
        for (let x=0;x<=600;x+=2) c.lineTo(x,ridge(x)+random()*4)
        c.lineTo(600,900)
        // 把杉林和山脊画进同一路径，避免重复叠色。
        if (j>=2) for(let x=0;x<=600;x+=3+j) {
          const y=ridge(x)+7, h=(11+random()*j*j*4)
          c.moveTo(x-h*.13,y)
          c.lineTo(x,y-h)
          c.lineTo(x+h*.13,y)
        }
        c.fill()
      }
      return new Promise(resolve => canvas.toBlob(resolve))
    }
    const readerOptions = {
      root:document.getElementById('reader'), title:demo?'Mountain Journal':'四季旅帖 · 風と森の絵本 <絵>',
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
      preview:async (n, {signal}) => {
        calls.previews.push(n)
        signal.throwIfAborted()
        if (n === 5 && !demo) return null
        return landscape(n,true)
      },
      load:async (n, {signal, retry, prefetch, onProgress}) => {
        calls.loads.push({n, retry, prefetch})
        if (timeout === n && !retry) throw Error('timeout')
        if (slow === n && !retry) await new Promise((resolve, reject) => {
          window.finishLoading = resolve
          window.report = onProgress
          signal.addEventListener('abort', () => { calls.cancelled.push(n); reject(signal.reason) })
        })
        if (fail === n && !retry) throw Error('加载出错 <button>假按钮</button>')
        return landscape(n,false)
      }
    }
    window.reopen = (lang) => {
      window.stopReading?.()
      if(lang) setLanguage(lang)
      window.stopReading = openReader(readerOptions)
    }
    reopen()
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
  await p.waitForFunction(() => calls.loads.length === 6)
  assert.equal(await p.locator('.er-page').count(), 1)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(x => x.prefetch)), [false,true,true,true,true,true])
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

test('普通滚轮高速连续翻页、合包与换向，待解码时保留完整上帧', async t => {
  const p = await boot(t, {pages:100,slow:7,settings:{preload:0}})
  await showing(p,1)
  await p.evaluate(() => {
    const el=document.querySelector('.er-screen')
    for(const deltaY of [120,120,120,-120,120,360]) el.dispatchEvent(new WheelEvent('wheel',{deltaY}))
  })
  assert.deepEqual(await p.evaluate(() => calls.pages), [1,2,3,4,3,4,7])
  assert.equal(await p.locator('.er-hold [data-previous="1"] img').isVisible(), true)
  await p.evaluate(() => report({received:1048576, total:0, speed:524288}))
  assert.match(await p.locator('.er-loading small').textContent(), /1\.00 MB.*512\.0 KB\/s/)
  assert.equal(await p.locator('.er-loading strong').textContent(), '')
  assert.equal(await p.locator('.er-loading progress').getAttribute('value'), null)
  await p.evaluate(() => report({received:2097152, total:8388608, speed:1572864}))
  assert.match(await p.locator('.er-loading').textContent(), /第 7 页.*25%.*2\.00 \/ 8\.00 MB.*1\.50 MB\/s/)
  await shot(p,'loading')
  await p.evaluate(() => finishLoading())
  await showing(p,7)
  assert.equal(await p.locator('.er-hold img').count(), 0)
  assert.equal(await p.locator('.er-stage img').evaluate(n=>getComputedStyle(n).opacity), '1')
  await p.keyboard.press('2')
  await showing(p,6)
  await p.mouse.move(425,310)
  await p.mouse.wheel(0,120)
  await p.mouse.wheel(0,120)
  await showing(p,10)
  await showing(p,11)
})

test('缩略图预览按真实轨道落点显示，万页底栏虚拟化、跟随与关闭回收', async t => {
  const p = await boot(t, {pages:10000,start:5000,settings:{preload:0}})
  await showing(p,5000)
  await call(p,'thumbStrip')
  await p.waitForSelector('.er-film button img')
  assert.ok(await p.locator('.er-film button').count() <= 20)
  assert.equal(await p.locator('.er-film button[aria-current="page"]').textContent(),'5000')
  const bar = await p.locator('.er-track').boundingBox()
  await p.mouse.move(bar.x+bar.width-6,bar.y+9)
  await p.waitForSelector('.er-peek img')
  assert.equal(await p.locator('.er-peek span').textContent(),'10000 / 10000')
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c=>c.n)), [5000])
  assert.ok(await p.evaluate(() => calls.previews.includes(10000)))
  await shot(p, 'rail')
  await p.mouse.move(350,bar.y-48)
  await p.mouse.wheel(0,870)
  await p.waitForFunction(() => !document.querySelector('.er-film [data-jump="5000"]'))
  const btn = p.locator('.er-film button').nth(5)
  const chosen = Number(await btn.textContent())
  await btn.click()
  await showing(p,chosen)
  await p.setViewportSize({width:340,height:720})
  await p.waitForSelector('.er-film button[aria-current="page"]')
  assert.ok(await p.locator('.er-film button').count() <= 10)
  await shot(p,'rail-narrow')
  assert.deepEqual(await p.evaluate(() => calls.opts[0]),{thumbStrip:true})
  await p.keyboard.press('t')
  assert.deepEqual(await p.evaluate(() => calls.opts.at(-1)),{thumbStrip:false})
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => calls.urls),0)
})

test('右翻悬停镜像页码；缺失缩略图不请求正图；超时可重试', async t => {
  const p = await boot(t,{pages:5,timeout:1,settings:{rtl:true,preload:0}})
  await p.waitForSelector('.er-error')
  assert.match(await p.locator('.er-error').textContent(), /超时/)
  await call(p,'retry')
  await showing(p,1)
  const bar = await p.locator('.er-track').boundingBox()
  await p.mouse.move(bar.x+6,bar.y+9)
  await p.waitForFunction(() => calls.previews.includes(5))
  assert.equal(await p.locator('.er-peek span').textContent(),'5 / 5')
  assert.equal(await p.locator('.er-peek img').count(), 0)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(x=>x.n)), [1,1])
})

test('预读上限 30 页，只预热附近一组；条漫滚轮反向刹停', async t => {
  const p = await boot(t,{pages:100, settings:{layout:'strip',preload:30}})
  await showing(p,1)
  await p.waitForFunction(() => calls.loads.length===31)
  assert.ok(await p.evaluate(() => calls.urls <= 2))
  await p.mouse.move(470,285)
  await p.mouse.wheel(0,120)
  await p.waitForTimeout(450)
  const top = () => p.locator('.er-screen').evaluate(el=>el.scrollTop)
  assert.ok(Math.abs((await top()) - 96) <= 1)
  await p.evaluate(() => {
    const el = document.querySelector('.er-screen')
    for (const deltaY of [120,-120]) el.dispatchEvent(new WheelEvent('wheel',{deltaY,cancelable:true}))
  })
  await p.waitForTimeout(450)
  assert.ok(await top() <= 1)
})

test('同一模块切换英、日、中：标题不变、页码不变、窄屏文案和快捷键不溢出', async t => {
  const p = await boot(t, {pages:10000,start:7234,settings:{preload:0}})
  await p.setViewportSize({width:320,height:720})
  const data = [
    ['en','Open in Asako','Page 7234 of 10000','Page 7234','Reader settings','Bookmark','Match theme'],
    ['ja','Asako で開く','全 10000 ページ中 7234 ページ目','7234 ページ目','閲覧設定','しおり','テーマに合わせる'],
    ['zh','用 Asako 看图器打开','第 7234 页，共 10000 页','第 7234 页','阅读设置','书签','跟随主题'],
  ]
  for(const [lang,native,progress,alt,settings,mark,theme] of data) {
    await p.evaluate(value=>reopen(value),lang)
    await showing(p,7234)
    assert.equal(await p.locator('.er-title').textContent(),'四季旅帖 · 風と森の絵本 <絵>')
    assert.equal(await p.locator('[data-r="native"]').getAttribute('aria-label'),native)
    assert.equal(await p.locator('.er-track').getAttribute('aria-valuetext'),progress)
    assert.equal(await p.locator('.er-page img').getAttribute('alt'),alt)
    await p.keyboard.press('b')
    assert.ok((await p.locator('.er-flash').textContent()).includes('7234'))
    await call(p,'more')
    assert.equal(await p.locator('.er-bookmarks button').textContent(),alt)
    await call(p,'settings')
    assert.equal(await p.locator('.er-options b').textContent(),settings)
    assert.equal(await p.locator('[data-r="theme"]').textContent(),theme)
    assert.ok((await p.locator('.er-keys').textContent()).includes(mark))
    await shot(p, 'lang-'+lang)
    assert.ok(await p.locator('.er-total').evaluate(el => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight)+1))
    assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.er-bar,.er-panel,.er-row,.er-keys,.er-flash')]
      .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className)),[])
    await p.keyboard.press('Escape')
    await p.keyboard.press('b')
  }
})

test('本地化的超时、重试、加载进度和自动翻屏提示只替换产品文案', async t => {
  const p = await boot(t, {pages:45,timeout:1,slow:2,settings:{preload:0}})
  for(const lang of ['en','ja']) {
    await p.evaluate(value => reopen(value),lang)
    await p.waitForSelector('.er-error')
    assert.equal(await p.locator('[data-r="retry"]').textContent(),lang==='en'?'Retry':'再試行')
    await call(p,'retry')
    await showing(p,1)
    await p.keyboard.press('ArrowRight')
    await p.waitForSelector('.er-loading')
    assert.equal(await p.locator('.er-loading div').textContent(),lang==='en'?'Loading page 2':'2 ページ目を読み込み中')
    await p.evaluate(()=>report({received:2097152,total:0,speed:524288}))
    const desc = await p.locator('.er-loading small').textContent()
    assert.equal(desc,lang==='en'?'2.00 MB received · 512.0 KB/s':'2.00 MB 受信済み · 512.0 KB/s')
    await p.evaluate(()=>finishLoading())
    await showing(p,2)
    await p.keyboard.press('a')
    assert.match(await p.locator('.er-flash').textContent(),lang==='en'?/8 seconds.*A/:/8 秒.*A/)
    await p.keyboard.press('a')
  }
})

// 用 READER_SHOTS=1 生成 README 的三个真实界面截图。不同语言共用同一份模拟内容。
test('三种语言下均可打开双页、底栏和指针预览', async t => {
  const p = await boot(t, {start:12,pages:35,demo:true,settings:{layout:'double',preload:0}})
  await p.setViewportSize({width:1280,height:820})
  for(const lang of ['zh','ja','en']) {
    await p.evaluate(value=>reopen(value),lang)
    await showing(p,12)
    await showing(p,13)
    await p.keyboard.press('t')
    await p.waitForSelector('.er-film button[aria-current="page"] img')
    const bar = await p.locator('.er-track').boundingBox()
    await p.mouse.move(bar.x+6+(bar.width-12)*30/34,bar.y+9)
    await p.waitForSelector('.er-peek img')
    assert.equal(await p.locator('.er-peek span').textContent(),'31 / 35')
    if (process.env.READER_SHOTS) {
      await p.waitForFunction(() => [...document.querySelectorAll('.er-film button')].every(b => b.querySelector('img')?.naturalWidth))
      await p.waitForTimeout(160)
      await p.screenshot({path:'.work/demo-reader-'+lang+'.png'})
    }
    await p.mouse.move(650,420)
  }
})
