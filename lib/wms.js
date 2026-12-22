// URLs das cartas WAC no WMS público do DECEA (GeoAISWEB), um tile XYZ por requisição.

import { WAC_LAYERS } from '../app-side/wac-layers.js'
import { tileBounds3857, tileBoundsDeg } from './tiles.js'

export const WMS_BASE = 'https://geoaisweb.decea.mil.br/geoserver/ICA/wms'

/** Camadas WAC que tocam o tile. */
export function layersFor(z, x, y) {
  const [w, s, e, n] = tileBoundsDeg(z, x, y)
  const out = []
  for (let i = 0; i < WAC_LAYERS.length; i++) {
    const l = WAC_LAYERS[i]
    if (l[1] < e && l[3] > w && l[2] < n && l[4] > s) out.push('ICA:' + l[0])
  }
  return out
}

/** URL do tile, ou null se nenhuma carta WAC cobre a área. */
export function wacUrl(z, x, y) {
  const layers = layersFor(z, x, y)
  if (!layers.length) return null
  const b = tileBounds3857(z, x, y).map((v) => v.toFixed(2)).join(',')
  return (
    WMS_BASE +
    '?service=WMS&version=1.1.1&request=GetMap&styles=&format=image/png&transparent=true' +
    '&srs=EPSG:3857&width=256&height=256' +
    '&layers=' + layers.join(',') +
    '&bbox=' + b
  )
}

export function wxUrl(ids) {
  return 'https://aviationweather.gov/api/data/metar?format=raw&taf=true&ids=' + ids.join(',')
}
