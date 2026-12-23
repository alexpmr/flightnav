// Tela de abertura: mostra a marca por um instante e segue para o HSI.
// Enquanto ela aparece, a base de aeródromos já é carregada.

import { replace } from '@zos/router'
import { createWidget, event, widget } from '@zos/ui'

import { getDb, screen } from '../../lib/platform.js'
import { C, label } from '../../lib/ui.js'
import { VERSION } from '../../lib/version.js'

const SHOW_MS = 2200

Page({
  build() {
    const { w: W, h: H } = screen()
    const img = createWidget(widget.IMG, { x: 0, y: 0, w: W, h: H, src: 'splash.png' })
    label(W / 2, Math.round(H * 0.935), 120, 24, 16, C.grey, 'v' + VERSION)
    const go = () => {
      if (this.done) return
      this.done = true
      if (this.timer) clearTimeout(this.timer)
      replace({ url: 'page/hsi/index' })
    }
    img.addEventListener(event.CLICK_UP, go) // tocar pula a abertura
    this.timer = setTimeout(go, SHOW_MS)
    // aquece a base embutida para o HSI abrir sem pausa
    setTimeout(() => {
      try {
        getDb()
      } catch (e) {}
    }, 50)
  },

  onDestroy() {
    if (this.timer) clearTimeout(this.timer)
  },
})
