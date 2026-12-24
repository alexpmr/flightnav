// Rota: lista de waypoints, Direct-to, e atalhos para busca, mapa e meteorologia.

import { BasePage } from '@zeppos/zml/base-page'
import { back, push } from '@zos/router'
import { createWidget, widget } from '@zos/ui'

import { bearing, distNm, fmtDeg, fmtDist } from '../../lib/geo.js'
import { activate, clearRoute, removeWpt, reverseRoute } from '../../lib/nav.js'
import { clearTiles, getState, getTracker, refBearing, saveState, screen, syncPhone, unwinding } from '../../lib/platform.js'
import { button, C, createPool, ITEM_H, ITEM_SIZE, label, MENU_MARGIN } from '../../lib/ui.js'

Page(
  BasePage({
  build() {
    this.pool = createPool()
    if (unwinding()) return
    this.render()
    this.sync(false)
  },

  // Planos e ajustes feitos no celular (app Zepp): busca em silêncio ao abrir.
  sync(force) {
    syncPhone(this, force).then((r) => {
      if (r && r.changed && !this.gone) this.render()
    })
  },

  // o celular avisa quando algo foi editado lá
  onCall(data) {
    if (data && data.method === 'sync.poke') this.sync(true)
  },

  onDestroy() {
    this.gone = true
  },

  // A busca volta para cá com back(); a lista precisa refletir o waypoint novo.
  onResume() {
    if (unwinding()) return
    this.render()
  },

  pos() {
    const tr = getTracker()
    return tr.la != null ? { la: tr.la, lo: tr.lo } : null
  },

  render() {
    const p = this.pool
    p.clear()
    const { w: W } = screen()
    const st = getState()
    const pos = this.pos()
    const x = Math.round(W * MENU_MARGIN)
    const w = W - 2 * x
    let y = 56
    const row = (h) => {
      const top = y
      y += h + 12
      return top
    }

    p.add(label(W / 2, row(40) + 20, w, 40, 30, C.white, 'ROTA'))

    if (!st.route.length) {
      p.add(label(W / 2, row(60) + 30, w, 60, 22, C.grey, 'Nenhum waypoint.\nAdicione o destino.'))
    }

    st.route.forEach((wp, i) => {
      const top = row(78)
      const from = i === 0 ? pos : st.route[i - 1]
      let info = ''
      if (from) {
        const d = distNm(from.la, from.lo, wp.la, wp.lo)
        const b = refBearing(bearing(from.la, from.lo, wp.la, wp.lo), from.la, from.lo)
        info = '  ' + fmtDeg(b) + ' ' + fmtDist(d)
      }
      const active = i === st.act
      p.add(
        button(x, top, w - 86, 78, (active ? '> ' : '') + wp.id + info, () => {
          activate(st, i, this.pos())
          saveState()
          back()
        }, { size: 27, radius: 26, color: active ? C.magenta : C.white })
      )
      p.add(
        button(x + w - 78, top, 78, 78, 'X', () => {
          removeWpt(st, i, this.pos())
          saveState()
          this.render()
        }, { bg: C.btnWarn, size: 30 })
      )
    })

    const item = (text, fn, opts) => p.add(button(x, row(ITEM_H), w, ITEM_H, text, fn, Object.assign({ size: ITEM_SIZE, radius: 26 }, opts)))
    item('+ Adicionar ponto', () => push({ url: 'page/search/index', params: 'search' }), { color: C.green })
    item('Planos de voo', () => push({ url: 'page/plans/index' }), { color: C.cyan })
    item('Mais próximos', () => push({ url: 'page/search/index', params: 'near' }))
    item('EMERGÊNCIA', () => push({ url: 'page/search/index', params: 'emerg' }), { color: C.red })
    item('Mapa', () => push({ url: 'page/map/index' }))
    item('METAR / TAF', () => push({ url: 'page/wx/index' }))
    item('Alertas', () => push({ url: 'page/alerts/index' }))
    item('Registro de voo', () => push({ url: 'page/log/index' }))
    if (st.route.length) {
      item('Baixar WAC da rota', () => push({ url: 'page/map/index', params: 'download' }))
    }
    if (st.route.length > 1) {
      item('Inverter rota', () => {
        reverseRoute(st, this.pos())
        saveState()
        this.render()
      })
    }
    item('Rumos: ' + (st.mag ? 'MAGNÉTICOS' : 'VERDADEIROS'), () => {
      st.mag = !st.mag
      saveState()
      this.render()
    })
    item('Helipontos: ' + (st.heli ? 'MOSTRAR' : 'OCULTAR'), () => {
      st.heli = !st.heli
      saveState()
      this.render()
    })
    item('Fixos: ' + (st.fix ? 'MOSTRAR' : 'OCULTAR'), () => {
      st.fix = !st.fix
      saveState()
      this.render()
    })
    item('Mapa: ' + (st.north ? 'NORTE P/ CIMA' : 'PROA P/ CIMA'), () => {
      st.north = !st.north
      saveState()
      this.render()
    })
    item('Aerovias: ' + (st.awy ? 'MOSTRAR' : 'OCULTAR'), () => {
      st.awy = !st.awy
      saveState()
      this.render()
    })
    item('WAC: ' + (st.wac ? 'LIGADAS' : 'DESLIGADAS'), () => {
      st.wac = !st.wac
      saveState()
      this.render()
    })
    item('Apagar cartas', () => {
      clearTiles()
      this.render()
    }, { bg: C.btnWarn })
    if (st.route.length) {
      item('Limpar rota', () => {
        clearRoute(st)
        saveState()
        this.render()
      }, { bg: C.btnWarn })
    }
    item('Sobre', () => push({ url: 'page/about/index' }))
    // folga no fim para a última linha subir acima da curva da tela
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
  })
)
