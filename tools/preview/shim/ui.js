// Imitação mínima de @zos/ui para desenhar as páginas num <canvas> do navegador.
// Serve só para conferir layout fora do relógio; não substitui o simulador oficial.

export const widget = { FILL_RECT: 'rect', IMG: 'img', TEXT: 'text', BUTTON: 'button', CANVAS: 'canvas' }
export const prop = { MORE: 'more', TEXT: 'text', VISIBLE: 'visible' }
export const align = { LEFT: 'left', CENTER_H: 'center', RIGHT: 'right', TOP: 'top', CENTER_V: 'middle', BOTTOM: 'bottom' }
export const text_style = { NONE: 0, WRAP: 1 }
export const event = { CLICK_UP: 'click', CLICK_DOWN: 'down', MOVE: 'move' }
export const inputType = { CHAR: 1, NUM: 2 }

const widgets = []
const hex = (c) => '#' + ('000000' + ((c || 0) & 0xffffff).toString(16)).slice(-6)
const FONT = 'px "DejaVu Sans", "Liberation Sans", sans-serif'

function makeCanvasOps(w) {
  const cv = document.createElement('canvas')
  cv.width = w.p.w
  cv.height = w.p.h
  const g = cv.getContext('2d')
  let paint = { color: 0xffffff, line_width: 1 }
  w.cv = cv
  Object.assign(w, {
    setPaint(p) { paint = p },
    clear(r) { g.clearRect(r.x, r.y, r.w, r.h) },
    drawRect(r) { g.fillStyle = hex(r.color); g.fillRect(r.x1, r.y1, r.x2 - r.x1, r.y2 - r.y1) },
    drawLine(l) {
      g.strokeStyle = hex(l.color == null ? paint.color : l.color)
      g.lineWidth = paint.line_width
      g.beginPath(); g.moveTo(l.x1, l.y1); g.lineTo(l.x2, l.y2); g.stroke()
    },
    drawCircle(c) { g.fillStyle = hex(c.color); g.beginPath(); g.arc(c.center_x, c.center_y, c.radius, 0, 7); g.fill() },
    drawPoly(p) {
      g.fillStyle = hex(p.color)
      g.beginPath()
      p.data_array.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))
      g.closePath(); g.fill()
    },
    drawText(t) {
      g.fillStyle = hex(t.color == null ? 0xffffff : t.color)
      g.font = t.text_size + FONT
      g.textBaseline = 'top'
      g.fillText(t.text, t.x, t.y)
    },
    drawImage(i) {
      const im = window.__IMAGES[i.image]
      if (im) g.drawImage(im, i.x, i.y, i.w, i.h)
    },
  })
}

export function createWidget(type, p) {
  const w = {
    type,
    p: Object.assign({}, p),
    visible: true,
    handlers: {},
    setProperty(k, v) {
      if (k === prop.MORE) Object.assign(w.p, v)
      else if (k === prop.TEXT) w.p.text = v
      else if (k === prop.VISIBLE) w.visible = v
    },
    addEventListener(ev, fn) { w.handlers[ev] = fn },
  }
  if (type === widget.CANVAS) makeCanvasOps(w)
  widgets.push(w)
  return w
}

export function deleteWidget(w) {
  const i = widgets.indexOf(w)
  if (i >= 0) widgets.splice(i, 1)
}

export function createKeyboard(o) {
  setTimeout(() => o.onComplete(null, { data: window.__KEYBOARD_TEXT || '' }), 0)
}
export function deleteKeyboard() {}

function roundRect(g, x, y, w, h, r) {
  r = Math.min(r || 0, w / 2, h / 2)
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

function drawText(g, p, x, y, w, h, color) {
  g.fillStyle = hex(color)
  g.font = p.text_size + FONT
  g.textBaseline = 'middle'
  const lh = Math.round(p.text_size * 1.25)
  let lines = []
  String(p.text == null ? '' : p.text).split('\n').forEach((raw) => {
    if (p.text_style !== text_style.WRAP) return lines.push(raw)
    let cur = ''
    raw.split(' ').forEach((word) => {
      const t = cur ? cur + ' ' + word : word
      if (g.measureText(t).width > w && cur) { lines.push(cur); cur = word } else cur = t
    })
    lines.push(cur)
  })
  const ah = p.align_h || align.CENTER_H
  const total = lines.length * lh
  let ty = p.align_v === align.TOP ? y + lh / 2 : y + h / 2 - total / 2 + lh / 2
  lines.forEach((ln) => {
    const tw = g.measureText(ln).width
    const tx = ah === align.LEFT ? x : ah === align.RIGHT ? x + w - tw : x + w / 2 - tw / 2
    g.fillText(ln, tx, ty)
    ty += lh
  })
}

/** Redesenha todos os widgets. `scroll` simula a rolagem vertical da página. */
export function __render(g, W, H, scroll) {
  g.save()
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  g.beginPath(); g.arc(W / 2, H / 2, W / 2, 0, 7); g.clip()
  g.translate(0, -(scroll || 0))
  widgets.forEach((w) => {
    if (!w.visible) return
    const p = w.p
    if (w.type === widget.FILL_RECT) {
      g.fillStyle = hex(p.color); roundRect(g, p.x, p.y, p.w, p.h, p.radius); g.fill()
    } else if (w.type === widget.IMG) {
      const im = window.__IMAGES[p.src]
      if (!im) return
      g.save()
      if (p.w && p.h) { g.beginPath(); g.rect(p.x, p.y, p.w, p.h); g.clip() }
      if (p.angle) {
        g.translate(p.x + p.center_x, p.y + p.center_y)
        g.rotate((p.angle * Math.PI) / 180)
        g.translate(-(p.x + p.center_x), -(p.y + p.center_y))
      }
      g.drawImage(im, p.x + (p.pos_x || 0), p.y + (p.pos_y || 0))
      g.restore()
    } else if (w.type === widget.TEXT) {
      drawText(g, p, p.x, p.y, p.w, p.h, p.color)
    } else if (w.type === widget.BUTTON) {
      g.fillStyle = hex(p.normal_color); roundRect(g, p.x, p.y, p.w, p.h, p.radius); g.fill()
      drawText(g, p, p.x, p.y, p.w, p.h, p.color)
    } else if (w.type === widget.CANVAS) {
      g.drawImage(w.cv, p.x, p.y)
    }
  })
  g.restore()
}

/** Dispara o clique do widget que contém o texto dado (botões e textos). */
export function __click(text) {
  const w = widgets.find((x) => x.p.text && String(x.p.text).indexOf(text) >= 0 && (x.p.click_func || x.handlers.click))
  if (!w) return false
  ;(w.p.click_func || w.handlers.click)()
  return true
}

/** Simula um arrasto do dedo sobre o widget CANVAS. */
export function __drag(x0, y0, x1, y1) {
  const w = widgets.find((x) => x.type === widget.CANVAS && x.handlers.down)
  if (!w) return false
  w.handlers.down({ x: x0, y: y0 })
  w.handlers.move({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 })
  w.handlers.move({ x: x1, y: y1 })
  w.handlers.click({ x: x1, y: y1 })
  return true
}
