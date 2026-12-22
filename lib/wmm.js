// Declinação magnética pelo World Magnetic Model 2025 (NOAA/NCEI, domínio público).
// Válido de 2025.0 a 2030.0. Coeficientes indexados por n*(n+1)/2 + m, em nT e nT/ano.
const EPOCH = 2025
const NMAX = 12
const G = [0,-29351.8,-1410.8,-2556.6,2951.1,1649.3,1361,-2404.1,1243.8,453.6,895,799.5,55.7,-281.1,12.1,-233.2,368.9,187.2,-138.7,-142,20.9,64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7,79.5,-77,-8.8,59.3,15.8,2.5,-11.1,14.2,23.2,10.8,-17.5,2,-21.7,16.9,15,-16.8,0.9,4.6,7.8,3,-0.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9,-1.3,-6.4,0.2,2,-1,-0.6,-0.9,1.5,0.9,-2.7,-3.9,2.9,-1.5,-2.5,2.4,-0.6,-0.1,-0.6,-0.1,1.1,-1,-0.2,2.6,-2,-0.2,0.3,1.2,-1.3,0.6,0.6,0.5,-0.1,-0.4,-0.2,-1.3,-0.7]
const H = [0,0,4545.4,0,-3133.6,-815.1,0,-56.6,237.5,-549.5,0,278.6,-133.9,212,-375.6,0,45.4,220.2,-122.9,43,106.1,0,-18.4,16.8,48.8,-59.8,10.9,72.7,0,-48.9,-14.4,-1,23.4,-7.4,-25.1,-2.3,0,7.1,-12.6,11.4,-9.7,12.7,0.7,-5.2,3.9,0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-0.6,0.8,10,0,3.3,0,2.4,5.3,-9.1,0.4,-4.2,-3.8,0.9,-9.1,0,0,2.9,-0.6,0.2,0.5,-0.3,-1.2,-1.7,-2.9,-1.8,-2.3,0,-1.3,0.7,1,-1.4,0,0.6,-0.1,0.8,0.1,-1,0.1,0.2]
const DG = [0,12,9.7,-11.6,-5.2,-8,-1.3,-4.2,0.4,-15.6,-1.6,-2.4,-6,5.6,-7,0.6,1.4,0,0.6,2.2,0.9,-0.2,-0.4,0.9,1.2,-0.9,0.3,0.9,0,-0.1,-0.1,0.5,-0.1,-0.8,-0.8,0.8,-0.1,0.2,0,0.5,-0.1,0.3,0.2,0,0.2,0,-0.1,0.1,0.3,-0.3,0,0.3,-0.1,0.1,-0.1,0.1,0,0.1,0.1,0,-0.3,0,-0.1,-0.1,0,0,0,0,0,0,0,-0.1,0,0,-0.1,-0.1,-0.1,-0.1,0,0,0,0,0,0,0.1,0,0,0,-0.1,0,-0.1]
const DH = [0,0,-21.5,0,-27.7,-12.1,0,4,-0.3,-4.1,0,-1.1,4.1,1.6,-4.4,0,-0.5,2.2,0.4,1.7,1.9,0,0.3,-1.6,-0.4,0.9,0.7,0.9,0,0.6,0.5,-0.8,0,-1,0.6,-0.2,0,-0.2,0.5,-0.4,0.4,-0.5,-0.6,0.3,0.2,0,-0.3,0.3,-0.3,0.3,0.2,-0.1,-0.2,0.4,0.1,0,0,0,-0.2,0.1,-0.1,0.1,0,-0.1,0.2,0,0,0,0.1,0,0.1,0,0,0.1,0,0,0,0,0,0,0,-0.1,0.1,0,0,0,0,0,0,0,-0.1]

const RAD = Math.PI / 180
const A = 6378.137
const B = 6356.7523142
const RE = 6371.2

// Fatores de Schmidt, calculados uma vez
const SCH = []
;(function () {
  SCH[0] = 1
  for (let n = 1; n <= NMAX; n++) {
    const i = (n * (n + 1)) / 2
    SCH[i] = (SCH[i - n] * (2 * n - 1)) / n
    for (let m = 1; m <= n; m++) {
      SCH[i + m] = SCH[i + m - 1] * Math.sqrt(((n - m + 1) * (m === 1 ? 2 : 1)) / (n + m))
    }
  }
})()

export function decimalYear(date) {
  const d = date || new Date()
  const y = d.getFullYear()
  const start = new Date(y, 0, 1).getTime()
  const end = new Date(y + 1, 0, 1).getTime()
  return y + (d.getTime() - start) / (end - start)
}

/**
 * Declinação em graus, leste positivo (no Brasil é negativa, oeste).
 * rumo magnético = rumo verdadeiro - declinação
 */
export function declination(latDeg, lonDeg, altKm, year) {
  const t = (year || decimalYear()) - EPOCH
  const phi = latDeg * RAD
  const lam = lonDeg * RAD
  const h = altKm || 0
  const sp = Math.sin(phi)
  const cp = Math.cos(phi)
  const e2 = 1 - (B * B) / (A * A)
  const rc = A / Math.sqrt(1 - e2 * sp * sp)
  const p = (rc + h) * cp
  const z = (rc * (1 - e2) + h) * sp
  const r = Math.sqrt(p * p + z * z)
  const phig = Math.asin(z / r)
  const x = Math.sin(phig) // cos da colatitude
  const s = Math.cos(phig) // sen da colatitude

  const P = [1]
  const dP = [0]
  let bn = 0 // norte geocêntrico
  let be = 0 // leste
  let bd = 0 // para baixo
  let rr = (RE / r) * (RE / r)
  for (let n = 1; n <= NMAX; n++) {
    rr *= RE / r
    const i = (n * (n + 1)) / 2
    const i1 = i - n // linha n-1
    const i2 = i1 - (n - 1) // linha n-2
    for (let m = 0; m <= n; m++) {
      if (m === n) {
        P[i + m] = s * P[i1 + m - 1]
        dP[i + m] = s * dP[i1 + m - 1] + x * P[i1 + m - 1]
      } else {
        const k = n > 1 ? ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3)) : 0
        const p2 = n > 1 && m <= n - 2 ? P[i2 + m] : 0
        const d2 = n > 1 && m <= n - 2 ? dP[i2 + m] : 0
        P[i + m] = x * P[i1 + m] - k * p2
        dP[i + m] = x * dP[i1 + m] - s * P[i1 + m] - k * d2
      }
      const g = (G[i + m] + t * DG[i + m]) * SCH[i + m]
      const hh = (H[i + m] + t * DH[i + m]) * SCH[i + m]
      const c = Math.cos(m * lam)
      const sn = Math.sin(m * lam)
      bn += rr * (g * c + hh * sn) * dP[i + m]
      be += s > 1e-9 ? (rr * m * (g * sn - hh * c) * P[i + m]) / s : 0
      bd -= (n + 1) * rr * (g * c + hh * sn) * P[i + m]
    }
  }
  const d = phig - phi
  const north = bn * Math.cos(d) - bd * Math.sin(d)
  return Math.atan2(be, north) / RAD
}
