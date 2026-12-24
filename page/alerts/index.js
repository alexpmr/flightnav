// Configuração dos alertas. Cada botão percorre os valores possíveis.

import { createWidget, widget } from '@zos/ui'

import { cycle, withDefaults } from '../../lib/alerts.js'
import { getState, saveState, screen } from '../../lib/platform.js'
import { button, C, createPool, label } from '../../lib/ui.js'

Page({
  build() {
    this.pool = createPool()
    this.render()
  },

  render() {
    const p = this.pool
    p.clear()
    const { w: W } = screen()
    const st = getState()
    st.al = withDefaults(st.al)
    const al = st.al
    const x = Math.round(W * 0.12)
    const w = W - 2 * x
    let y = 56
    const row = (h) => {
      const top = y
      y += h + 8
      return top
    }
    const off = (v, unit) => (v ? v + unit : 'DESLIGADO')
    const item = (title, value, on, hint, change) => {
      p.add(button(x, row(76), w, 76, title + ': ' + value, () => {
        change()
        saveState()
        this.render()
      }, { size: 26, radius: 26, color: on ? C.amber : C.grey }))
      p.add(label(W / 2, row(24) + 12, w, 24, 17, C.grey, hint))
    }

    p.add(label(W / 2, row(40) + 20, w, 40, 30, C.white, 'ALERTAS'))
    item('Tanque', off(al.fuel, ' min'), al.fuel > 0, 'trocar de tanque, a partir da decolagem', () => (al.fuel = cycle('fuel', al.fuel)))
    item('Waypoint', off(al.wpt, ' NM'), al.wpt > 0, 'ao chegar a esta distância', () => (al.wpt = cycle('wpt', al.wpt)))
    item('Fora da rota', off(al.xte, ' NM'), al.xte > 0, 'desvio lateral acima deste valor', () => (al.xte = cycle('xte', al.xte)))
    item('GPS perdido', al.gps ? 'LIGADO' : 'DESLIGADO', al.gps, 'sem posição por mais de 5 s', () => (al.gps = !al.gps))
    p.add(label(W / 2, row(60) + 30, w, 60, 17, C.grey, 'Vibram e aparecem no HSI e no mapa.\nToque no alerta para dispensar.'))
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 80, color: C.bg }))
  },
})
