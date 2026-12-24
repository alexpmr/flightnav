// Um plano de voo: abrir (do início ou de onde estou), editar os pontos,
// renomear, inverter e apagar.

import { back, push } from '@zos/router'
import { createKeyboard, createWidget, deleteKeyboard, inputType, widget } from '@zos/ui'

import { bearing, distNm, fmtDeg, fmtDist } from '../../lib/geo.js'
import { deletePlan, MAX_PTS, movePointUp, openPlan, planDist, removePoint, renamePlan, reversePlan } from '../../lib/plans.js'
import { getPlans, getState, getTracker, goHome, refBearing, savePlans, saveState, screen, unwinding } from '../../lib/platform.js'
import { button, C, createPool, ITEM_H, ITEM_SIZE, label, MENU_MARGIN } from '../../lib/ui.js'

Page({
  onInit(params) {
    this.index = parseInt(params, 10) || 0
    this.confirmDelete = false
  },

  build() {
    this.pool = createPool()
    if (unwinding()) return
    this.render()
  },

  // a busca volta para cá depois de acrescentar um ponto
  onResume() {
    if (unwinding()) return
    this.render()
  },

  plan() {
    return getPlans()[this.index]
  },

  pos() {
    const tr = getTracker()
    return tr.la != null ? { la: tr.la, lo: tr.lo } : null
  },

  load(mode) {
    openPlan(getState(), this.plan(), this.pos(), mode)
    saveState()
    goHome() // de volta ao HSI, já navegando o plano
  },

  rename() {
    const pl = this.plan()
    createKeyboard({
      inputType: inputType.CHAR,
      text: pl.auto ? '' : pl.name,
      onComplete: (_, result) => {
        renamePlan(pl, (result && result.data) || '')
        savePlans()
        deleteKeyboard()
        this.render()
      },
      onCancel: () => {
        deleteKeyboard()
      },
    })
  },

  render() {
    const p = this.pool
    p.clear()
    const { w: W } = screen()
    const pl = this.plan()
    const x = Math.round(W * MENU_MARGIN)
    const w = W - 2 * x
    let y = 52
    const row = (h) => {
      const top = y
      y += h + 12
      return top
    }
    if (!pl) {
      p.add(label(W / 2, row(60) + 30, w, 60, 22, C.grey, 'Plano não encontrado.'))
      return
    }
    const save = () => {
      savePlans()
      this.confirmDelete = false
      this.render()
    }
    const item = (text, fn, opts) => p.add(button(x, row(ITEM_H), w, ITEM_H, text, fn, Object.assign({ size: ITEM_SIZE, radius: 26 }, opts)))

    p.add(label(W / 2, row(36) + 18, w, 36, 26, C.cyan, pl.name))
    const n = pl.pts.length
    p.add(label(W / 2, row(24) + 12, w, 24, 18, C.grey, n > 1 ? fmtDist(planDist(pl)) + ' no total' : 'Adicione os pontos'))

    // abrir: a pergunta de onde começar
    if (n) {
      p.add(label(W / 2, row(26) + 13, w, 26, 20, C.white, 'Abrir este plano:'))
      item('Do início', () => this.load('start'), { color: C.magenta })
      if (n > 1) {
        const here = this.pos()
        item(here ? 'De onde estou' : 'De onde estou (sem GPS)', () => this.load('here'), { color: C.magenta })
      }
    }

    // pontos: toque na seta para subir, no X para tirar
    const mag = (t, la, lo) => refBearing(t, la, lo)
    pl.pts.forEach((wp, i) => {
      const top = row(76)
      let info = ''
      if (i > 0) {
        const a = pl.pts[i - 1]
        info = '  ' + fmtDeg(mag(bearing(a.la, a.lo, wp.la, wp.lo), a.la, a.lo)) + ' ' + fmtDist(distNm(a.la, a.lo, wp.la, wp.lo))
      }
      p.add(label(x + (w - 156) / 2, top + 38, w - 156, 76, 23, C.white, i + 1 + ' ' + wp.id + info))
      if (i > 0) p.add(button(x + w - 150, top, 72, 76, '^', () => (movePointUp(pl, i), save()), { size: 32 }))
      p.add(button(x + w - 72, top, 72, 76, 'X', () => (removePoint(pl, i), save()), { bg: C.btnWarn, size: 30 }))
    })

    if (n < MAX_PTS) {
      item('+ Adicionar ponto', () => push({ url: 'page/search/index', params: 'plan:' + this.index }), { color: C.green })
    }
    if (n > 1) item('Inverter', () => (reversePlan(pl), save()))
    item('Renomear', () => this.rename())
    item(this.confirmDelete ? 'Confirmar: apagar' : 'Apagar plano', () => {
      if (!this.confirmDelete) {
        this.confirmDelete = true
        this.render()
        return
      }
      deletePlan(getPlans(), this.index)
      savePlans()
      back()
    }, { bg: C.btnWarn })
    p.add(createWidget(widget.FILL_RECT, { x: 0, y: y, w: W, h: 90, color: C.bg }))
  },
})
