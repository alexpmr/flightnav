// Leitura da base de aeródromos embutida (assets/raw/apt.bin).
// O formato está descrito em tools/build_airports.py.

const HEAD = 16
const REC = 64

export const F_PUBLIC = 1
export const F_PAVED = 2
export const F_NIGHT = 4
export const F_VOR = 8
export const F_HELI = 16
export const F_ELEVATED = 32
export const F_FIX = 64
/** Tudo que não é local de pouso de avião. */
export const F_NOT_RUNWAY = F_VOR | F_HELI | F_FIX

export function createDb(buffer) {
  const dv = new DataView(buffer)
  const u8 = new Uint8Array(buffer)
  const magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3])
  if (magic !== 'FNAV') throw new Error('apt.bin inválido')
  const count = dv.getUint16(6, true)

  function str(off, len) {
    let end = off + len
    while (end > off && u8[end - 1] === 32) end--
    let s = ''
    for (let i = off; i < end; i++) s += String.fromCharCode(u8[i])
    return s
  }

  function ident(i) {
    return str(HEAD + i * REC, 6)
  }

  function lat(i) {
    return dv.getInt32(HEAD + i * REC + 6, true) / 1e6
  }

  function lon(i) {
    return dv.getInt32(HEAD + i * REC + 10, true) / 1e6
  }

  function flags(i) {
    return u8[HEAD + i * REC + 16]
  }

  function get(i) {
    const o = HEAD + i * REC
    if (u8[o + 16] & F_VOR) {
      // VOR: os campos de pista guardam frequência e declinação da estação
      const decl = u8[o + 17]
      return {
        i,
        id: str(o, 6),
        la: lat(i),
        lo: lon(i),
        el: dv.getInt16(o + 14, true),
        fl: u8[o + 16],
        freq: dv.getUint16(o + 18, true) / 100,
        dv: decl ? decl - 128 : null,
        uf: '',
        name: str(o + 22, 24),
        city: str(o + 46, 18),
      }
    }
    return {
      i,
      id: str(o, 6),
      la: lat(i),
      lo: lon(i),
      el: dv.getInt16(o + 14, true),
      fl: u8[o + 16],
      rwy: u8[o + 17],
      len: dv.getUint16(o + 18, true),
      uf: str(o + 20, 2),
      name: str(o + 22, 24),
      city: str(o + 46, 18),
    }
  }

  /** Busca binária pelo identificador exato; -1 se não existe. */
  function findIdent(id) {
    const q = String(id || '').toUpperCase().trim()
    let lo = 0
    let hi = count - 1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      const v = ident(mid)
      if (v === q) return mid
      if (v < q) lo = mid + 1
      else hi = mid - 1
    }
    return -1
  }

  function matchAt(off, len, q) {
    const n = q.length
    for (let s = off; s <= off + len - n; s++) {
      let k = 0
      while (k < n && u8[s + k] === q[k]) k++
      if (k === n) return s - off
    }
    return -1
  }

  /**
   * Busca por código (prefixo) ou por trecho do nome/município.
   * Códigos vêm primeiro; dentro de cada grupo, públicos na frente.
   */
  function search(text, max) {
    const t = String(text || '').toUpperCase().trim()
    if (!t) return []
    const q = []
    for (let i = 0; i < t.length; i++) q.push(t.charCodeAt(i) & 0x7f)
    const byId = []
    const byName = []
    for (let i = 0; i < count; i++) {
      const o = HEAD + i * REC
      if (matchAt(o, 6, q) === 0) byId.push(i)
      else if (q.length >= 3 && matchAt(o + 22, 42, q) >= 0) byName.push(i)
    }
    // aeródromos públicos e VORs na frente; helipontos e fixos por último
    const top = (i) => (flags(i) & (F_PUBLIC | F_VOR) ? 0 : flags(i) & (F_HELI | F_FIX) ? 2 : 1)
    const order = (a, b) => top(a) - top(b)
    byId.sort(order)
    byName.sort(order)
    return byId.concat(byName).slice(0, max || 20).map(get)
  }

  /**
   * Os `max` mais próximos de um ponto. `mask` exige flags (ex.: F_PUBLIC);
   * `exclude` descarta quem tiver alguma delas (ex.: F_VOR).
   */
  function nearest(la, lo, max, mask, exclude) {
    const n = max || 15
    const cosl = Math.cos((la * Math.PI) / 180)
    const best = [] // [d2, i] em ordem crescente
    for (let i = 0; i < count; i++) {
      if (mask && (flags(i) & mask) !== mask) continue
      if (exclude && flags(i) & exclude) continue
      const dy = lat(i) - la
      const dx = (lon(i) - lo) * cosl
      const d2 = dx * dx + dy * dy
      if (best.length === n && d2 >= best[n - 1][0]) continue
      let k = best.length
      while (k > 0 && best[k - 1][0] > d2) k--
      best.splice(k, 0, [d2, i])
      if (best.length > n) best.pop()
    }
    return best.map((b) => get(b[1]))
  }

  /**
   * Pontos dentro de um retângulo, até `max`: aeródromos públicos e VORs, depois os
   * privados e por fim helipontos e fixos. `exclude` descarta quem tiver alguma das flags.
   */
  function inBox(laMin, laMax, loMin, loMax, max, exclude) {
    const pubs = []
    const priv = []
    const heli = []
    const fix = []
    for (let i = 0; i < count; i++) {
      if (exclude && flags(i) & exclude) continue
      const a = lat(i)
      if (a < laMin || a > laMax) continue
      const b = lon(i)
      if (b < loMin || b > loMax) continue
      if (flags(i) & (F_PUBLIC | F_VOR)) pubs.push(i)
      else if (flags(i) & F_HELI) heli.push(i)
      else if (flags(i) & F_FIX) fix.push(i)
      else priv.push(i)
    }
    // helipontos e fixos alternados, para um não tirar o lugar do outro quando há corte
    const rest = []
    for (let k = 0; k < heli.length || k < fix.length; k++) {
      if (k < heli.length) rest.push(heli[k])
      if (k < fix.length) rest.push(fix[k])
    }
    return pubs.concat(priv, rest).slice(0, max || 30).map(get)
  }

  return {
    count,
    stamp: str(8, 8),
    get,
    findIdent,
    search,
    nearest,
    inBox,
  }
}
