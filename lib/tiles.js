// Matemática de tiles Web Mercator (XYZ, 256 px) usada pelo mapa e pelo download das cartas WAC.

export const TILE = 256
const RAD = Math.PI / 180

export function lonToPx(lon, z) {
  return ((lon + 180) / 360) * TILE * Math.pow(2, z)
}

export function latToPx(lat, z) {
  const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD)
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * Math.pow(2, z)
}

export function pxToLon(px, z) {
  return (px / (TILE * Math.pow(2, z))) * 360 - 180
}

export function pxToLat(py, z) {
  const n = Math.PI - (2 * Math.PI * py) / (TILE * Math.pow(2, z))
  return Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))) / RAD
}

/** Milhas náuticas por pixel na latitude dada. */
export function nmPerPx(lat, z) {
  return (21638.0 * Math.cos(lat * RAD)) / (TILE * Math.pow(2, z))
}

export function tileKey(z, x, y) {
  return z + '_' + x + '_' + y
}

export function tileFile(z, x, y) {
  return 'w_' + tileKey(z, x, y) + '.png'
}

/** "w_9_190_270.png" -> "9_190_270", ou null. */
export function keyFromFile(name) {
  const m = /w_(\d+_\d+_\d+)\.png/.exec(String(name || ''))
  return m ? m[1] : null
}

/** Tiles que cobrem uma tela w x h centrada em (lat, lon). */
export function visibleTiles(lat, lon, z, w, h) {
  const cx = lonToPx(lon, z)
  const cy = latToPx(lat, z)
  const x0 = Math.floor((cx - w / 2) / TILE)
  const x1 = Math.floor((cx + w / 2) / TILE)
  const y0 = Math.floor((cy - h / 2) / TILE)
  const y1 = Math.floor((cy + h / 2) / TILE)
  const out = []
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      out.push({ z, x, y, sx: Math.round(x * TILE - (cx - w / 2)), sy: Math.round(y * TILE - (cy - h / 2)) })
    }
  }
  return out
}

/**
 * Tiles de um corredor ao longo da rota (lista de {la, lo}), com uma faixa de
 * um tile para cada lado. Retorna [[z, x, y], ...] sem repetição, limitado a `max`.
 */
export function corridorTiles(points, zooms, max) {
  const seen = {}
  const out = []
  for (let zi = 0; zi < zooms.length; zi++) {
    const z = zooms[zi]
    for (let i = 0; i < points.length; i++) {
      const a = points[i]
      const b = points[Math.min(i + 1, points.length - 1)]
      const ax = lonToPx(a.lo, z)
      const ay = latToPx(a.la, z)
      const bx = lonToPx(b.lo, z)
      const by = latToPx(b.la, z)
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / (TILE / 2)))
      for (let s = 0; s <= steps; s++) {
        const tx = Math.floor((ax + ((bx - ax) * s) / steps) / TILE)
        const ty = Math.floor((ay + ((by - ay) * s) / steps) / TILE)
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const k = tileKey(z, tx + dx, ty + dy)
            if (seen[k]) continue
            seen[k] = 1
            if (out.length < max) out.push([z, tx + dx, ty + dy])
          }
        }
      }
    }
  }
  return out
}

/** Caixa do tile em EPSG:3857 (metros): [minx, miny, maxx, maxy]. */
export function tileBounds3857(z, x, y) {
  const world = 20037508.342789244
  const size = (2 * world) / Math.pow(2, z)
  const minx = -world + x * size
  const maxy = world - y * size
  return [minx, maxy - size, minx + size, maxy]
}

/** Caixa do tile em graus: [oeste, sul, leste, norte]. */
export function tileBoundsDeg(z, x, y) {
  return [
    pxToLon(x * TILE, z),
    pxToLat((y + 1) * TILE, z),
    pxToLon((x + 1) * TILE, z),
    pxToLat(y * TILE, z),
  ]
}
