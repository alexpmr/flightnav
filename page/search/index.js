// Busca de aeródromos por código/nome/município, ou lista dos mais próximos.

import { back } from '@zos/router'
import { createKeyboard, createWidget, deleteKeyboard, inputType, widget } from '@zos/ui'

import { F_ELEVATED, F_HELI, F_PUBLIC } from '../../lib/db.js'
import { bearing, distNm, fmtDeg, fmtDist } from '../../lib/geo.js'
import { addWpt } from '../../lib/nav.js'
import { getDb, getState, getTracker, refBearing, saveState, screen } from '../../lib/platform.js'
import { button, C, createPool, label } from '../../lib/ui.js'

const MAX = 15

Page({
  onInit(params) {
    this.mode = params === 'near' ? 'near' : 'search'
    this.query = ''
    this.onlyPublic = false
  },

  build() {
    this.pool = createPool()
    this.render()
    if (this.mode === 'search') this.openKeyboard()
  },

  pos() {
    const tr = getTracker()
    return tr.la != null ? { la: tr.la, lo: tr.lo } : null
  },

  openKeyboard() {
    createKeyboard({
      inputType: inputType.CHAR,
      text: this.query,
      onComplete: (_, result) => {
        this.query = String((result && result.data) || '').trim()
        deleteKeyboard()
        this.mode = 'search'
        this.render()
      },
      onCancel: () => {
        deleteKeyboard()
      },
    })
  },

  results() {
    const db = getDb()
    const pos = this.pos()
    if (this.mode === 'near') {
      if (!pos) return null
      // helipontos entram na lista conforme a opção do menu; a busca por texto sempre os inclui
      return db.nearest(pos.la, pos.lo, MAX, this.onlyPublic ? F_PUBLIC : 0, getState().heli ? 0 : F_HELI)
    }
    return db.search(this.query, MAX)
  },

  render() {
    const p = this.pool
    p.clear()
    const { w: W } = screen()
    const pos = this.pos()
    const x = Math.round(W * 0.12)
    const w = W - 2 * x
    let y = 52
    const row = (h) => {
      const top = y
      y += h + 10
      return top
    }

    p.add(label(W / 2, row(36) + 18, w, 36, 26, C.white, this.mode === 'near' ? 'MAIS PRÓXIMOS' : 'BUSCAR'))
    p.add(
      button(x, row(56), w, 56, this.query ? 'Busca: ' + this.query : 'Digitar código ou nome', () => this.openKeyboard(), {
        color: C.green,
        size: 24,
      })
    )
    if (this.mode === 'near') {
      p.add(
        button(x, row(52), w, 52, this.onlyPublic ? 'Só públicos' : 'Públicos e privados', () => {
          this.onlyPublic = !this.onlyPublic
          this.render()
        }, { size: 22 })
      )
    }

    const list = this.results()
    if (list === null) {
      p.add(label(W / 2, row(70) + 35, w, 70, 22, C.amber, 'Sem posição GPS.\nAbra o HSI e aguarde.'))
    } else if (!list.length) {
      const msg = this.mode === 'search' && !this.query ? 'Digite para buscar.' : 'Nada encontrado.'
      p.add(label(W / 2, row(50) + 25, w, 50, 22, C.grey, msg))
    } else {
      list.forEach((a) => {
        const top = row(86)
        let info = a.uf
        if (pos) {
          const d = distNm(pos.la, pos.lo, a.la, a.lo)
          const b = refBearing(bearing(pos.la, pos.lo, a.la, a.lo), pos.la, pos.lo)
          info = fmtDeg(b) + ' ' + fmtDist(d) + ' ' + a.uf
        }
        const pub = (a.fl & F_PUBLIC) !== 0
        const heli = (a.fl & F_HELI) !== 0
        p.add(
          button(x, top, w, 56, (heli ? 'H ' : '') + a.id + '  ' + info, () => {
            const st = getState()
            addWpt(st, a, this.pos())
            saveState()
            back()
          }, { size: 24, color: pub ? C.cyan : heli ? C.amber : C.white })
        )
        const kind = heli ? (a.fl & F_ELEVATED ? 'ELEVADO - ' : 'HELIPONTO - ') : ''
        const sub = kind + (pub ? a.city + ' - ' : '') + a.name
        p.add(label(W / 2, top + 71, w, 26, 18, C.grey, sub.slice(0, 32)))
      })
    }
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
})
