// Pequenos auxiliares de interface compartilhados pelas páginas.

import { align, createWidget, deleteWidget, prop, text_style, widget } from '@zos/ui'

export const C = {
  bg: 0x000000,
  white: 0xffffff,
  grey: 0x9aa0a6,
  magenta: 0xff00ff,
  cyan: 0x00e5ff,
  green: 0x30d158,
  amber: 0xffb300,
  red: 0xff3b30,
  btn: 0x25405c,
  btnPress: 0x3d6288,
  btnWarn: 0x6b2424,
}

// Itens de menu: grandes, para acertar com o dedo em voo, mesmo rolando mais a tela.
export const ITEM_H = 86
export const ITEM_SIZE = 31
export const MENU_MARGIN = 0.07 // fração da largura da tela de cada lado

/** Texto centralizado em (cx, cy). */
export function label(cx, cy, w, h, size, color, text) {
  return createWidget(widget.TEXT, {
    x: Math.round(cx - w / 2),
    y: Math.round(cy - h / 2),
    w,
    h,
    text: text || '',
    text_size: size,
    color,
    align_h: align.CENTER_H,
    align_v: align.CENTER_V,
    text_style: text_style.NONE,
  })
}

export function setText(w, text) {
  w.setProperty(prop.TEXT, text)
}

export function button(x, y, w, h, text, onClick, opts) {
  const o = opts || {}
  return createWidget(widget.BUTTON, {
    x,
    y,
    w,
    h,
    text,
    text_size: o.size || 26,
    radius: o.radius == null ? Math.round(h / 2) : o.radius,
    color: o.color || C.white,
    normal_color: o.bg || C.btn,
    press_color: o.press || C.btnPress,
    click_func: onClick,
  })
}

/** Lista de widgets que pode ser apagada e redesenhada. */
export function createPool() {
  let items = []
  return {
    add(w) {
      items.push(w)
      return w
    },
    clear() {
      for (let i = 0; i < items.length; i++) deleteWidget(items[i])
      items = []
    },
  }
}
