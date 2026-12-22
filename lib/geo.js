// Geometria de navegação em esfera. Distâncias em milhas náuticas, ângulos em graus.

const RAD = Math.PI / 180
const R_NM = 3440.065 // raio médio da Terra em NM

export function norm360(a) {
  const r = a % 360
  return r < 0 ? r + 360 : r
}

/** Diferença a - b reduzida a (-180, 180]. */
export function angDiff(a, b) {
  let d = (a - b) % 360
  if (d > 180) d -= 360
  if (d <= -180) d += 360
  return d
}

export function distNm(la1, lo1, la2, lo2) {
  const p1 = la1 * RAD
  const p2 = la2 * RAD
  const dp = p2 - p1
  const dl = (lo2 - lo1) * RAD
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2
  return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Rumo verdadeiro inicial de 1 para 2, 0..360. */
export function bearing(la1, lo1, la2, lo2) {
  const p1 = la1 * RAD
  const p2 = la2 * RAD
  const dl = (lo2 - lo1) * RAD
  const y = Math.sin(dl) * Math.cos(p2)
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)
  return norm360(Math.atan2(y, x) / RAD)
}

/**
 * Desvio lateral em relação à perna from -> to.
 * xte > 0: aeronave à direita da rota. atd: distância percorrida ao longo da perna.
 */
export function crossTrack(fla, flo, tla, tlo, pla, plo) {
  const d13 = distNm(fla, flo, pla, plo) / R_NM
  if (d13 < 1e-9) return { xte: 0, atd: 0 }
  const t13 = bearing(fla, flo, pla, plo) * RAD
  const t12 = bearing(fla, flo, tla, tlo) * RAD
  const sx = Math.sin(d13) * Math.sin(t13 - t12)
  const dxt = Math.asin(Math.max(-1, Math.min(1, sx)))
  const cx = Math.cos(dxt)
  let dat = cx > 1e-12 ? Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / cx))) : 0
  if (Math.cos(t13 - t12) < 0) dat = -dat
  return { xte: dxt * R_NM, atd: dat * R_NM }
}

export function pad(n, w) {
  let s = String(n)
  while (s.length < w) s = '0' + s
  return s
}

/** "005°" */
export function fmtDeg(a) {
  if (a == null || isNaN(a)) return '---°'
  let v = Math.round(norm360(a))
  if (v === 360) v = 0
  return pad(v, 3) + '°'
}

/** "73.3NM" abaixo de 100, inteiro acima. */
export function fmtDist(nm) {
  if (nm == null || isNaN(nm)) return '--.-NM'
  return (nm < 99.95 ? nm.toFixed(1) : String(Math.round(nm))) + 'NM'
}

/** Tempo em horas -> "42:52" (mm:ss) até 1 h, depois "1h23". */
export function fmtEte(hours) {
  if (hours == null || !isFinite(hours) || hours < 0) return '--:--'
  const sec = Math.round(hours * 3600)
  if (sec < 3600) return pad(Math.floor(sec / 60), 2) + ':' + pad(sec % 60, 2)
  if (sec >= 100 * 3600) return '--:--'
  return Math.floor(sec / 3600) + 'h' + pad(Math.floor((sec % 3600) / 60), 2)
}
