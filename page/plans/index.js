// Planos de voo guardados: lista, criar a partir da rota atual ou do zero.

import { push } from '@zos/router'
import { createWidget, widget } from '@zos/ui'

import { fmtDist } from '../../lib/geo.js'
import { createPlan, MAX_PLANS, planDist } from '../../lib/plans.js'
import { getPlans, getState, savePlans, screen, unwinding } from '../../lib/platform.js'
import { button, C, createPool, label } from '../../lib/ui.js'

Page({
  build() {
    this.pool = createPool()
    if (unwinding()) return
    this.render()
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
    const x = Math.round(W * 0.14)
    const w = W - 2 * x
    let y = 56
    const row = (h) => {
      const top = y
      y += h + 10
      return top
    }

    p.add(label(W / 2, row(40) + 20, w, 40, 28, C.white, 'PLANOS DE VOO'))

    if (!plans.length) {
      p.add(label(W / 2, row(60) + 30, w, 60, 22, C.grey, 'Nenhum plano guardado.'))
    }
    plans.forEach((pl, i) => {
      const top = row(86)
      p.add(button(x, top, w, 56, pl.name, () => this.open(i), { size: 24, color: C.cyan }))
      const n = pl.pts.length
      const sub = n + (n === 1 ? ' ponto' : ' pontos') + (n > 1 ? ' - ' + fmtDist(planDist(pl)) : '')
      p.add(label(W / 2, top + 71, w, 26, 18, C.grey, sub))
    })

    const full = plans.length >= MAX_PLANS
    const item = (text, fn, opts) => p.add(button(x, row(60), w, 60, text, fn, opts))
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
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
})
