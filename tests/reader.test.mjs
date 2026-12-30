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
  await tab.evaluate(async ({start=1, pages=23, settings={}, fail, slow, timeout, demo=false,
    bad, delayDecode, staging, slowStage, limited, pauseOthers, dimensions}) => {
    const {openReader} = await import('./reader.js')
    const {setLanguage} = await import('./i18n.js')
    const calls = window.calls = {pages:[], loads:[], previews:[], marks:[], opts:[], cancelled:[], urls:0,
      decodes:[], staged:[], wakes:[]}
    // 包装真实解码而非只统计 load 次数；可令解码成功回调迟于超时、重试或跳页。
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () {
      calls.decodes.push(this.alt)
      await decode.call(this)
      // 只替换尺寸读数以命中像素预算分支，不实际分配数百 MB 的原图。
      if (dimensions) {
        Object.defineProperty(this,'naturalWidth',{value:dimensions[0]})
        Object.defineProperty(this,'naturalHeight',{value:dimensions[1]})
      }
      if (delayDecode && this.alt === '第 '+delayDecode+' 页') {
        delayDecode = null
        await new Promise(ok=>window.finishDecoding=ok)
      }
    }
    window.addEventListener('shiori:priority',()=>calls.wakes.push(window.rank?.()))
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
      stage:staging ? async (n,{signal,priority,onProgress}) => {
        calls.staged.push([n,priority()])
        if (n===slowStage) {
          window.rank = priority
          onProgress({received:32,total:64,speed:1024})
          await new Promise((resolve,reject)=>{
            window.finishStage=resolve
            signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
          })
        }
        return true
      } : undefined,
      load:async (n, {signal, retry, prefetch, onProgress, priority}) => {
        calls.loads.push({n, retry, prefetch})
        // 固定其它页在下载队列中，便于检查缩小后同时可见的排队页。
        if (pauseOthers && slow !== n) await new Promise((_,reject) =>
          signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
        if (limited === n && prefetch) throw Error('HTTP 509')
        if (bad === n && !retry) return new Blob(['not an image'])
        if (timeout === n && !retry) throw Error('timeout')
        if (slow === n && !retry) await new Promise((resolve, reject) => {
          window.rank = priority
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

test('点空白、按钮和重新开书后方向键仍翻一页，输入框、滑块和模态框保留按键', async t => {
  const p = await boot(t)
  await showing(p, 1)
  await p.click('.er-title')
  await p.keyboard.press('ArrowRight')
  await showing(p, 2)
  await call(p, 'settings')
  await call(p, 'light')
  await p.keyboard.press('ArrowLeft')
  await showing(p, 1)
  await p.focus('[data-r="brightness"]')
  await p.keyboard.press('ArrowRight')
  await p.click('.er-number input')
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.locator('.er-number input').inputValue(), '1')
  await p.evaluate(() => {
    const dialog = document.body.appendChild(document.createElement('dialog'))
    dialog.showModal()
  })
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.evaluate(() => calls.pages.at(-1)), 1)
  await p.evaluate(() => { document.querySelector('dialog').remove(); reopen() })
  await showing(p, 1)
  const count = await p.evaluate(() => calls.pages.length)
  await p.keyboard.press('ArrowRight')
  await showing(p, 2)
  assert.deepEqual(await p.evaluate(n => calls.pages.slice(n), count), [2])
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
  // 当前最多两页，另有前两页及后一页可回看。
  assert.ok(state.urls <= 5)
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
  // 滑出期间立刻退出焦点序列，动画结束后才隐藏材质。
  assert.ok(await p.evaluate(()=>['.er-top','.er-bottom'].every(s=>document.querySelector(s).inert)))
  await p.locator('.er-bar').first().waitFor({state:'hidden'})
  assert.equal(await p.locator('.er-bar').first().isVisible(), false)
  await p.touchscreen.tap(520,355)
  assert.equal(await p.locator('.er-bar').first().isVisible(), true)
})

test('收起工具栏时书页跟随缩放，反向切换不中断阅读，不重复加载', async t => {
  const p = await boot(t, {settings:{preload:0}})
  await showing(p, 1)
  const img = p.locator('.er-page img')
  const first = await img.boundingBox()
  const motion = await p.evaluate(() => {
    const screen = document.querySelector('.er-screen')
    document.querySelector('[data-r=focus]').click()
    const [a] = screen.getAnimations()
    a.pause()
    a.currentTime = 0
    const start = screen.querySelector('img').getBoundingClientRect().height
    a.currentTime = 80
    const mid = screen.querySelector('img').getBoundingClientRect().height
    screen.dispatchEvent(new KeyboardEvent('keydown', {key:'f', bubbles:true}))
    const [b] = screen.getAnimations()
    b.pause()
    b.currentTime = 0
    const back = screen.querySelector('img').getBoundingClientRect().height
    b.finish()
    return {start, mid, back}
  })
  assert.ok(Math.abs(motion.start - first.height) < 1)
  assert.ok(motion.mid > motion.start)
  assert.ok(Math.abs(motion.back - motion.mid) < 1)
  assert.deepEqual(await img.boundingBox(), first)
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.keyboard.press('f')
  assert.equal(await p.locator('.er-screen').evaluate(el => el.getAnimations().length), 0)
  assert.equal(await p.evaluate(() => calls.loads.length), 1)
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
  // 2 的冷却只影响自己，不能再阻挡 3。真正翻到 2 时才再请求这张图。
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.n)), [1,2,3])
  await p.keyboard.press('PageDown')
  await p.waitForSelector('.er-error')
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.prefetch)), [false,true,true,false])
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

test('普通滚轮高速连续翻页、合包与换向，页码跟手、同帧只请求最后一页', async t => {
  const p = await boot(t, {pages:100,slow:7,settings:{preload:0}})
  await showing(p,1)
  await p.evaluate(() => {
    const el=document.querySelector('.er-screen')
    for(const deltaY of [120,120,120,-120,120,360]) el.dispatchEvent(new WheelEvent('wheel',{deltaY}))
  })
  assert.deepEqual(await p.evaluate(() => calls.pages), [1,2,3,4,3,4,7])
  assert.equal(await p.locator('.er-viewport img').count(), 0)
  assert.equal(await p.locator('.er-page-num').innerText(), '7')
  await p.waitForFunction(() => !!window.report)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.n)), [1,7])
  await p.evaluate(() => report({received:1048576, total:0, speed:524288}))
  assert.match(await p.locator('.er-loading small').textContent(), /1\.00 MB.*512\.0 KB\/s/)
  assert.equal(await p.locator('.er-loading strong').textContent(), '')
  assert.equal(await p.locator('.er-loading progress').getAttribute('value'), null)
  await p.evaluate(() => report({received:2097152, total:8388608, speed:1572864}))
  assert.match(await p.locator('.er-loading').textContent(), /第 7 页.*25%.*2\.00 \/ 8\.00 MB.*1\.50 MB\/s/)
  await shot(p,'loading')
  await p.evaluate(() => finishLoading())
  await showing(p,7)
  assert.equal(await p.locator('.er-page-num').count(), 0)
  assert.equal(await p.locator('.er-stage img').evaluate(n=>getComputedStyle(n).opacity), '1')
  await p.keyboard.press('2')
  await showing(p,6)
  await p.mouse.move(425,310)
  await p.mouse.wheel(0,120)
  await p.mouse.wheel(0,120)
  await showing(p,10)
  await showing(p,11)
})

test('连续翻页短暂借用上一帧，不闪底色、不挡交互，慢图到期让位给目标页码', async t => {
  const p = await boot(t, {slow:3, settings:{preload:0, fit:'width'}})
  await showing(p,1)
  const state = await p.evaluate(() => {
    const screen = document.querySelector('.er-screen')
    screen.scrollTop = 180
    const image = screen.querySelector('img')
    const top = image.getBoundingClientRect().top
    const next = () => screen.dispatchEvent(new WheelEvent('wheel',{deltaY:120, cancelable:true}))
    next()
    const frame = document.querySelector('.er-bridge')
    next()
    return [
      frame.querySelector('img') === image,
      image.getBoundingClientRect().top === top,
      document.querySelector('.er-bridge') === frame,
      getComputedStyle(frame).pointerEvents,
      frame.getAttribute('aria-hidden'),
      document.querySelector('.er-track').value,
      calls.pages,
    ]
  })
  assert.deepEqual(state,[true,true,true,'none','true','3',[1,2,3]])
  await p.locator('.er-bridge').waitFor({state:'detached'})
  await p.waitForSelector('.er-loading[data-phase="receiving"]')
  assert.equal(await p.locator('.er-page-num').innerText(),'3')
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.n)),[1,3])
  await p.evaluate(() => finishLoading())
  await showing(p,3)
  assert.equal(await p.locator('.er-stage').evaluate(el => el.getAnimations().length),0)
})

test('双页快翻折返不重复解码，关闭时撤销未出帧的请求并释放图片', async t => {
  const p = await boot(t,{settings:{layout:'double',soloCover:false,preload:0}})
  await showing(p,1)
  await showing(p,2)
  const result = await p.evaluate(async () => {
    const images = [...document.querySelectorAll('.er-stage img')]
    const click = id => document.querySelector('[data-r="'+id+'"]').click()
    click('next')
    const both = images.every(img => img.closest('.er-bridge'))
    click('prev')
    const restored = images.every(img => img.closest('.er-stage'))
    click('next')
    stopReading()
    await new Promise(requestAnimationFrame)
    return [both,restored,calls.loads.map(r => r.n),calls.decodes.length,calls.urls]
  })
  assert.deepEqual(result,[true,true,[1,2],2,0])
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
  // 上一帧已有 aria-current，不能仅靠这个选择器判定 ResizeObserver 已更新虚拟窗口。
  await p.waitForFunction(()=>document.querySelectorAll('.er-film button').length <= 10)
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
    await p.waitForSelector('.er-loading[data-phase="receiving"]')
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

// preload=0 也要复用刚刚看过的图片，连先建后删的 HUD 都不能有。
for (const layout of ['single', 'double']) {
  test(layout + '：相邻两组同步来回，图片与 URL 不变、没有加载框和重复解码', async t => {
    const p = await boot(t, {settings:{layout, soloCover:false, preload:0}})
    const count = layout === 'double' ? 2 : 1
    for (let i = 1; i <= count; i++) await showing(p, i)
    await p.evaluate(() => window.images = [...document.querySelectorAll('.er-stage img')])
    await p.keyboard.press('PageDown')
    for (let i = count+1; i <= count*2; i++) await showing(p, i)
    const state = await p.evaluate(count => {
      images.push(...document.querySelectorAll('.er-stage img'))
      const urls = images.map(i => i.src)
      const mutations = new MutationObserver(() => {})
      const stage = document.querySelector('.er-stage')
      mutations.observe(stage, {childList:true, subtree:true})
      const frames = []
      for (const action of ['prev','next','prev','next']) {
        document.querySelector('[data-r="'+action+'"]').click()
        frames.push([...stage.querySelectorAll('img')].map(i => urls.indexOf(i.src)))
      }
      const flashed = mutations.takeRecords().some(m => [...m.addedNodes].some(
        el => el.matches?.('.er-loading') || el.querySelector?.('.er-loading')))
      mutations.disconnect()
      const same = images.every((i,j) => i.src === urls[j] && i.isConnected === (j >= count))
      stopReading()
      return [frames, flashed, same, calls.decodes.length, calls.urls]
    }, count)
    const a = count === 2 ? [0,1] : [0], b = count === 2 ? [2,3] : [1]
    assert.deepEqual(state, [[a,b,a,b],false,true,2*count,0])
  })
}

test('离屏热池最多 24Mpx，优先保留紧邻的完整双页', async t => {
  const p = await boot(t,{dimensions:[2000,3500],settings:{layout:'double',soloCover:false,preload:0}})
  for (const n of [1,3,5]) {
    if (n>1) await p.keyboard.press('PageDown')
    await showing(p,n)
    await showing(p,n+1)
  }
  // 当前两页加三张 7Mpx 热图，第四张已淘汰。回翻一组无需重新解码。
  assert.equal(await p.evaluate(()=>calls.urls),5)
  await p.keyboard.press('PageUp')
  await showing(p,3)
  await showing(p,4)
  assert.deepEqual(await p.evaluate(()=>{stopReading();return [calls.decodes.length,calls.urls]}),[6,0])
})

test('超大图离屏释放，压缩缓存重解码不沿用下载进度；减动效也有防闪期', async t => {
  const p = await boot(t,{slow:1,dimensions:[3000,3000],settings:{preload:0}})
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.evaluate(()=>report({received:10,total:20}))
  assert.equal(await p.locator('.er-loading.er-report').count(),1)
  await p.evaluate(()=>{report({received:20,total:20});finishLoading()})
  await showing(p,1)
  await p.keyboard.press('PageDown')
  await showing(p,2)
  assert.equal(await p.evaluate(()=>calls.urls),1)
  const state = await p.evaluate(()=>{
    document.querySelector('[data-r="prev"]').click()
    const hud=document.querySelector('.er-loading')
    const style=getComputedStyle(hud)
    return [hud.dataset.phase, hud.classList.contains('er-report'), style.animationDelay, style.opacity,
      hud.querySelector('progress').hasAttribute('value')]
  })
  assert.deepEqual(state,['decoding',false,'0.1s','0',false])
  await showing(p,1)
  assert.deepEqual(await p.evaluate(()=>[calls.loads.length,calls.decodes.length]),[2,3])
})

test('双页快滚后只显示目标页号，先完成的一侧直接可见；远跳释放热池', async t => {
  const p = await boot(t, {pages:80, slow:7, delayDecode:6, settings:{layout:'double',preload:0}})
  await showing(p,1)
  await p.evaluate(() => document.querySelector('.er-screen').dispatchEvent(new WheelEvent('wheel',{deltaY:360})))
  await p.waitForFunction(() => window.finishDecoding)
  assert.equal(await p.locator('.er-viewport img').count(),0)
  assert.deepEqual(await p.locator('.er-page-num').allTextContents(), ['6','7'])
  await p.evaluate(() => report({received:3145728,total:8388608,speed:1500000}))
  await shot(p,'loading-double')
  await p.evaluate(() => finishDecoding())
  await showing(p,6)
  assert.deepEqual(await p.locator('.er-page-num').allTextContents(), ['7'])
  assert.equal(await p.locator('[data-page="7"] .er-report').count(),1)
  await shot(p,'loading-half')
  await p.evaluate(() => finishLoading())
  await showing(p,7)
  await p.keyboard.press('End')
  await showing(p,80)
  assert.deepEqual(await p.evaluate(() => { const live = calls.urls; stopReading(); return [live,calls.urls] }), [1,0])
})

test('条漫缩小：每一页都有页码，排队不抢请求；微胶囊保留进度且不溢出', async t => {
  const p = await boot(t,{pages:10000,start:9990,slow:9990,pauseOthers:true,settings:{layout:'strip',preload:0}})
  await p.setViewportSize({width:720,height:720})
  await p.emulateMedia({ reducedMotion:'reduce' })
  await p.evaluate(() => {
    for (let i = 0; i < 8; i++) document.querySelector('[data-r="minus"]').click()
  })
  await p.waitForFunction(() => document.querySelector('[data-r="reset"]').textContent === '25%')
  // 固定跳到慢页，避免不同帧缩放锚点把它送出视口。
  await p.keyboard.press('g')
  await p.keyboard.type('9990')
  await p.keyboard.press('Enter')
  await p.waitForSelector('[data-page="9990"] .er-loading')
  assert.ok(await p.locator('.er-loading[data-phase="queued"]').count() >= 1)
  await p.evaluate(() => report({received:3145728,total:8388608,speed:1024000}))
  const hud = p.locator('[data-page="9990"] .er-loading')
  assert.equal(await hud.locator('.er-brief').innerText(), '37%')
  assert.equal(await hud.locator('progress').evaluate(el=>el.value), 0.375)
  assert.equal((await hud.locator('.er-ring').boundingBox()).width,32)
  await shot(p,'loading-strip-small')
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.er-page:not(.er-ready)')].filter(el => {
    const page = el.getBoundingClientRect()
    const num = el.querySelector('.er-page-num')
    return num.textContent !== el.dataset.page || [num,el.querySelector('.er-loading')].some(child => {
      const b = child.getBoundingClientRect()
      return Math.abs(b.x+b.width/2-page.x-page.width/2)>1 || b.top<page.top-1 || b.bottom>page.bottom+1 ||
        child.scrollWidth > child.clientWidth+1 || child.scrollHeight > child.clientHeight+1
    })
  }).map(el=>el.dataset.page)),[])
  await p.setViewportSize({width:1000,height:700})
  await p.waitForFunction(()=>document.querySelector('[data-page="9990"] .er-ring')?.clientWidth===42)
  // 同样的 250px 宽度只露出一小段时也要切换成胶囊。
  await p.setViewportSize({width:1000,height:235})
  await p.waitForFunction(()=>document.querySelector('[data-page="9990"] .er-ring')?.clientWidth===32)
  assert.equal(await hud.locator('.er-brief').innerText(),'37%')
  await p.setViewportSize({width:1000,height:700})
  await p.waitForFunction(()=>document.querySelector('[data-page="9990"] .er-ring')?.clientWidth===42)
  await p.evaluate(()=>finishLoading())
  await showing(p,9990)
  // 刚读完的条漫页离屏后再滚回，同步挂载原图。
  await p.evaluate(() => {
    window.original = document.querySelector('[data-page="9990"] img')
    document.querySelector('.er-screen').scrollBy(0,380)
  })
  await p.waitForFunction(()=>!original.isConnected)
  await p.evaluate(()=>document.querySelector('.er-screen').scrollBy(0,-380))
  await p.waitForFunction(()=>original.isConnected)
  assert.equal(await p.evaluate(()=>calls.decodes.length),1)
})

test('双页 1→2+3：100% 后反馈读取与解码；坏图不能遮住另一页，重试只替换坏图', async t => {
  const p = await boot(t, { settings: { layout: 'double', preload: 0 }, slow: 2, bad: 3, delayDecode: 2 })
  await showing(p, 1)
  await p.keyboard.press('PageDown')
  await p.waitForSelector('[data-page="3"].er-error')
  await p.evaluate(() => report({ received: 12, total: 12, speed: 1000 }))
  assert.equal(await p.locator('.er-loading small').textContent(), '正在读取…')
  await p.evaluate(() => finishLoading())
  await p.waitForFunction(
    () => window.finishDecoding && document.querySelector('.er-loading[data-phase="decoding"]')
  )
  assert.deepEqual(
    await p.evaluate(() => [
      document.querySelector('.er-loading small').textContent,
      document.querySelector('[data-page="2"] .er-page-num').textContent,
      document.querySelector('.er-loading strong').textContent,
      document.querySelector('.er-loading progress').hasAttribute('value'),
    ]),
    ['正在解码…', '2', '', false]
  )
  await p.evaluate(() => finishDecoding())
  await showing(p, 2)
  assert.equal(await p.locator('.er-wait,.er-loading,[data-previous]').count(), 0)
  assert.ok(await p.locator('[data-page="3"] [data-r="retry"]').isVisible())
  await p.evaluate(() => (window.good = document.querySelector('[data-page="2"] img')))
  await call(p, 'retry')
  assert.ok(await p.locator('[data-page="2"] img').isVisible())
  await showing(p, 3)
  assert.deepEqual(
    await p.evaluate(() => [
      good === document.querySelector('[data-page="2"] img'),
      calls.loads.map(c => [c.n, c.retry]),
      document.querySelectorAll('.er-loading,.er-error,.er-wait').length,
    ]),
    [
      true,
      [
        [1, false],
        [2, false],
        [3, false],
        [3, true],
      ],
      0,
    ]
  )
  assert.equal(
    await p.evaluate(() => {
      stopReading()
      return calls.urls
    }),
    0
  )
})

test('毛玻璃圆环的语义、已知和未知字节、速率及目标页号，320/340 半屏三语不溢出', async t => {
  const p = await boot(t, { settings: { layout: 'double', preload: 0 }, slow: 2, fail: 3 })
  for (const [language, width] of [
    ['zh', 340],
    ['en', 320],
    ['ja', 340],
  ]) {
    await p.setViewportSize({ width, height: 700 })
    await p.evaluate(lang => reopen(lang), language)
    await showing(p, 1)
    await p.keyboard.press('PageDown')
    await p.waitForSelector('.er-error')
    await p.evaluate(() => report({ received: 1048576, total: 0, speed: 524288 }))
    const status = p.locator('.er-loading')
    assert.equal(await status.locator('strong').textContent(), '')
    assert.match(await status.locator('small').textContent(), /1\.00 MB.*512\.0 KB\/s/)
    assert.equal(await status.locator('progress').getAttribute('value'), null)
    assert.equal(await p.locator('[data-page="2"] .er-page-num').innerText(), '2')
    const ring = status.locator('.er-ring svg')
    assert.equal(await ring.evaluate(el => getComputedStyle(el).animationName), 'er-sweep')
    await p.emulateMedia({ reducedMotion: 'reduce' })
    assert.equal(await ring.evaluate(el => getComputedStyle(el).animationName), 'none')
    await p.evaluate(() => report({ received: 72 * 1048576, total: 100 * 1048576, speed: 3145728 }))
    assert.equal(await status.locator('strong').textContent(), '72%')
    assert.equal(await status.locator('small').textContent(), '72.00 / 100.00 MB · 3.00 MB/s')
    assert.equal(await status.locator('.er-brief').innerText(), '72%')
    assert.equal(
      await status.locator('.er-arc').evaluate(el => parseFloat(getComputedStyle(el).strokeDashoffset)),
      28
    )
    assert.deepEqual(
      await status
        .locator('progress')
        .evaluate(el => [el.value, el.max, getComputedStyle(el).display !== 'none', el.offsetWidth <= 1]),
      [0.72, 1, true, true]
    )
    assert.deepEqual(
      await p.evaluate(() => {
        const errors = [
          ...document.querySelectorAll('.er-loading,.er-loading > :not(progress),.er-error > div,.er-bar'),
        ]
          .filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
          .map(el => el.className)
        const b = document.querySelector('[data-r="retry"]').getBoundingClientRect()
        if (
          b.x < innerWidth / 2 ||
          b.right > innerWidth ||
          !document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest('[data-r="retry"]')
        )
          errors.push('retry')
        return errors
      }),
      []
    )
    await p.emulateMedia({ reducedMotion: 'no-preference' })
  }
})

test('解码无回音时看门狗给出重试，旧回调迟到不替换已修好的同页', async t => {
  const p = await boot(t, { delayDecode: 2, settings: { preload: 0 } })
  await showing(p, 1)
  await p.evaluate(() => {
    const timer = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => {
      if (ms === 20000) window.fireWatchdog = fn
      return timer(fn, ms, ...args)
    }
  })
  await p.keyboard.press('PageDown')
  await p.waitForFunction(() => !!window.finishDecoding)
  await p.evaluate(() => fireWatchdog())
  await p.waitForSelector('.er-error')
  assert.match(await p.locator('.er-error').textContent(), /解码超时/)
  await call(p, 'retry')
  await showing(p, 2)
  assert.deepEqual(
    await p.evaluate(async () => {
      const img = document.querySelector('[data-page="2"] img')
      finishDecoding()
      await new Promise(ok => requestAnimationFrame(ok))
      return [document.querySelector('[data-page="2"] img') === img, calls.urls]
    }),
    [true, 2] // 当前页及热池中的上一页
  )
})

test('两级预读：仅紧邻组预解码，远页原地晋升可唤醒，stage 迟到不干扰当前页', async t => {
  const p = await boot(t, { pages: 12, settings: { preload: 5 }, staging: true, slowStage: 4 })
  await p.waitForFunction(() => calls.staged.length === 4 && calls.decodes.length === 2)
  assert.deepEqual(await p.evaluate(() => [calls.loads.map(c => c.n), calls.staged, calls.urls]), [
    [1, 2],
    [
      [3, 3],
      [4, 3],
      [5, 3],
      [6, 3],
    ],
    2,
  ])
  await p.evaluate(() => {
    const el = document.querySelector('.er-screen')
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 360, cancelable: true }))
  })
  await showing(p, 4)
  await p.evaluate(() => finishStage())
  assert.deepEqual(
    await p.evaluate(() => [
      calls.wakes,
      calls.loads.filter(c => c.n === 4).map(c => c.prefetch),
      document.querySelectorAll('.er-loading,.er-wait').length,
    ]),
    [[0], [false], 0]
  )
  assert.equal(
    await p.evaluate(() => {
      stopReading()
      return calls.urls
    }),
    0
  )
})

test('翻到热图后立刻读取已落盘的下一页，新网络预读仍等待停留期', async t => {
  const p = await boot(t, {pages:12, settings:{preload:5}, staging:true})
  await p.waitForFunction(() => calls.staged.length === 4 && calls.decodes.length === 2)
  await p.evaluate(() => {
    // 暂停下一次预读计时，无需假设测试机能在 160ms 内完成解码和断言。
    const timer = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => {
      if (ms === 160) window.resumePrefetch = fn
      else return timer(fn, ms, ...args)
    }
    document.querySelector('[data-r="next"]').click()
  })
  await p.waitForFunction(() => calls.decodes.length === 3)
  assert.deepEqual(await p.evaluate(() => [calls.loads.map(c=>c.n),calls.staged.map(s=>s[0])]),
    [[1,2,3],[3,4,5,6]])
  await p.evaluate(() => resumePrefetch())
  await p.waitForFunction(() => calls.staged.some(([n]) => n === 7))
})

test('紧邻在途预读原地提级不重复 load；配额错误暂停后续预读', async t => {
  const p = await boot(t, { settings: { preload: 2 }, slow: 2, limited: 3 })
  await p.waitForFunction(() => window.rank?.() === 3)
  await p.keyboard.press('PageDown')
  assert.deepEqual(await p.evaluate(() => [calls.wakes, calls.loads.map(c => c.n)]), [[0], [1, 2]])
  await p.evaluate(() => finishLoading())
  await showing(p, 2)
  await p.waitForFunction(() => calls.loads.some(c => c.n === 3))
  await p.waitForTimeout(230)
  assert.deepEqual(await p.evaluate(() => calls.loads.map(c => c.n)), [1, 2, 3])
})

test('像素手势中恰逢 120px 不改成刻度，换向、切布局、Ctrl 缩放和失焦清空余量', async t => {
  const p = await boot(t, { settings: { preload: 0 } })
  await showing(p, 1)
  const result = await p.evaluate(() => {
    const screen = document.querySelector('.er-screen')
    const send = (deltaY, ctrlKey = false) =>
      screen.dispatchEvent(new WheelEvent('wheel', { deltaY, ctrlKey, cancelable: true }))
    const state = []
    for (const x of [40, 120, -60, 40]) send(x)
    state.push(calls.pages.at(-1))
    dispatchEvent(new Event('blur'))
    send(40)
    state.push(calls.pages.at(-1))
    send(-40, true)
    send(40)
    state.push(calls.pages.at(-1))
    document.querySelector('[data-r="double"]').click()
    document.querySelector('[data-r="single"]').click()
    send(40)
    state.push(calls.pages.at(-1))
    send(40)
    state.push(calls.pages.at(-1))
    return state
  })
  assert.deepEqual(result, [3, 3, 3, 3, 4])
})

test('普通翻页 110ms 且 RTL 镜像；连续快翻可打断，减动效不创建动画', async t => {
  const p = await boot(t, { settings: { rtl: true, preload: 0 } })
  await showing(p, 1)
  await p.evaluate(() => {
    const real = Element.prototype.animate
    window.transitions = []
    Element.prototype.animate = function (frames, options) {
      const animation = real.call(this, frames, options)
      if (this.matches('.er-stage')) {
        transitions.push([frames[0].transform, options.duration, frames[0].opacity ?? 1])
        window.lastAnimation = animation
        // 在动画创建的同一时刻再次翻页，避免依赖机器是否能在 110ms 内完成一次跨进程操作。
        if (transitions.length === 1)
          queueMicrotask(() => {
            document
              .querySelector('.er-screen')
              .dispatchEvent(new WheelEvent('wheel', { deltaY: 240, cancelable: true }))
          })
      }
      return animation
    }
  })
  await p.keyboard.press('ArrowLeft')
  await showing(p, 4)
  assert.deepEqual(await p.evaluate(() => [transitions, lastAnimation.playState]), [
    [['translateX(-6px)', 110, 1]],
    'idle',
  ])
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForTimeout(160)
  await p.keyboard.press('ArrowLeft')
  await showing(p, 5)
  assert.equal(await p.evaluate(() => transitions.length), 1)
})
