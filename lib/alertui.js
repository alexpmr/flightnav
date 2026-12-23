// Faixa de alerta sobre o HSI e o mapa, com vibração.

import { Vibrator, VIBRATOR_SCENE_STRONG_REMINDER } from '@zos/sensor'
import { align, createWidget, event, prop, text_style, widget } from '@zos/ui'

import { createRuntime, dismiss, evaluate, present } from './alerts.js'

function runtime() {
  const g = getApp()._options.globalData
  if (!g.alerts) g.alerts = createRuntime()
  return g.alerts
}

const BUZZ_MS = 700 // cada aviso vibra por este tempo e para, aconteça o que acontecer

let vibrator = null
let buzzTimer = null
function stopBuzz() {
  if (buzzTimer) clearTimeout(buzzTimer)
  buzzTimer = null
  try {
    if (vibrator) vibrator.stop()
  } catch (e) {}
}
function buzz() {
  try {
    if (!vibrator) vibrator = new Vibrator()
    stopBuzz()
    vibrator.start({ mode: VIBRATOR_SCENE_STRONG_REMINDER })
    // alguns relógios mantêm a vibração até mandarem parar: paramos sempre
    buzzTimer = setTimeout(stopBuzz, BUZZ_MS)
  } catch (e) {
    console.log('vibração: ' + e)
  }
}

/** Cria a faixa (escondida). Deve ser criada por último, para ficar por cima. */
export function createAlertBanner(W, H) {
  const w = Math.round(W * 0.84)
  const h = Math.round(H * 0.145)
  const x = Math.round((W - w) / 2)
  const y = Math.round(H * 0.4)
  const box = createWidget(widget.FILL_RECT, { x, y, w, h, radius: Math.round(h / 4), color: 0xffb300 })
  const text = createWidget(widget.TEXT, {
    x, y, w, h,
    text: '',
    text_size: Math.round(W * 0.062),
    color: 0x000000,
    align_h: align.CENTER_H,
    align_v: align.CENTER_V,
    text_style: text_style.NONE,
  })
  let shown = null
  const sync = () => {
    const a = runtime().active
    const t = a ? a.text : null
    if (t === shown) return
    shown = t
    box.setProperty(prop.VISIBLE, !!a)
    text.setProperty(prop.VISIBLE, !!a)
    if (a) text.setProperty(prop.TEXT, a.text)
  }
  const tap = () => {
    dismiss(runtime())
    stopBuzz()
    sync()
  }
  box.addEventListener(event.CLICK_UP, tap)
  text.addEventListener(event.CLICK_UP, tap)
  box.setProperty(prop.VISIBLE, false)
  text.setProperty(prop.VISIBLE, false)

  return {
    /** Chamar a cada segundo. `cfg` são os limites escolhidos pelo piloto. */
    update(cfg, inp) {
      const rt = runtime()
      const r = present(rt, evaluate(cfg, rt, inp), inp.now)
      if (r.buzz) buzz()
      sync()
    },
    /** Chamar ao sair da página: garante que nada fique vibrando. */
    stop() {
      stopBuzz()
    },
  }
}
