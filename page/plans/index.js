// Planos de voo guardados: lista, criar a partir da rota atual ou do zero.

import { BasePage } from '@zeppos/zml/base-page'
import { push } from '@zos/router'
import { createWidget, widget } from '@zos/ui'

import { fmtDist } from '../../lib/geo.js'
import { createPlan, MAX_PLANS, planDist } from '../../lib/plans.js'
import { getPlans, getState, savePlans, screen, syncPhone, unwinding } from '../../lib/platform.js'
import { button, C, createPool, ITEM_H, ITEM_SIZE, label, MENU_MARGIN } from '../../lib/ui.js'

Page(
  BasePage({
  build() {
    this.pool = createPool()
    if (unwinding()) return
    this.render()
    this.sync(false)
  },

  // Troca os planos com o celular (app Zepp); vale o lado editado por último.
  sync(force) {
    if (force) {
      this.note = 'Sincronizando...'
      this.render()
    }
    syncPhone(this, force).then((r) => {
      if (this.gone || !r || r.skipped) return
      if (!r.ok) this.note = force ? 'Celular fora de alcance.' : ''
      else if (r.missing && r.missing.length) this.note = 'Não achei: ' + r.missing.slice(0, 4).join(' ')
      else this.note = force || r.changed ? 'Sincronizado com o celular.' : ''
      if (force || r.changed || this.note) this.render()
    })
  },

  onCall(data) {
    if (data && data.method === 'sync.poke') this.sync(true)
  },

  onDestroy() {
    this.gone = true
  },

  // volta para cá depois de editar ou apagar um plano
  onResume() {
    if (unwinding()) return
    this.render()
  },

  open(i) {
    push({ url: 'page/plan/index', params: String(i) })
  },

  render() {
    const p = this.pool
    p.clear()
    const { w: W } = screen()
    const plans = getPlans()
    const st = getState()
    const x = Math.round(W * MENU_MARGIN)
    const w = W - 2 * x
    let y = 56
    const row = (h) => {
      const top = y
      y += h + 12
      return top
    }

    p.add(label(W / 2, row(40) + 20, w, 40, 28, C.white, 'PLANOS DE VOO'))

    if (!plans.length) {
      p.add(label(W / 2, row(60) + 30, w, 60, 22, C.grey, 'Nenhum plano guardado.'))
    }
    plans.forEach((pl, i) => {
      const top = row(108)
      p.add(button(x, top, w, 76, pl.name, () => this.open(i), { size: 30, radius: 26, color: C.cyan }))
      const n = pl.pts.length
      const sub = n + (n === 1 ? ' ponto' : ' pontos') + (n > 1 ? ' - ' + fmtDist(planDist(pl)) : '')
      p.add(label(W / 2, top + 92, w, 28, 20, C.grey, sub))
    })

    const full = plans.length >= MAX_PLANS
    const item = (text, fn, opts) => p.add(button(x, row(ITEM_H), w, ITEM_H, text, fn, Object.assign({ size: ITEM_SIZE, radius: 26 }, opts)))
    if (full) {
      p.add(label(W / 2, row(50) + 25, w, 50, 20, C.amber, 'Limite de ' + MAX_PLANS + ' planos.'))
    } else {
      if (st.route.length) {
        item('+ Guardar rota atual', () => {
          const i = createPlan(plans, st.route)
          savePlans()
          this.open(i)
        }, { color: C.green })
      }
      item('+ Plano novo', () => {
        const i = createPlan(plans, [])
        savePlans()
        this.open(i)
      }, { color: C.green })
    }
    item('Sincronizar celular', () => this.sync(true))
    if (this.note) p.add(label(W / 2, row(50) + 25, w, 50, 19, C.amber, this.note))
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
  })
)
