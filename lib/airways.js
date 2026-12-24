// Aerovias de baixa embutidas (assets raw/awy.bin, gerado por tools/build_airways.py).

const Q = 400
const HEAD = 8
const REC = 16

export function createAirways(buffer) {
  const dv = new DataView(buffer)
  if (dv.getUint8(0) !== 70 || dv.getUint8(1) !== 65 || dv.getUint8(2) !== 87 || dv.getUint8(3) !== 89) throw new Error('awy.bin inválido')
  const count = dv.getUint16(6, true)
  const name = (o) => {
    let s = ''
    for (let i = 0; i < 6; i++) {
      const c = dv.getUint8(o + 8 + i)
      if (!c) break
      s += String.fromCharCode(c)
    }
    return s
  }
  return {
    count,
    /** Chama fn({ lo1, la1, lo2, la2, name, conv, fl }) para cada trecho que toca a área. */
    segments(laMin, laMax, loMin, loMax, fn) {
      const a = Math.floor(loMin * Q)
      const b = Math.ceil(loMax * Q)
      const c = Math.floor(laMin * Q)
      const d = Math.ceil(laMax * Q)
      for (let i = 0; i < count; i++) {
        const o = HEAD + i * REC
        const x1 = dv.getInt16(o, true)
        const y1 = dv.getInt16(o + 2, true)
        const x2 = dv.getInt16(o + 4, true)
        const y2 = dv.getInt16(o + 6, true)
        if ((x1 < a && x2 < a) || (x1 > b && x2 > b) || (y1 < c && y2 < c) || (y1 > d && y2 > d)) continue
        fn({ lo1: x1 / Q, la1: y1 / Q, lo2: x2 / Q, la2: y2 / Q, name: name(o), conv: dv.getUint8(o + 14) === 1, fl: dv.getUint8(o + 15) })
      }
    },
  }
}
