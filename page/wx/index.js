// METAR e TAF, buscados pelo celular (precisa do relógio conectado ao app Zepp com Internet).

import { BasePage } from '@zeppos/zml/base-page'
import { align, createWidget, prop, text_style, widget } from '@zos/ui'

import { F_PUBLIC } from '../../lib/db.js'
import { getDb, getState, getTracker, screen } from '../../lib/platform.js'
import { C, label } from '../../lib/ui.js'

Page(
  BasePage({
    build() {
      const { w: W, h: H } = screen()
      const x = Math.round(W * 0.13)
      createWidget(widget.FILL_RECT, { x: 0, y: 0, w: W, h: H, color: C.bg })
      label(W / 2, 70, W - 2 * x, 36, 26, C.white, 'METAR / TAF')
      this.body = createWidget(widget.TEXT, {
        x,
        y: 100,
        w: W - 2 * x,
        h: 1400,
        text: 'Consultando...',
        text_size: 22,
        color: C.white,
        align_h: align.LEFT,
        align_v: align.TOP,
        text_style: text_style.WRAP,
      })
      this.load()
    },

    /** Waypoint ativo, destino e os dois aeródromos públicos mais próximos. */
    stations() {
      const st = getState()
      const tr = getTracker()
      const ids = []
      const add = (id) => {
        if (id && /^S[A-Z0-9]{3}$/.test(id) && ids.indexOf(id) < 0) ids.push(id)
      }
      if (st.route.length) {
        add(st.route[st.act].id)
        add(st.route[st.route.length - 1].id)
      }
      if (tr.la != null) {
        getDb().nearest(tr.la, tr.lo, 2, F_PUBLIC).forEach((a) => add(a.id))
      }
      return ids
    },

    show(text) {
      this.body.setProperty(prop.TEXT, text)
    },

    load() {
      const ids = this.stations()
      if (!ids.length) {
        this.show('Defina uma rota ou aguarde a posição GPS.')
        return
      }
      this.request({ method: 'wx', params: { ids } })
        .then((res) => {
          const text = res && res.text ? String(res.text).trim() : ''
          this.show(text || 'Sem METAR/TAF para ' + ids.join(', ') + '.')
        })
        .catch(() => {
          this.show('Sem conexão com o celular.\nAbra o app Zepp e verifique a Internet.')
        })
    },
  })
)
