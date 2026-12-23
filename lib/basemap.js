// Leitor do mapa de fundo vetorial (assets/raw/map.bin).
// O formato está descrito em tools/build_basemap.py.

const Q = 400

export const L_COAST = 0
export const L_BORDER = 1
export const L_STATE = 2
export const L_WATER = 3

export function createBasemap(buffer) {
  const dv = new DataView(buffer)
  const u8 = new Uint8Array(buffer)
  if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'FMAP') throw new Error('map.bin inválido')
  const nLines = dv.getUint16(6, true)
  const nPlaces = dv.getUint16(8, true)

  // índice das linhas: [deslocamento dos pontos, n, tipo]
  const index = []
  let o = 12
  for (let i = 0; i < nLines; i++) {
    const n = dv.getUint16(o + 2, true)
    index.push(o)
    o += 12 + n * 4
  }
  const placesAt = o

  /**
   * Chama fn(tipo, n, lon(i), lat(i)) para cada linha que toca o retângulo.
   */
  function lines(laMin, laMax, loMin, loMax, fn) {
    const x0 = loMin * Q
    const x1 = loMax * Q
    const y0 = laMin * Q
    const y1 = laMax * Q
    for (let k = 0; k < index.length; k++) {
      const h = index[k]
      if (dv.getInt16(h + 4, true) > x1 || dv.getInt16(h + 8, true) < x0) continue
      if (dv.getInt16(h + 6, true) > y1 || dv.getInt16(h + 10, true) < y0) continue
      const p = h + 12
      fn(
        u8[h],
        dv.getUint16(h + 2, true),
        (i) => dv.getInt16(p + i * 4, true) / Q,
        (i) => dv.getInt16(p + i * 4 + 2, true) / Q
      )
    }
  }

  /** Cidades no retângulo com classe <= maxClass (0 = só as maiores). */
  function places(laMin, laMax, loMin, loMax, maxClass) {
    const out = []
    for (let i = 0; i < nPlaces; i++) {
      const p = placesAt + i * 20
      const cls = u8[p + 4]
      if (cls > maxClass) break // ordenadas por classe
      const lo = dv.getInt16(p, true) / Q
      const la = dv.getInt16(p + 2, true) / Q
      if (la < laMin || la > laMax || lo < loMin || lo > loMax) continue
      let name = ''
      for (let j = 0; j < 15; j++) name += String.fromCharCode(u8[p + 5 + j])
      out.push({ la, lo, cls, name: name.trim() })
    }
    return out
  }

  return { nLines, nPlaces, lines, places }
}
