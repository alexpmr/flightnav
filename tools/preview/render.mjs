// Gera imagens das telas para conferência visual, sem relógio nem simulador:
//   npm run preview   ->  tools/preview/out/*.png
// As páginas reais são empacotadas com imitações dos módulos @zos/* (pasta shim/).

import { build } from 'esbuild'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

// playwright pode estar instalado globalmente, fora do alcance do import
const { chromium } = createRequire(import.meta.url)('playwright')

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const out = join(here, 'out')
mkdirSync(out, { recursive: true })

const zos = join(here, 'shim', 'zos.js')
const alias = { '@zos/ui': join(here, 'shim', 'ui.js'), '@zeppos/zml/base-page': zos }
for (const m of ['device', 'display', 'fs', 'sensor', 'storage', 'router', 'interaction']) alias['@zos/' + m] = zos

async function bundle(page) {
  const r = await build({
    stdin: {
      contents: `import { __render, __click, __drag } from '@zos/ui'\nimport './page/${page}/index.js'\nwindow.__render = __render; window.__click = __click; window.__drag = __drag`,
      resolveDir: root,
    },
    bundle: true, write: false, format: 'iife', alias, logLevel: 'error',
  })
  return r.outputFiles[0].text
}

const assetDir = join(root, 'assets', 'common.r')
const images = {}
for (const f of readdirSync(assetDir)) {
  if (f.endsWith('.png')) images[f] = 'data:image/png;base64,' + readFileSync(join(assetDir, f)).toString('base64')
}
const apt = readFileSync(join(assetDir, 'raw', 'apt.bin')).toString('base64')
const mapBin = readFileSync(join(assetDir, 'raw', 'map.bin')).toString('base64')
const awyBin = readFileSync(join(assetDir, 'raw', 'awy.bin')).toString('base64')

// Cartas WAC já baixadas (opcional): WAC_TILES=<pasta com w_z_x_y.png> simula o cache do relógio
const wacTiles = {}
if (process.env.WAC_TILES) {
  for (const f of readdirSync(process.env.WAC_TILES)) {
    const m = /^w_(\d+_\d+_\d+)\.png$/.exec(f)
    if (!m) continue
    images['data://download/' + f] = 'data:image/png;base64,' + readFileSync(join(process.env.WAC_TILES, f)).toString('base64')
    wacTiles[m[1]] = 1
  }
}

const SBBR = { id: 'SBBR', la: -15.871111, lo: -47.918611, nm: 'BRASILIA' }
const SBGO = { id: 'SBGO', la: -16.632, lo: -49.2207, nm: 'GOIANIA' }
const SBUL = { id: 'SBUL', la: -18.8836, lo: -48.2253, nm: 'UBERLANDIA' }
const route = { route: [SBGO, SBUL], act: 0, from: { la: SBBR.la, lo: SBBR.lo }, mag: true, zoom: 8, wac: true }
// decolou de SBBR para SBGO e está um pouco à direita da rota
const flying = { la: -16.18, lo: -48.5, gs: 135, trk: 236, gps: true, compass: 250 }

const demoPlans = [
  {
    name: 'SBBR-SBUL', auto: true,
    pts: [
      { id: 'SBBR', la: -15.8711, lo: -47.9186, nm: 'Brasília' },
      { id: 'BSI', la: -15.8722, lo: -48.0225, nm: 'Brasília VOR', dv: -22 },
      { id: 'SWLC', la: -17.8347, lo: -50.9561, nm: 'Rio Verde' },
      { id: 'SBUL', la: -18.8836, lo: -48.2253, nm: 'Uberlândia' },
    ],
  },
  { name: 'NAVEGACAO GOIAS', auto: false, pts: [{ id: 'SBGO', la: -16.632, lo: -49.2207, nm: 'Goiânia' }, { id: 'SWNV', la: -16.6, lo: -49.3, nm: '' }] },
]

const scenes = [
  { name: 'hsi', page: 'hsi', sim: flying, state: route, ticks: 6 },
  { name: 'hsi-sem-rota', page: 'hsi', sim: { ...flying, gs: 0 }, state: null, ticks: 3 },
  { name: 'hsi-sem-gps', page: 'hsi', sim: { ...flying, gps: false }, state: route, ticks: 3 },
  { name: 'splash', page: 'splash', sim: flying, state: route, ticks: 0 },
  { name: 'mapa', page: 'map', sim: flying, state: route, ticks: 4 },
  { name: 'mapa-zoom', page: 'map', sim: flying, state: { ...route, zoom: 10 }, ticks: 4 },
  // 3 NM de SBGO com alerta de waypoint em 5 NM
  { name: 'hsi-alerta', page: 'hsi', sim: { ...flying, la: -16.615, lo: -49.17, trk: 251 }, state: route, ticks: 6 },
  { name: 'alertas', page: 'alerts', sim: flying, state: { ...route, al: { fuel: 30, wpt: 5, xte: 2, gps: true } }, ticks: 0 },
  { name: 'registro', page: 'log', sim: flying, state: route, ticks: 0,
    cur: { ago: 42 * 60000, from: 'SBBR', dist: 91.4, max: 141, la: -16.18, lo: -48.5 },
    log: [
      { t0: Date.UTC(2026, 11, 20, 13, 5), t1: Date.UTC(2026, 11, 20, 14, 22), from: 'SBGO', to: 'SBBR', dist: 96.2, max: 138 },
      { t0: Date.UTC(2026, 11, 19, 17, 40), t1: Date.UTC(2026, 11, 19, 19, 31), from: 'SBBR', to: 'SBUL', dist: 189.7, max: 144 },
      { t0: Date.UTC(2026, 11, 12, 11, 10), t1: Date.UTC(2026, 11, 12, 11, 52), from: 'SWUZ', to: '', dist: 61.0, max: 121 },
    ] },
  { name: 'busca-vor', page: 'search', sim: flying, state: route, ticks: 0, tracker: true, params: 'search', keyboard: 'GNV' },
  // voando para o VOR de Goiânia: radial pela declinação publicada da estação
  { name: 'hsi-vor', page: 'hsi', sim: flying, ticks: 6,
    state: { ...route, route: [{ id: 'GNV', la: -16.641086, lo: -49.211242, nm: 'GOIANIA', dv: -22 }, SBUL] } },
  // litoral: Rio de Janeiro, zoom afastado e aproximado
  { name: 'mapa-fundo', page: 'map', sim: { la: -22.6, lo: -43.4, gs: 120, trk: 70, gps: true, compass: 70 }, state: { route: [], act: 0, from: null, mag: true, zoom: 7, wac: false }, ticks: 4 },
  { name: 'mapa-zoom-min', page: 'map', sim: { la: -15.86, lo: -47.93, gs: 90, trk: 110, gps: true, compass: 110 }, state: { route: [{ id: 'SBBR', la: -15.8711, lo: -47.9186 }, { id: 'SBGL', la: -22.81, lo: -43.25 }], act: 1, from: null, mag: true, zoom: 4, wac: false }, ticks: 4 },
  { name: 'mapa-aerovias', page: 'map', sim: { la: -16.3, lo: -48.6, gs: 120, trk: 200, gps: true, compass: 200 }, state: { route: [{ id: 'SBBR', la: -15.8711, lo: -47.9186 }, { id: 'SBGO', la: -16.632, lo: -49.2207 }], act: 1, from: null, mag: true, zoom: 8, wac: false }, ticks: 4 },
  { name: 'mapa-aerovias-perto', page: 'map', sim: { la: -16.3, lo: -48.6, gs: 120, trk: 200, gps: true, compass: 200 }, state: { route: [{ id: 'SBBR', la: -15.8711, lo: -47.9186 }, { id: 'SBGO', la: -16.632, lo: -49.2207 }], act: 1, from: null, mag: true, zoom: 10, wac: false }, ticks: 4 },
  { name: 'mapa-zoom-max', page: 'map', sim: { la: -15.86, lo: -47.93, gs: 90, trk: 110, gps: true, compass: 110 }, state: { route: [{ id: 'SBBR', la: -15.8711, lo: -47.9186 }], act: 0, from: null, mag: true, zoom: 14, wac: false }, ticks: 4 },
  { name: 'mapa-fundo-perto', page: 'map', sim: { la: -22.85, lo: -43.2, gs: 120, trk: 70, gps: true, compass: 70 }, state: { route: [], act: 0, from: null, mag: true, zoom: 9, wac: false }, ticks: 4 },
  { name: 'mapa-wac-rio', page: 'map', sim: { la: -22.85, lo: -43.2, gs: 120, trk: 70, gps: true, compass: 70 }, state: { route: [], act: 0, from: null, mag: true, zoom: 9, wac: true }, ticks: 4 },
  // dedo arrastado para a esquerda e para cima: o mapa mostra o que está a leste e ao sul
  { name: 'mapa-arrastado', page: 'map', sim: { la: -22.6, lo: -43.4, gs: 120, trk: 70, gps: true, compass: 70 }, state: { route: [], act: 0, from: null, mag: true, zoom: 7, wac: false }, ticks: 4, drag: [300, 300, 120, 200] },
  // São Paulo: helipontos e fixos de perto
  { name: 'mapa-sp', page: 'map', sim: { la: -23.59, lo: -46.68, gs: 90, trk: 40, gps: true, compass: 60 }, state: { route: [], act: 0, from: null, mag: true, zoom: 10, wac: false }, ticks: 4 },
  { name: 'busca-fixo', page: 'search', sim: flying, state: route, ticks: 0, tracker: true, params: 'search', keyboard: 'TOK' },
  { name: 'mapa-fundo-longe', page: 'map', sim: { la: -15.8, lo: -47.9, gs: 120, trk: 70, gps: true, compass: 70 }, state: { route: [], act: 0, from: null, mag: true, zoom: 6, wac: false }, ticks: 4 },
  { name: 'planos', page: 'plans', sim: flying, state: route, ticks: 0, tracker: true, plans: demoPlans },
  { name: 'plano', page: 'plan', sim: flying, state: route, ticks: 0, tracker: true, plans: demoPlans, params: '0' },
  { name: 'plano-fim', page: 'plan', sim: flying, state: route, ticks: 0, tracker: true, plans: demoPlans, params: '0', scroll: 330 },
  { name: 'sobre', page: 'about', sim: flying, state: route, ticks: 0 },
  { name: 'sobre-fim', page: 'about', sim: flying, state: route, ticks: 0, scroll: 380 },
  { name: 'rota-meio', page: 'route', sim: flying, state: route, ticks: 0, tracker: true, scroll: 420 },
  { name: 'rota', page: 'route', sim: flying, state: route, ticks: 0, tracker: true },
  { name: 'rota-fim', page: 'route', sim: flying, state: route, ticks: 0, tracker: true, scroll: 420 },
  { name: 'busca', page: 'search', sim: flying, state: route, ticks: 0, tracker: true, params: 'search', keyboard: 'UBERL' },
  { name: 'emergencia', page: 'search', sim: flying, state: route, ticks: 0, tracker: true, params: 'emerg' },
  { name: 'proximos', page: 'search', sim: flying, state: route, ticks: 0, tracker: true, params: 'near' },
  { name: 'metar', page: 'wx', sim: flying, state: route, ticks: 0, tracker: true,
    responses: { wx: { text: 'METAR SBGO 221800Z 08008KT 9999 SCT035 FEW040TCU 31/19 Q1012\nTAF SBGO 221500Z 2218/2318 09008KT 9999 SCT035 TX32/2218Z TN20/2309Z PROB30 2219/2223 TS' } } },
  { name: 'metar-offline', page: 'wx', sim: flying, state: route, ticks: 0, tracker: true },
]

const browser = await chromium.launch()
const size = Number(process.env.SCREEN || 480)
for (const sc of scenes) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.setContent(`<body style="margin:0;background:#222"><canvas id="c" width="${size}" height="${size}"></canvas></body>`)
  await page.evaluate(async ({ sc, images, apt, mapBin, awyBin, wacTiles, size }) => {
    // relógio virtual: cada tick avança 1 s
    let now = 1797984000000
    Date.now = () => now
    const timers = []
    window.setInterval = (fn) => timers.push(fn)
    window.clearInterval = () => {}
    window.__advance = (n) => { for (let i = 0; i < n; i++) { now += 1000; timers.forEach((f) => f()) } }
    window.__SIM = { ...sc.sim, w: size, t0: now }
    window.__STORE = sc.state ? { fn_state: JSON.stringify(sc.state) } : {}
    if (sc.plans) window.__STORE.fn_plans = JSON.stringify(sc.plans)
    if (Object.keys(wacTiles).length) window.__STORE.fn_tiles = JSON.stringify(wacTiles)
    if (sc.log) window.__STORE.fn_log = JSON.stringify(sc.log)
    if (sc.cur) window.__STORE.fn_cur = JSON.stringify({ ...sc.cur, t0: now - sc.cur.ago, last: now })
    window.__NAV = []
    window.__REQUESTS = []
    window.__RESPONSES = sc.responses || {}
    window.__KEYBOARD_TEXT = sc.keyboard || ''
    const bin = Uint8Array.from(atob(apt), (c) => c.charCodeAt(0))
    const mbin = Uint8Array.from(atob(mapBin), (c) => c.charCodeAt(0))
    const abin = Uint8Array.from(atob(awyBin), (c) => c.charCodeAt(0))
    window.__FILES = { 'raw/apt.bin': bin.buffer, 'raw/map.bin': mbin.buffer, 'raw/awy.bin': abin.buffer }
    window.__IMAGES = {}
    await Promise.all(Object.keys(images).map((k) => new Promise((ok) => {
      const im = new Image()
      im.onload = () => {
        // o build do Zepp redimensiona as imagens para a tela de destino
        const s = size / 480
        const cv = document.createElement('canvas')
        cv.width = Math.round(im.width * s); cv.height = Math.round(im.height * s)
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height)
        window.__IMAGES[k] = cv
        ok()
      }
      im.src = images[k]
    })))
    const g = { db: null, tracker: null, state: null, tiles: null, alerts: null, log: null, logRt: null, logSaved: 0 }
    // páginas secundárias herdam a posição que o HSI já teria registrado
    if (sc.tracker) g.tracker = { fixes: [], la: sc.sim.la, lo: sc.sim.lo, t: now, gs: sc.sim.gs, trk: sc.sim.trk }
    window.getApp = () => ({ _options: { globalData: g } })
    window.Page = (o) => { window.__PAGE = o }
  }, { sc, images, apt, mapBin, awyBin, wacTiles, size })
  await page.addScriptTag({ content: await bundle(sc.page) })
  await page.evaluate(async ({ sc, size }) => {
    const p = window.__PAGE
    if (p.onInit) p.onInit(sc.params)
    p.build()
    window.__advance(sc.ticks)
    if (sc.drag) window.__drag(...sc.drag)
    await new Promise((r) => setTimeout(r, 50))
    window.__render(document.getElementById('c').getContext('2d'), size, size, sc.scroll || 0)
  }, { sc, size })
  await page.locator('#c').screenshot({ path: join(out, sc.name + (size === 480 ? '' : '-' + size) + '.png') })
  console.log(sc.name, errors.length ? 'ERROS: ' + errors.join(' | ') : 'ok')
  await page.close()
}
await browser.close()
