// Busca de aeródromos por código/nome/município, lista dos mais próximos, ou
// lista de emergência ('emerg'): mais próximos com Direct-to imediato.

import { back } from '@zos/router'
import { createKeyboard, createWidget, deleteKeyboard, inputType, widget } from '@zos/ui'

import { F_ELEVATED, F_FIX, F_HELI, F_PAVED, F_PUBLIC, F_VOR } from '../../lib/db.js'
import { bearing, distNm, fmtDeg, fmtDist } from '../../lib/geo.js'
import { addWpt, directTo } from '../../lib/nav.js'
import { addPoint } from '../../lib/plans.js'
import { getDb, getPlans, getState, getTracker, refBearing, savePlans, saveState, screen } from '../../lib/platform.js'
import { button, C, createPool, label } from '../../lib/ui.js'

const MAX = 15

Page({
  onInit(params) {
    this.emerg = params === 'emerg'
    // 'plan:<n>': o ponto escolhido vai para o plano guardado n, não para a rota
    const m = /^plan:(\d+)$/.exec(String(params || ''))
    this.planIndex = m ? parseInt(m[1], 10) : -1
    this.mode = params === 'near' || this.emerg ? 'near' : 'search'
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
      // só locais de pouso: VORs e fixos ficam de fora; helipontos conforme a opção do menu
      // (na emergência só pistas, que servem a avião e a helicóptero)
      const noHeli = this.emerg || !getState().heli
      return db.nearest(pos.la, pos.lo, MAX, this.onlyPublic ? F_PUBLIC : 0, F_VOR | F_FIX | (noHeli ? F_HELI : 0))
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

    const title = this.emerg ? 'EMERGÊNCIA' : this.mode === 'near' ? 'MAIS PRÓXIMOS' : this.planIndex >= 0 ? 'ADICIONAR AO PLANO' : 'BUSCAR'
    p.add(label(W / 2, row(36) + 18, w, 36, 26, this.emerg ? C.red : C.white, title))
    if (this.emerg) p.add(label(W / 2, row(26) + 13, w, 26, 18, C.grey, 'Toque para ir direto'))
    else p.add(
      button(x, row(72), w, 72, this.query ? 'Busca: ' + this.query : 'Digitar código ou nome', () => this.openKeyboard(), {
        color: C.green,
        size: 24,
      })
    )
    if (this.mode === 'near') {
      p.add(
        button(x, row(66), w, 66, this.onlyPublic ? 'Só públicos' : 'Públicos e privados', () => {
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
        const top = row(104)
        let info = a.uf
        if (pos) {
          const d = distNm(pos.la, pos.lo, a.la, a.lo)
          const b = refBearing(bearing(pos.la, pos.lo, a.la, a.lo), pos.la, pos.lo)
          info = (fmtDeg(b) + ' ' + fmtDist(d) + ' ' + a.uf).trim()
        }
        const pub = (a.fl & F_PUBLIC) !== 0
        const vor = (a.fl & F_VOR) !== 0
        const heli = (a.fl & F_HELI) !== 0
        const fix = (a.fl & F_FIX) !== 0
        p.add(
          button(x, top, w, 74, (vor ? 'VOR ' : heli ? 'H ' : fix ? 'FIXO ' : '') + a.id + '  ' + info, () => {
            const st = getState()
            const plan = this.planIndex >= 0 ? getPlans()[this.planIndex] : null
            if (plan) {
              addPoint(plan, a)
              savePlans()
            } else {
              if (this.emerg) directTo(st, a, this.pos())
              else addWpt(st, a, this.pos())
              saveState()
            }
            back()
          }, { size: 24, color: vor ? C.green : heli ? C.amber : fix ? C.grey : pub ? C.cyan : C.white })
        )
        // na emergência importa a pista: comprimento e piso
        const rwy = this.emerg && a.len ? a.len + 'm ' + (a.fl & F_PAVED ? 'PAV' : 'NAO PAV') + ' - ' : ''
        const kind = heli ? (a.fl & F_ELEVATED ? 'ELEVADO - ' : 'HELIPONTO - ') : ''
        const sub = fix ? 'Fixo de rota' : rwy + kind + (vor ? a.freq.toFixed(2) + ' MHz - ' + a.name : (pub ? a.city + ' - ' : '') + a.name)
        p.add(label(W / 2, top + 88, w, 26, 19, C.grey, sub.slice(0, 30)))
      })
    }
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
})
