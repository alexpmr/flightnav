// Registro de voo: voo em andamento, totais e a lista dos voos gravados.

import { createWidget, widget } from '@zos/ui'

import { fmtDur, fmtWhen, totalHours } from '../../lib/flightlog.js'
import { clearLog, currentFlight, getLog, screen } from '../../lib/platform.js'
import { button, C, createPool, label } from '../../lib/ui.js'

Page({
  build() {
    this.pool = createPool()
    this.confirm = false
    this.render()
  },

  render() {
    const p = this.pool
    p.clear()
    const { w: W } = screen()
    const x = Math.round(W * 0.12)
    const w = W - 2 * x
    let y = 56
    const line = (h, size, color, text) => {
      p.add(label(W / 2, y + h / 2, w, h, size, color, text))
      y += h + 4
    }
    const list = getLog()
    const cur = currentFlight()

    line(40, 30, C.white, 'REGISTRO DE VOO')
    if (cur) {
      line(34, 24, C.green, 'EM VOO ' + fmtDur(Date.now() - cur.t0))
      line(26, 19, C.grey, (cur.from || '----') + '  ' + cur.dist.toFixed(0) + 'NM  máx ' + Math.round(cur.max) + 'KT')
    }
    line(30, 21, C.amber, list.length + (list.length === 1 ? ' voo  ' : ' voos  ') + fmtDur(totalHours(list) * 3600000))
    y += 6

    if (!list.length) {
      line(64, 20, C.grey, 'Nenhum voo gravado.\nO registro é automático.')
    }
    list.forEach((f) => {
      p.add(createWidget(widget.FILL_RECT, { x, y, w, h: 80, radius: 18, color: C.btn }))
      p.add(label(W / 2, y + 22, w, 30, 24, C.white, (f.from || '----') + ' > ' + (f.to || '----') + '  ' + fmtDur(f.t1 - f.t0)))
      p.add(label(W / 2, y + 56, w, 26, 18, C.grey, fmtWhen(f.t0) + '  ' + f.dist.toFixed(0) + 'NM  máx ' + f.max + 'KT'))
      y += 88
    })

    if (list.length) {
      y += 6
      p.add(
        button(x, y, w, 58, this.confirm ? 'Tocar de novo para apagar' : 'Apagar registro', () => {
          if (!this.confirm) {
            this.confirm = true
          } else {
            clearLog()
            this.confirm = false
          }
          this.render()
        }, { bg: C.btnWarn, size: 22 })
      )
      y += 66
    }
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
})
