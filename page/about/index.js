// Sobre: versão do app e o que há na base embutida, com as datas das fontes.

import { createWidget, widget } from '@zos/ui'

import { AWY_INFO } from '../../lib/awyinfo.js'
import { DB_INFO } from '../../lib/dbinfo.js'
import { screen } from '../../lib/platform.js'
import { C, createPool, label } from '../../lib/ui.js'
import { VERSION } from '../../lib/version.js'

function date(iso) {
  const p = String(iso).split('-')
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso
}

function num(n) {
  const s = String(n)
  return s.length > 3 ? s.slice(0, -3) + '.' + s.slice(-3) : s
}

Page({
  build() {
    const p = createPool()
    const { w: W } = screen()
    const x = Math.round(W * 0.12)
    const w = W - 2 * x
    let y = 50
    const line = (text, size, color, h) => {
      p.add(label(W / 2, y + (h || 30) / 2, w, h || 30, size, color, text))
      y += (h || 30) + 6
    }

    line('PT2VHF', 34, C.white, 42)
    line('FLIGHT NAV', 22, C.cyan, 28)
    line('versão ' + VERSION, 18, C.grey, 24)
    y += 10
    line('BASE EMBUTIDA', 20, C.magenta, 28)
    line(num(DB_INFO.aerodromos) + ' aeródromos', 24, C.white)
    line('(' + num(DB_INFO.publicos) + ' públicos)', 18, C.grey, 24)
    line(num(DB_INFO.helipontos) + ' helipontos', 24, C.white)
    line(num(DB_INFO.vors) + ' VORs', 24, C.white)
    line(num(DB_INFO.fixos) + ' fixos de rota', 24, C.white)
    line(AWY_INFO.aerovias + ' aerovias de baixa', 24, C.white)
    line('(' + num(AWY_INFO.trechos) + ' trechos)', 18, C.grey, 24)
    y += 10
    line('ATUALIZAÇÃO DOS DADOS', 20, C.magenta, 28)
    line('DECEA: ' + date(DB_INFO.deceaEmenda), 24, C.white)
    line('emenda dos VORs, fixos e pistas', 18, C.grey, 24)
    line('baixados em ' + date(DB_INFO.deceaBaixado), 18, C.grey, 24)
    line('Aerovias: ' + date(AWY_INFO.emenda), 24, C.white)
    line('emenda do DECEA', 18, C.grey, 24)
    line('ANAC: ' + date(DB_INFO.anac), 24, C.white)
    line('aeródromos e helipontos', 18, C.grey, 24)
    y += 10
    line('Auxílio à navegação VFR.', 18, C.amber, 24)
    line('Confira sempre as publicações', 18, C.amber, 24)
    line('oficiais em vigor.', 18, C.amber, 24)
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
})
