// Tela principal: HSI com rosa dos ventos, agulha de curso e dados do waypoint ativo.

import { KEY_DOWN, KEY_EVENT_CLICK, KEY_SELECT, KEY_UP, onKey } from '@zos/interaction'
import { push } from '@zos/router'
import { createWidget, event, prop, widget } from '@zos/ui'

import { angDiff, fmtDeg, fmtDist, fmtEte, norm360 } from '../../lib/geo.js'
import { activate, hasFix, pushFix, solve } from '../../lib/nav.js'
import {
  arrivedHome,
  declAt,
  getState,
  getTracker,
  keepAwake,
  refBearing,
  saveState,
  screen,
  startSensors,
  tickLog,
} from '../../lib/platform.js'
import { createAlertBanner } from '../../lib/alertui.js'
import { C, label, setText } from '../../lib/ui.js'

const PX_PER_NM = 50 // um ponto do CDI = 1 NM
const CDI_MAX = 120
const FRAME_MS = 100 // a rosa e as agulhas giram a 10 Hz; os números seguem a 1 Hz
const EASE = 0.4 // fração do caminho até o alvo percorrida a cada quadro

Page({
  onInit() {
    arrivedHome() // fim da volta depois de abrir um plano de voo
    keepAwake()
    this.sensors = startSensors()
    this.blink = false
  },

  build() {
    const { w: W, h: H } = screen()
    const cx = W / 2
    const cy = H / 2
    // O layout é desenhado para 480 px; em telas de 466 px o build redimensiona as
    // imagens na mesma proporção, então basta escalar as posições.
    const k = W / 480
    const X = (v) => Math.round(v * k)
    this.geom = { W, H, cx, cy, k }

    createWidget(widget.FILL_RECT, { x: 0, y: 0, w: W, h: H, color: C.bg })

    const rot = (src) =>
      createWidget(widget.IMG, {
        x: 0, y: 0, w: W, h: H, pos_x: 0, pos_y: 0, center_x: cx, center_y: cy, angle: 0, src,
      })
    this.rose = rot('rose.png')
    this.dots = rot('dots.png')
    this.crs = rot('crs.png')
    this.cdi = rot('cdi.png')
    this.plane = createWidget(widget.IMG, { x: Math.round(cx - 36 * k), y: Math.round(cy - 36 * k), src: 'plane.png' })

    // caixa de proa no topo
    createWidget(widget.FILL_RECT, { x: X(187), y: X(27), w: X(106), h: X(52), radius: 8, color: C.white })
    createWidget(widget.FILL_RECT, { x: X(190), y: X(30), w: X(100), h: X(46), radius: 6, color: C.bg })
    this.hdg = label(cx, X(53), 100, 46, 34, C.white, '---°')
    this.hdgMode = label(cx, X(93), 110, 24, 18, C.grey, '')

    // fundo preto sob os textos, para continuarem legíveis quando a barra do CDI passa por cima
    const back = (x, y, w, h) =>
      createWidget(widget.FILL_RECT, { x: X(x - w / 2), y: X(y - h / 2), w: X(w), h: X(h), radius: 6, color: C.bg })
    back(158, 165, 112, 34)
    back(322, 162, 128, 66)
    back(158, 303, 132, 70)
    back(322, 303, 128, 70)
    back(240, 350, 226, 28)
    back(240, 381, 96, 26)

    this.gps = label(X(158), X(165), 124, 36, 28, C.magenta, 'GPS')
    label(X(322), X(145), 120, 30, 24, C.white, 'XTE')
    this.xte = label(X(322), X(177), 130, 36, 28, C.magenta, '--.-NM')
    this.wpt = label(X(158), X(285), 130, 38, 30, C.magenta, '')
    this.dist = label(X(158), X(320), 140, 36, 28, C.magenta, '')
    this.eteLabel = label(X(322), X(285), 120, 30, 24, C.white, 'ETE')
    this.ete = label(X(322), X(320), 130, 36, 28, C.magenta, '--:--')
    this.rad = label(cx, X(350), 230, 30, 22, C.cyan, '')
    this.gs = label(cx, X(381), 130, 28, 22, C.white, '')

    const toRoute = () => push({ url: 'page/route/index' })
    const toMap = () => push({ url: 'page/map/index' })
    this.wpt.addEventListener(event.CLICK_UP, toRoute)
    this.dist.addEventListener(event.CLICK_UP, toRoute)
    this.plane.addEventListener(event.CLICK_UP, toMap)
    this.hdg.addEventListener(event.CLICK_UP, () => {
      const st = getState()
      st.mag = !st.mag
      saveState()
      this.tick()
    })

    onKey({
      callback: (key, action) => {
        if (action !== KEY_EVENT_CLICK) return false
        if (key === KEY_SELECT) {
          toRoute()
          return true
        }
        if (key === KEY_UP) {
          this.stepWaypoint(1)
          return true
        }
        if (key === KEY_DOWN) {
          // atalho de emergência: aeródromos mais próximos com Direct-to imediato
          push({ url: 'page/search/index', params: 'emerg' })
          return true
        }
        return false
      },
    })

    this.banner = createAlertBanner(W, H)

    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
    this.frameTimer = setInterval(() => this.frame(), FRAME_MS)
  },

  onResume() {
    arrivedHome()
  },

  onDestroy() {
    if (this.timer) clearInterval(this.timer)
    if (this.frameTimer) clearInterval(this.frameTimer)
    if (this.sensors) this.sensors.stop()
    if (this.banner) this.banner.stop()
  },

  /** Botões de cima/baixo: passa o Direct-to para o waypoint anterior/seguinte. */
  stepWaypoint(delta) {
    const st = getState()
    const n = st.route.length
    if (n < 2) return
    const tr = getTracker()
    const pos = tr.la != null ? { la: tr.la, lo: tr.lo } : null
    activate(st, (st.act + delta + n) % n, pos)
    saveState()
    this.tick()
  },

  rotate(img, angle, dx) {
    const { W, H, cx, cy, k } = this.geom
    img.setProperty(prop.MORE, {
      x: 0, y: 0, w: W, h: H, pos_x: Math.round((dx || 0) * k), pos_y: 0, center_x: cx, center_y: cy, angle,
    })
  },

  /** Proa de referência (MAG ou verdadeira) a mostrar agora, e de onde ela vem. */
  heading() {
    const tr = getTracker()
    const ref = (t) => (tr.la != null ? refBearing(t, tr.la, tr.lo) : t)
    if (this.useTrack) return { hdg: ref(tr.trk), mode: 'TRK' }
    const mag = this.sensors.compass()
    if (mag != null) return { hdg: tr.la != null ? ref(mag + declAt(tr.la, tr.lo)) : mag, mode: 'HDG' }
    if (tr.trk != null) return { hdg: ref(tr.trk), mode: 'TRK' }
    return { hdg: null, mode: '' }
  },

  /**
   * Quadro rápido: gira a rosa e as agulhas suavemente até a proa atual. A bússola
   * é lida a cada quadro; a navegação (rumo desejado, desvio) vem do último tick().
   */
  frame() {
    const h = this.heading()
    const target = h.hdg == null ? 0 : h.hdg
    if (this.cur == null) this.cur = target
    else this.cur = norm360(this.cur + angDiff(target, this.cur) * EASE)
    if (Math.abs(angDiff(target, this.cur)) < 0.3) this.cur = target
    const cur = this.cur

    if (this.drawnHdg == null || Math.abs(angDiff(cur, this.drawnHdg)) >= 0.3) {
      this.rotate(this.rose, -cur)
      this.drawnHdg = cur
    }
    const txt = h.hdg == null ? '---°' : fmtDeg(cur)
    const st = getState()
    const modeTxt = h.mode ? h.mode + (st.mag ? ' MAG' : ' VERD') : ''
    if (txt !== this.hdgTxt) setText(this.hdg, (this.hdgTxt = txt))
    if (modeTxt !== this.modeTxt) setText(this.hdgMode, (this.modeTxt = modeTxt))

    const nav = this.nav
    if (!nav) return
    const course = angDiff(nav.dtk, cur)
    this.dev = this.dev == null ? nav.dev : this.dev + (nav.dev - this.dev) * EASE
    if (Math.abs(nav.dev - this.dev) < 0.5) this.dev = nav.dev
    const d = this.drawn
    if (!d || Math.abs(angDiff(course, d.course)) >= 0.3 || Math.abs(this.dev - d.dev) >= 0.5) {
      this.rotate(this.crs, course)
      this.rotate(this.dots, course)
      this.rotate(this.cdi, course, this.dev)
      this.drawn = { course, dev: this.dev }
    }
  },

  tick() {
    const now = Date.now()
    const tr = getTracker()
    const st = getState()
    const fix = this.sensors.read()
    if (fix) pushFix(tr, fix.la, fix.lo, now)
    const ok = hasFix(tr, now)
    this.blink = !this.blink

    // Proa mostrada: rumo no solo quando em movimento; parado, a bússola (lida em frame()).
    const la = tr.la
    const lo = tr.lo
    const ref = (t) => (la != null ? refBearing(t, la, lo) : t)
    this.useTrack = ok && tr.gs >= 5 && tr.trk != null
    setText(this.gps, ok ? 'GPS' : this.blink ? 'SEM GPS' : '')
    setText(this.gs, ok ? Math.round(tr.gs) + 'KT' : '')

    const sol = la != null ? solve(st, la, lo, tr.gs) : null
    if (sol && sol.sequenced) saveState()
    this.banner.update(st.al, { now, gpsOk: ok, gs: tr.gs, sol })
    tickLog(now, ok)
    const show = !!sol
    this.crs.setProperty(prop.VISIBLE, show)
    this.cdi.setProperty(prop.VISIBLE, show)
    this.dots.setProperty(prop.VISIBLE, show)

    if (!sol) {
      this.nav = null
      this.frame()
      const w = st.route[st.act]
      setText(this.wpt, w ? w.id : '+ ROTA')
      setText(this.dist, w ? '--.-NM' : '')
      setText(this.xte, '--.-NM')
      setText(this.ete, '--:--')
      setText(this.rad, '')
      return
    }

    let dev = -sol.xte * PX_PER_NM
    if (dev > CDI_MAX) dev = CDI_MAX
    if (dev < -CDI_MAX) dev = -CDI_MAX
    this.nav = { dtk: ref(sol.dtk), dev }
    this.frame()

    setText(this.wpt, sol.wpt.id)
    setText(this.dist, fmtDist(sol.dist))
    setText(this.xte, fmtDist(Math.abs(sol.xte)).replace('NM', sol.xte > 0.05 ? 'NM D' : sol.xte < -0.05 ? 'NM E' : 'NM'))
    setText(this.ete, fmtEte(sol.ete))
    // radial do waypoint em que a aeronave está, na declinação do próprio waypoint
    // (num VOR vale a declinação que o DECEA registra para a estação)
    const wdecl = sol.wpt.dv != null ? sol.wpt.dv : declAt(sol.wpt.la, sol.wpt.lo)
    const radial = st.mag ? sol.radial - wdecl : sol.radial
    setText(this.rad, 'BRG ' + fmtDeg(ref(sol.brg)) + '  R-' + fmtDeg(radial).replace('°', ''))
  },
})
