// Imitações dos demais módulos @zos/* usados pelo app.
const sim = () => window.__SIM

// @zos/device
export function getDeviceInfo() { return { width: sim().w, height: sim().w } }
// @zos/display
export function setPageBrightTime() {}
export function pauseDropWristScreenOff() {}
export function pausePalmScreenOff() {}
// @zos/fs
export const O_RDONLY = 0
export function statAssetsSync({ path }) { return { size: window.__FILES[path].byteLength } }
export function openAssetsSync({ path }) { return path }
export function readSync({ fd, buffer }) { new Uint8Array(buffer).set(new Uint8Array(window.__FILES[fd])) }
export function closeSync() {}
// @zos/sensor: posição simulada, andando em linha reta a partir de um ponto
export class Geolocation {
  start() {}
  stop() {}
  getStatus() { return sim().gps ? 'A' : 'V' }
  pos() {
    const s = sim()
    const t = (Date.now() - s.t0) / 3600000
    const d = (s.gs * t) / 60
    const a = (s.trk * Math.PI) / 180
    return { la: s.la + d * Math.cos(a), lo: s.lo + (d * Math.sin(a)) / Math.cos((s.la * Math.PI) / 180) }
  }
  getLatitude(o) { const v = this.pos().la; return o ? { direction: v < 0 ? 'S' : 'N' } : v }
  getLongitude(o) { const v = this.pos().lo; return o ? { direction: v < 0 ? 'W' : 'E' } : v }
}
export class Compass {
  start() {}
  stop() {}
  getStatus() { return true }
  getDirectionAngle() { return sim().compass }
}
export const VIBRATOR_SCENE_STRONG_REMINDER = 1
export class Vibrator {
  stop() {}
  start() { window.__BUZZ = (window.__BUZZ || 0) + 1 }
}
// @zos/storage
export class LocalStorage {
  getItem(k) { return window.__STORE[k] }
  setItem(k, v) { window.__STORE[k] = v }
}
// @zos/router
export function push(o) { window.__NAV.push(o) }
export function replace(o) { window.__NAV.push({ replace: o }) }
export function back() { window.__NAV.push({ back: true }) }
// @zos/interaction
export const KEY_UP = 1, KEY_DOWN = 2, KEY_SELECT = 3, KEY_EVENT_CLICK = 1
export function onKey(o) { window.__KEY = o.callback }
export function onGesture(o) { window.__GESTURE = o.callback }
// @zeppos/zml/base-page: sem celular, toda requisição devolve o que o cenário definir
export function BasePage(o) {
  o.request = (req) => {
    window.__REQUESTS.push(req)
    const r = window.__RESPONSES[req.method]
    return r === undefined ? Promise.reject(new Error('offline')) : Promise.resolve(r)
  }
  return o
}
