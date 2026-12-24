// Mapa móvel, norte verdadeiro para cima: carta WAC de fundo (quando baixada),
// aeródromos da base embutida, rota e a aeronave no centro.

import { BasePage } from '@zeppos/zml/base-page'
import { KEY_DOWN, KEY_EVENT_CLICK, KEY_SELECT, KEY_UP, onGesture, onKey } from '@zos/interaction'
import { back } from '@zos/router'
import { createWidget, event, prop, widget } from '@zos/ui'

import { L_STATE } from '../../lib/basemap.js'
import { F_FIX, F_HELI, F_PUBLIC, F_VOR } from '../../lib/db.js'
import { angDiff, norm360 } from '../../lib/geo.js'
import { hasFix, pushFix, solve } from '../../lib/nav.js'
import {
  declAt,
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
      // A aeronave é uma imagem por cima do mapa: mexe e gira a cada segundo sem
      // redesenhar o mapa, que só é refeito quando a vista muda de verdade.
      this.planeSize = Math.round((64 * W) / 480)
      this.plane = createWidget(widget.IMG, {
        x: 0, y: 0, w: this.planeSize, h: this.planeSize, pos_x: 0, pos_y: 0,
        center_x: this.planeSize / 2, center_y: this.planeSize / 2, angle: 0, src: 'plane_map.png',
      })
      this.plane.setProperty(prop.VISIBLE, false)
      this.noGps = label(W / 2, 90, 160, 28, 20, C.red, '')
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
      const v = this.view
      // o arrasto parte do centro da tela, com o giro do mapa congelado
      const start = v ? { lo: pxToLon(v.cxw + (this.W / 2 - v.pvx) * v.cs - (this.H / 2 - v.pvy) * v.sn, z), la: pxToLat(v.cyw + (this.W / 2 - v.pvx) * v.sn + (this.H / 2 - v.pvy) * v.cs, z) } : c
      const rot = v && v.z === z ? v.rot : 0
      this.drag = { x: e.x, y: e.y, px: lonToPx(start.lo, z), py: latToPx(start.la, z), z, t: 0, moved: false, seen: Date.now(), rot, cs: Math.cos((rot * Math.PI) / 180), sn: Math.sin((rot * Math.PI) / 180) }
    },

    dragMove(e) {
      const d = this.drag
      if (!d || d.z !== getState().zoom) return
      d.seen = Date.now()
      const dx = e.x - d.x
      const dy = e.y - d.y
      if (!d.moved && Math.abs(dx) < 8 && Math.abs(dy) < 8) return // toque, não arrasto
      d.moved = true
      // deslocamento do dedo na tela -> deslocamento no mapa (desfaz o giro)
      const la = Math.max(-40, Math.min(12, pxToLat(d.py - (dx * d.sn + dy * d.cs), d.z)))
      const lo = Math.max(-80, Math.min(-25, pxToLon(d.px - (dx * d.cs - dy * d.sn), d.z)))
      this.pan = { la, lo }
      this.panRot = d.rot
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
      this.offX = dx
      this.offY = dy
      if (this.plane) this.placePlane()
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
      // arrasto que ficou preso (o dedo soltou fora do mapa): encerra sozinho
      if (this.drag && now - this.drag.seen > 700) this.dragEnd()
      // O mapa só é refeito quando precisa; a aeronave anda por cima dele.
      const since = now - (this.drawnAt || 0)
      const wait = Math.max(1500, (this.cost || 0) * 3)
      if (!this.drag && since >= wait && (this.stale() || this.dirty)) this.draw()
      else if (!this.drag) this.placePlane()
    },

    /** Direção que fica para cima no mapa, em graus verdadeiros: rumo no solo; parado, a bússola. */
    upDir() {
      const tr = getTracker()
      if (tr.trk != null && tr.gs >= 8) return tr.trk
      const mag = this.sensors.compass()
      if (mag != null) return norm360(mag + (tr.la != null ? declAt(tr.la, tr.lo) : 0))
      return this.view ? this.view.rot : 0
    },

    viewKey() {
      const st = getState()
      return st.act + ':' + st.route.length + ':' + (st.wac ? 1 : 0) + (st.awy ? 1 : 0) + (st.heli ? 1 : 0) + (st.fix ? 1 : 0) + (st.north ? 1 : 0)
    },

    /** Posição na tela de um ponto, na vista do último desenho. */
    onScreen(lo, la) {
      const v = this.view
      const dx = lonToPx(lo, v.z) - v.cxw
      const dy = latToPx(la, v.z) - v.cyw
      return { x: v.pvx + dx * v.cs + dy * v.sn, y: v.pvy - dx * v.sn + dy * v.cs }
    },

    /** Põe a imagem da aeronave no lugar dela sobre o mapa já desenhado. */
    placePlane() {
      const tr = getTracker()
      const v = this.view
      const S = this.planeSize
      let show = false
      if (v && tr.la != null) {
        const q = this.onScreen(tr.lo, tr.la)
        const x = Math.round(q.x + (this.offX || 0))
        const y = Math.round(q.y + (this.offY || 0))
        if (x > -S && x < this.W + S && y > -S && y < this.H + S) {
          show = true
          const dir = tr.trk != null && tr.gs >= 8 ? tr.trk : this.upDir()
          this.plane.setProperty(prop.MORE, {
            x: x - S / 2, y: y - S / 2, w: S, h: S, pos_x: 0, pos_y: 0, center_x: S / 2, center_y: S / 2,
            angle: Math.round(norm360(dir - v.rot)), src: 'plane_map.png',
          })
        }
      }
      this.plane.setProperty(prop.VISIBLE, show)
      setText(this.noGps, this.gpsOk || this.dl ? '' : 'SEM GPS')
    },

    /** O mapa desenhado ainda serve? Não, se a aeronave saiu do lugar, a proa virou ou a rota/opções mudaram. */
    stale() {
      const v = this.view
      const tr = getTracker()
      if (!v) return true
      if (v.key !== this.viewKey()) return true
      if (this.pan || tr.la == null) return false
      if (!getState().north && Math.abs(angDiff(this.upDir(), v.rot)) > 8) return true
      const q = this.onScreen(tr.lo, tr.la)
      return Math.abs(q.x - v.pvx) > 36 || Math.abs(q.y - v.pvy) > 36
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
      // Proa para cima: o mapa gira em torno da aeronave, que fica um pouco abaixo do
      // centro para sobrar mais mapa à frente. Com o mapa arrastado, o giro fica congelado.
      const north = !!st.north
      const rot = north ? 0 : this.pan ? this.panRot || 0 : this.upDir()
      const rr = (rot * Math.PI) / 180
      const cs = Math.cos(rr)
      const sn = Math.sin(rr)
      const pvx = W / 2
      const pvy = !north && !this.pan && tr.la != null ? Math.round(H * 0.62) : H / 2
      const cxw = lonToPx(ctr.lo, z)
      const cyw = latToPx(ctr.la, z)
      this.view = { cxw, cyw, z, rot, cs, sn, pvx, pvy, key: this.viewKey() }
      // sx(lon, lat) devolve o x na tela e guarda o y, lido em seguida por sy()
      let lastY = 0
      const sx = (lo, la) => {
        const dx = lonToPx(lo, z) - cxw
        const dy = latToPx(la, z) - cyw
        lastY = Math.round(pvy - dx * sn + dy * cs)
        return Math.round(pvx + dx * cs + dy * sn)
      }
      const sy = () => lastY
      // área do mundo que pode aparecer: um quadrado que contém a tela em qualquer giro
      const reach = Math.sqrt(pvx * pvx + Math.max(pvy, H - pvy) * Math.max(pvy, H - pvy)) + 8
      const ox = cxw - reach
      const oy = cyw - reach

      c.clear({ x: 0, y: 0, w: W, h: H })
      c.drawRect({ x1: 0, y1: 0, x2: W, y2: H, color: 0x0a1622 })

      // mapa de fundo embutido: litoral, fronteiras, estados e rios
      const laMin = pxToLat(oy + 2 * reach, z)
      const laMax = pxToLat(oy, z)
      const loMin = pxToLon(ox, z)
      const loMax = pxToLon(ox + 2 * reach, z)
      // cartas WAC visíveis: se cobrem a tela inteira, o fundo vetorial é dispensado
      const wacOn = north && st.wac && z >= WAC_Z_MIN && z <= WAC_Z_MAX // carta é imagem: não gira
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
          let px = sx(lon(0), lat(0))
          let py = sy()
          for (let i = 1; i < n; i++) {
            const x = sx(lon(i), lat(i))
            const y = sy()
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
          const x1 = sx(s.lo1, s.la1)
          const y1 = sy()
          const x2 = sx(s.lo2, s.la2)
          const y2 = sy()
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
          {
            const x1 = sx(r[i].lo, r[i].la)
            const y1 = sy()
            const x2 = sx(r[i + 1].lo, r[i + 1].la)
            c.drawLine({ x1, y1, x2, y2: sy(), color: C.white })
          }
        }
        const a = r[st.act]
        const f = st.from || (tr.la != null ? { la: tr.la, lo: tr.lo } : null)
        if (f) {
          c.setPaint({ color: C.magenta, line_width: 5 })
          const x1 = sx(f.lo, f.la)
          const y1 = sy()
          const x2 = sx(a.lo, a.la)
          c.drawLine({ x1, y1, x2, y2: sy(), color: C.magenta })
        }
        for (let i = st.act; i < r.length; i++) {
          inRoute[r[i].id] = 1
          const x = sx(r[i].lo, r[i].la)
          const y = sy()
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
        const x = sx(a.lo, a.la)
        const y = sy()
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
          {
            const tx = sx(t.lo, t.la)
            text(tx - Math.round(t.name.length * 4.5), sy() + 6, t.name, 15, 0x7f8c9b)
          }
        }
      }

      // seta do norte na borda, quando o mapa está girado
      if (!north) {
        const nr = W / 2 - 30
        const nx = Math.round(W / 2 - nr * sn)
        const ny = Math.round(H / 2 - nr * cs)
        c.drawCircle({ center_x: nx, center_y: ny, radius: 15, color: 0x000000 })
        c.drawText({ x: nx - 7, y: ny - 13, text: 'N', text_size: 20, color: C.red })
      }
      this.placePlane()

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
      this.drawnAt = Date.now()
      this.cost = this.drawnAt - t0 // quanto custou, para espaçar os próximos
      // tempos do desenho, em ms: fundo / cartas / resto (diagnóstico de lentidão)
      c.drawText({ x: Math.round(W / 2 - 70), y: H - 30, text: (tBase - t0) + ' / ' + (tTiles - tBase) + ' / ' + (this.drawnAt - tTiles) + ' ms', text_size: 16, color: 0x9aa0a6 })
    },
  })
)
