// Mapa móvel, norte verdadeiro para cima: carta WAC de fundo (quando baixada),
// aeródromos da base embutida, rota e a aeronave no centro.

import { BasePage } from '@zeppos/zml/base-page'
import { KEY_DOWN, KEY_EVENT_CLICK, KEY_SELECT, KEY_UP, onGesture, onKey } from '@zos/interaction'
import { back } from '@zos/router'
import { createWidget, event, prop, widget } from '@zos/ui'

import { L_STATE } from '../../lib/basemap.js'
import { F_FIX, F_HELI, F_PUBLIC, F_VOR } from '../../lib/db.js'
import { hasFix, pushFix, solve } from '../../lib/nav.js'
import {
  getAirways,
  getBasemap,
  getDb,
  getState,
  getTiles,
  getTracker,
  keepAwake,
  saveState,
  saveTiles,
  screen,
  startSensors,
  tickLog,
} from '../../lib/platform.js'
import { createAlertBanner } from '../../lib/alertui.js'
import {
  corridorTiles,
  keyFromFile,
  latToPx,
  lonToPx,
  nmPerPx,
  pxToLat,
  pxToLon,
  tileFile,
  tileKey,
  TILE,
  visibleTiles,
} from '../../lib/tiles.js'
import { button, C, label, setText } from '../../lib/ui.js'

const Z_MIN = 4 // o Brasil inteiro na tela
const Z_MAX = 14 // cerca de 2,5 NM de lado a lado na tela
const AWY_Z_MIN = 7 // aerovias só de perto: de longe viram um emaranhado
const AWY_COLOR = 0x5f7fe0 // RNAV
const AWY_COLOR_CONV = 0x8a8fa0 // convencional
const AWY_COLOR_TEXT = 0x9db4ff
const WAC_Z_MIN = 7
const WAC_Z_MAX = 12 // além disso a carta 1:1.000.000 só fica borrada
const PENDING_MS = 120000
const DEFAULT_POS = { la: -15.8711, lo: -47.9186 } // SBBR, até haver posição ou rota
const SCALE_STEPS = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500]

Page(
  BasePage({
    onInit(params) {
      this.downloadMode = params === 'download'
      keepAwake()
      this.sensors = startSensors()
      this.pending = {}
      this.dl = null
    },

    build() {
      const { w: W, h: H } = screen()
      this.W = W
      this.H = H
      this.canvas = createWidget(widget.CANVAS, { x: 0, y: 0, w: W, h: H })
      this.status = label(W / 2, 46, 260, 30, 20, C.amber, '')
      button(34, Math.round(H / 2 - 66), 56, 56, '+', () => this.zoom(1), { size: 34 })
      button(34, Math.round(H / 2 + 10), 56, 56, '-', () => this.zoom(-1), { size: 34 })

      // arrastar com o dedo desloca o mapa; "CENTRAR" (ou SELECT) volta a seguir a aeronave
      this.pan = null
      this.recenter = button(Math.round(W / 2 - 70), 78, 140, 44, 'CENTRAR', () => this.setPan(null), { size: 20, color: C.amber })
      this.recenter.setProperty(prop.VISIBLE, false)
      this.canvas.addEventListener(event.CLICK_DOWN, (e) => this.dragStart(e))
      this.canvas.addEventListener(event.MOVE, (e) => this.dragMove(e))
      this.canvas.addEventListener(event.CLICK_UP, () => this.dragEnd())
      // sem isto, deslizar para o lado fecharia a página em vez de mover o mapa
      onGesture({ callback: () => true })

      onKey({
        callback: (key, action) => {
          if (action !== KEY_EVENT_CLICK) return false
          if (key === KEY_UP) return this.zoom(1), true
          if (key === KEY_DOWN) return this.zoom(-1), true
          if (key === KEY_SELECT) return this.pan ? this.setPan(null) : back(), true
          return false
        },
      })

      this.banner = createAlertBanner(W, H)

      if (this.downloadMode) this.startDownload()
      this.n = 0
      this.tick()
      // posição e alertas a cada segundo; o mapa é redesenhado a cada dois
      this.timer = setInterval(() => this.tick(), 1000)
    },

    onDestroy() {
      if (this.timer) clearInterval(this.timer)
      if (this.sensors) this.sensors.stop()
      if (this.banner) this.banner.stop()
      if (this.dl) this.request({ method: 'tiles.cancel' }).catch(() => {})
    },

    zoom(d) {
      const st = getState()
      const z = Math.max(Z_MIN, Math.min(Z_MAX, st.zoom + d))
      if (z === st.zoom) return
      st.zoom = z
      saveState()
      this.draw()
    },

    // ---- arrasto ----

    setPan(pan) {
      this.pan = pan
      this.recenter.setProperty(prop.VISIBLE, !!pan)
      this.shift(0, 0)
      this.draw()
    },

    dragStart(e) {
      const z = getState().zoom
      const c = this.center()
      this.drag = { x: e.x, y: e.y, px: lonToPx(c.lo, z), py: latToPx(c.la, z), z, t: 0, moved: false }
    },

    dragMove(e) {
      const d = this.drag
      if (!d || d.z !== getState().zoom) return
      const dx = e.x - d.x
      const dy = e.y - d.y
      if (!d.moved && Math.abs(dx) < 8 && Math.abs(dy) < 8) return // toque, não arrasto
      d.moved = true
      const la = Math.max(-40, Math.min(12, pxToLat(d.py - dy, d.z)))
      const lo = Math.max(-80, Math.min(-25, pxToLon(d.px - dx, d.z)))
      this.pan = { la, lo }
      // Redesenhar o mapa é caro (com cartas WAC leva segundos), então durante o
      // arrasto só deslocamos o desenho pronto; o mapa novo é feito ao soltar o dedo.
      const now = Date.now()
      if (now - d.t >= 60) {
        d.t = now
        this.shift(dx, dy)
      }
    },

    /** Desloca o desenho pronto do mapa, sem redesenhar. */
    shift(dx, dy) {
      try {
        this.canvas.setProperty(prop.MORE, { x: dx, y: dy, w: this.W, h: this.H })
      } catch (e) {}
    },

    dragEnd() {
      const d = this.drag
      this.drag = null
      if (d && d.moved) this.setPan(this.pan)
    },

    // ---- cartas WAC vindas do celular ----

    onCall(data) {
      if (!data || data.method !== 'tile') return
      const { key, status } = data.params || {}
      if (!key) return
      delete this.pending[key]
      if (status === 'empty') {
        getTiles()[key] = 0 // fora da cobertura WAC: não pedir de novo
        saveTiles()
      }
      this.progress()
    },

    onReceivedFile(file) {
      file.on('change', (e) => {
        const state = e && e.data && e.data.readyState
        if (state !== 'transferred') return
        const key = keyFromFile(file.fileName || file.filePath)
        if (!key) return
        getTiles()[key] = 1
        saveTiles()
        delete this.pending[key]
        this.progress()
        this.dirty = true // o próximo tick redesenha, respeitando o intervalo
      })
    },

    requestTiles(list) {
      const now = Date.now()
      const tiles = getTiles()
      const ask = list.filter((t) => {
        const k = tileKey(t[0], t[1], t[2])
        return tiles[k] == null && !(this.pending[k] && now - this.pending[k] < PENDING_MS)
      })
      if (!ask.length) return 0
      ask.forEach((t) => (this.pending[tileKey(t[0], t[1], t[2])] = now))
      this.request({ method: 'tiles', params: { tiles: ask } }).catch(() => {
        ask.forEach((t) => delete this.pending[tileKey(t[0], t[1], t[2])])
        this.dl = null
        setText(this.status, 'Celular desconectado')
      })
      return ask.length
    },

    /** Baixa as cartas de um corredor ao longo de toda a rota, para uso sem celular em voo. */
    startDownload() {
      const st = getState()
      const tr = getTracker()
      const pts = []
      if (tr.la != null) pts.push({ la: tr.la, lo: tr.lo })
      st.route.forEach((w) => pts.push({ la: w.la, lo: w.lo }))
      if (!pts.length) return
      const all = corridorTiles(pts, [8, 9], 160)
      const n = this.requestTiles(all)
      this.dl = n ? { total: n, keys: all.map((t) => tileKey(t[0], t[1], t[2])) } : null
      setText(this.status, n ? 'WAC 0/' + n : 'Cartas da rota já baixadas')
    },

    progress() {
      if (!this.dl) return
      const left = this.dl.keys.filter((k) => this.pending[k]).length
      const done = this.dl.total - left
      if (left <= 0) {
        setText(this.status, 'WAC ' + this.dl.total + '/' + this.dl.total + ' pronto')
        this.dl = null
      } else {
        setText(this.status, 'WAC ' + done + '/' + this.dl.total)
      }
    },

    // ---- desenho ----

    tick() {
      const now = Date.now()
      const tr = getTracker()
      const fix = this.sensors.read()
      if (fix) pushFix(tr, fix.la, fix.lo, now)
      this.gpsOk = hasFix(tr, now)
      const sol = tr.la != null ? solve(getState(), tr.la, tr.lo, tr.gs) : null
      if (sol && sol.sequenced) saveState()
      this.banner.update(getState().al, { now, gpsOk: this.gpsOk, gs: tr.gs, sol })
      tickLog(now, this.gpsOk)
      // Redesenho periódico: nunca mais que 1/5 do tempo desenhando. Com o mapa
      // arrastado ou baixando cartas, não há pressa.
      const gap = Math.max(this.pan || this.dl ? 6000 : 2000, (this.cost || 0) * 5)
      if (!this.drag && (now - (this.drawnAt || 0) >= gap || (this.dirty && now - (this.drawnAt || 0) >= Math.max(3000, (this.cost || 0) * 3)))) this.draw()
    },

    center() {
      const tr = getTracker()
      const st = getState()
      if (this.pan) return this.pan
      if (tr.la != null) return { la: tr.la, lo: tr.lo }
      if (st.route.length) return st.route[st.act]
      return DEFAULT_POS
    },

    draw() {
      const t0 = Date.now()
      this.dirty = false
      const c = this.canvas
      const { W, H } = this
      const st = getState()
      const tr = getTracker()
      const z = st.zoom
      const ctr = this.center()
      const ox = lonToPx(ctr.lo, z) - W / 2
      const oy = latToPx(ctr.la, z) - H / 2
      const sx = (lo) => Math.round(lonToPx(lo, z) - ox)
      const sy = (la) => Math.round(latToPx(la, z) - oy)

      c.clear({ x: 0, y: 0, w: W, h: H })
      c.drawRect({ x1: 0, y1: 0, x2: W, y2: H, color: 0x0a1622 })

      // mapa de fundo embutido: litoral, fronteiras, estados e rios
      const laMin = pxToLat(oy + H, z)
      const laMax = pxToLat(oy, z)
      const loMin = pxToLon(ox, z)
      const loMax = pxToLon(ox + W, z)
      // cartas WAC visíveis: se cobrem a tela inteira, o fundo vetorial é dispensado
      const wacOn = st.wac && z >= WAC_Z_MIN && z <= WAC_Z_MAX
      const vis = wacOn ? visibleTiles(ctr.la, ctr.lo, z, W, H) : []
      const have = getTiles()
      let covered = vis.length > 0
      for (let i = 0; i < vis.length; i++) if (have[tileKey(vis[i].z, vis[i].x, vis[i].y)] !== 1) covered = false
      const base = covered ? null : getBasemap()
      if (base) {
        const colors = [0x5b86b0, 0xa39a5c, 0x46586b, 0x1d4f80]
        let last = -1
        base.lines(laMin, laMax, loMin, loMax, (type, n, lon, lat) => {
          const color = colors[type]
          if (type !== last) c.setPaint({ color, line_width: type === L_STATE ? 1 : 2 })
          last = type
          let px = sx(lon(0))
          let py = sy(lat(0))
          for (let i = 1; i < n; i++) {
            const x = sx(lon(i))
            const y = sy(lat(i))
            // pula pontos a menos de 6 px do anterior, menos o último do trecho
            if (i < n - 1 && Math.abs(x - px) < 6 && Math.abs(y - py) < 6) continue
            if ((px >= 0 || x >= 0) && (px <= W || x <= W) && (py >= 0 || y >= 0) && (py <= H || y <= H)) {
              c.drawLine({ x1: px, y1: py, x2: x, y2: y, color })
            }
            px = x
            py = y
          }
        })
      }

      // carta WAC
      let chart = false // há carta desenhada: rótulos ganham fundo escuro para continuar legíveis
      const tBase = Date.now()
      if (wacOn) {
        const tiles = have
        const missing = []
        vis.forEach((t) => {
          const k = tileKey(t.z, t.x, t.y)
          if (tiles[k] === 1) {
            c.drawImage({ x: t.sx, y: t.sy, w: TILE, h: TILE, alpha: 255, image: 'data://download/' + tileFile(t.z, t.x, t.y) })
            chart = true
          } else if (tiles[k] == null) {
            missing.push([t.z, t.x, t.y])
          }
        })
        if (missing.length && !this.dl) this.requestTiles(missing)
      }

      const tTiles = Date.now()
      // rótulos: não desenha um por cima do outro
      const boxes = []
      const text = (x, y, str, size, color) => {
        const w = str.length * size * 0.62
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i]
          if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + size > b[1]) return
        }
        boxes.push([x, y, w, size])
        if (chart) c.drawRect({ x1: x - 3, y1: y + 1, x2: Math.round(x + w + 3), y2: y + size + 5, color: 0x000000 })
        c.drawText({ x, y, text: str, text_size: size, color })
      }

      // aerovias de baixa: linhas finas com o nome no meio do trecho
      const awy = st.awy && z >= AWY_Z_MIN ? getAirways() : null
      if (awy) {
        c.setPaint({ color: AWY_COLOR, line_width: 2 })
        const names = []
        awy.segments(laMin, laMax, loMin, loMax, (s) => {
          const x1 = sx(s.lo1)
          const y1 = sy(s.la1)
          const x2 = sx(s.lo2)
          const y2 = sy(s.la2)
          c.drawLine({ x1, y1, x2, y2, color: s.conv ? AWY_COLOR_CONV : AWY_COLOR })
          const mx = (x1 + x2) >> 1
          const my = (y1 + y2) >> 1
          if (z >= 8 && Math.abs(x2 - x1) + Math.abs(y2 - y1) > 90 && mx > 40 && mx < W - 60 && my > 40 && my < H - 70) {
            names.push([mx, my, z >= 10 && s.fl ? s.name + ' FL' + (s.fl < 100 ? '0' : '') + s.fl : s.name])
          }
        })
        for (let i = 0; i < names.length; i++) text(names[i][0] + 4, names[i][1] - 9, names[i][2], 16, AWY_COLOR_TEXT)
      }

      // rota: pernas futuras em branco, perna ativa em magenta
      const r = st.route
      const inRoute = {}
      if (r.length) {
        c.setPaint({ color: C.white, line_width: 3 })
        for (let i = st.act; i < r.length - 1; i++) {
          c.drawLine({ x1: sx(r[i].lo), y1: sy(r[i].la), x2: sx(r[i + 1].lo), y2: sy(r[i + 1].la), color: C.white })
        }
        const a = r[st.act]
        const f = st.from || (tr.la != null ? { la: tr.la, lo: tr.lo } : null)
        if (f) {
          c.setPaint({ color: C.magenta, line_width: 5 })
          c.drawLine({ x1: sx(f.lo), y1: sy(f.la), x2: sx(a.lo), y2: sy(a.la), color: C.magenta })
        }
        for (let i = st.act; i < r.length; i++) {
          inRoute[r[i].id] = 1
          const x = sx(r[i].lo)
          const y = sy(r[i].la)
          c.drawCircle({ center_x: x, center_y: y, radius: 8, color: C.magenta })
          text(x + 11, y - 13, r[i].id, 22, C.magenta)
        }
      }

      // aeródromos: públicos em ciano com rótulo; privados menores, rótulo só de perto;
      // VORs como anel verde
      // helipontos e fixos só de perto (são muitos) e se ligados no menu
      const hide = (st.heli && z >= 9 ? 0 : F_HELI) | (st.fix && z >= 9 ? 0 : F_FIX) | (z >= 6 ? 0 : F_VOR) // de longe, só aeródromos
      const list = getDb().inBox(laMin, laMax, loMin, loMax, 56, hide)
      // VORs por último, para o anel não ficar escondido sob um aeródromo vizinho
      list.sort((a, b) => (a.fl & F_VOR) - (b.fl & F_VOR))
      for (let i = 0; i < list.length; i++) {
        const a = list[i]
        if (inRoute[a.id]) continue
        const x = sx(a.lo)
        const y = sy(a.la)
        if (a.fl & F_VOR) {
          // VOR: anel verde com ponto no centro
          c.drawCircle({ center_x: x, center_y: y, radius: 10, color: 0x000000 })
          c.drawCircle({ center_x: x, center_y: y, radius: 8, color: C.green })
          c.drawCircle({ center_x: x, center_y: y, radius: 5, color: 0x000000 })
          c.drawCircle({ center_x: x, center_y: y, radius: 2, color: C.green })
          text(x + 11, y - 12, a.id, 20, C.green)
          continue
        }
        if (a.fl & F_HELI) {
          // heliponto: quadrado âmbar
          c.drawRect({ x1: x - 5, y1: y - 5, x2: x + 5, y2: y + 5, color: 0x000000 })
          c.drawRect({ x1: x - 3, y1: y - 3, x2: x + 3, y2: y + 3, color: C.amber })
          if (z >= 10) text(x + 8, y - 10, a.id, 16, C.amber)
          continue
        }
        if (a.fl & F_FIX) {
          // fixo: triângulo
          c.drawPoly({ data_array: [{ x, y: y - 6 }, { x: x + 6, y: y + 5 }, { x: x - 6, y: y + 5 }], color: 0x9fb4c8 })
          if (z >= 10) text(x + 8, y - 10, a.id, 16, 0x9fb4c8)
          continue
        }
        const pub = (a.fl & F_PUBLIC) !== 0
        c.drawCircle({ center_x: x, center_y: y, radius: pub ? 8 : 6, color: 0x000000 })
        c.drawCircle({ center_x: x, center_y: y, radius: pub ? 6 : 4, color: pub ? C.cyan : C.grey })
        if (pub || z >= 9) text(x + 9, y - 12, a.id, pub ? 20 : 16, C.white)
      }

      // cidades do mapa de fundo: por último, só onde sobrar espaço
      if (base && !chart) {
        const towns = base.places(laMin, laMax, loMin, loMax, z <= 6 ? 0 : z <= 8 ? 1 : 2)
        for (let i = 0; i < towns.length && i < 12; i++) {
          const t = towns[i]
          text(sx(t.lo) - Math.round(t.name.length * 4.5), sy(t.la) + 6, t.name, 15, 0x7f8c9b)
        }
      }

      // aeronave no centro, apontando para o rumo no solo
      if (tr.la != null) {
        const ang = ((tr.trk || 0) * Math.PI) / 180
        const cs = Math.cos(ang)
        const sn = Math.sin(ang)
        const px = sx(tr.lo)
        const py = sy(tr.la)
        const shape = [[0, -20], [5, -6], [20, 4], [20, 9], [5, 5], [4, 14], [9, 18], [-9, 18], [-4, 14], [-5, 5], [-20, 9], [-20, 4], [-5, -6]]
        const pts = shape.map((p) => ({ x: Math.round(px + p[0] * cs - p[1] * sn), y: Math.round(py + p[0] * sn + p[1] * cs) }))
        // contorno preto, para a aeronave aparecer também sobre a carta clara
        const edge = shape.map((p) => ({ x: Math.round(px + (p[0] * cs - p[1] * sn) * 1.25), y: Math.round(py + 1 + (p[0] * sn + p[1] * cs) * 1.25) }))
        c.drawPoly({ data_array: edge, color: 0x000000 })
        c.drawPoly({ data_array: pts, color: this.gpsOk ? C.white : C.red })
      }

      // escala
      const npp = nmPerPx(ctr.la, z)
      let step = SCALE_STEPS[0]
      for (let i = 0; i < SCALE_STEPS.length; i++) {
        if (SCALE_STEPS[i] / npp <= W * 0.3) step = SCALE_STEPS[i]
      }
      const len = Math.round(step / npp)
      const bx = Math.round(W / 2 - len / 2)
      const by = H - 52
      if (chart) c.drawRect({ x1: Math.min(bx, Math.round(W / 2 - 34)) - 4, y1: by - 30, x2: Math.max(bx + len, Math.round(W / 2 + 34)) + 4, y2: by + 5, color: 0x000000 })
      c.setPaint({ color: C.white, line_width: 3 })
      c.drawLine({ x1: bx, y1: by, x2: bx + len, y2: by, color: C.white })
      c.drawText({ x: Math.round(W / 2 - 26), y: by - 30, text: step + 'NM', text_size: 20, color: C.white })
      if (!this.gpsOk && !this.dl) c.drawText({ x: Math.round(W / 2 - 44), y: 76, text: 'SEM GPS', text_size: 20, color: C.red })
      this.drawnAt = Date.now()
      this.cost = this.drawnAt - t0 // quanto custou, para espaçar os próximos
      // tempos do desenho, em ms: fundo / cartas / resto (diagnóstico de lentidão)
      c.drawText({ x: Math.round(W / 2 - 70), y: H - 30, text: (tBase - t0) + ' / ' + (tTiles - tBase) + ' / ' + (this.drawnAt - tTiles) + ' ms', text_size: 16, color: 0x9aa0a6 })
    },
  })
)
