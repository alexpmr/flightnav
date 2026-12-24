// Sincronização com o celular (tela de configurações no app Zepp). Lógica pura,
// usada pelo relógio, pelo serviço do celular e pela tela de configurações.
//
// Dois documentos, cada um com a hora da última edição (ts, em ms):
//   planos: { ts, list: [{ name, pts: 'SBBR BSI SBUL' }] }   (name '' = automático)
//   config: { ts, v: { fuel, wpt, xte, gps, mag, heli, fix, awy, wac } }
// Vale o mais novo, documento inteiro. O celular só guarda os códigos dos pontos;
// quem acha as coordenadas é o relógio, na base embutida.

import { OPTIONS, withDefaults } from './alerts.js'
import { MAX_PLANS, MAX_PTS, NAME_MAX } from './plans.js'

export const CFG_DEFAULT = { fuel: 0, wpt: 5, xte: 0, gps: true, mag: true, heli: true, fix: true, awy: true, wac: true }
const FLAGS = ['mag', 'heli', 'fix', 'awy', 'wac']

/** "sbbr, bsi-SBUL" -> ['SBBR', 'BSI', 'SBUL'] */
export function parsePoints(text) {
  return String(text || '').toUpperCase().split(/[^A-Z0-9]+/).filter((t) => t).slice(0, MAX_PTS)
}

export function cleanName(name) {
  return String(name || '').trim().toUpperCase().slice(0, NAME_MAX)
}

/** Configurações do relógio que o celular também edita. */
export function cfgOf(st) {
  const al = withDefaults(st.al)
  const v = { fuel: al.fuel, wpt: al.wpt, xte: al.xte, gps: !!al.gps }
  FLAGS.forEach((k) => (v[k] = st[k] !== false))
  return v
}

/** Valores válidos, completando o que faltar com o padrão. */
export function cleanCfg(v) {
  const out = {}
  const src = v || {}
  ;['fuel', 'wpt', 'xte'].forEach((k) => {
    const n = Number(src[k])
    out[k] = OPTIONS[k].indexOf(n) >= 0 ? n : CFG_DEFAULT[k]
  })
  ;['gps'].concat(FLAGS).forEach((k) => (out[k] = src[k] == null ? CFG_DEFAULT[k] : !!src[k]))
  return out
}

export function applyCfg(st, v) {
  const c = cleanCfg(v)
  st.al = { fuel: c.fuel, wpt: c.wpt, xte: c.xte, gps: c.gps }
  FLAGS.forEach((k) => (st[k] = c[k]))
}

/** Planos do relógio -> lista para o celular. */
export function exportPlans(plans) {
  return plans.map((p) => ({ name: p.auto ? '' : p.name, pts: p.pts.map((w) => w.id).join(' ') }))
}

/**
 * Lista do celular -> planos do relógio. `find(ident)` devolve o registro da base
 * ({ id, la, lo, name, dv? }) ou null. Códigos desconhecidos são deixados de fora
 * e devolvidos em `missing`.
 */
export function importPlans(list, find) {
  const plans = []
  const missing = []
  ;(Array.isArray(list) ? list : []).slice(0, MAX_PLANS).forEach((src) => {
    const pts = []
    parsePoints(src && src.pts).forEach((id) => {
      const a = find(id)
      if (!a) {
        if (missing.indexOf(id) < 0) missing.push(id)
        return
      }
      const p = { id: a.id, la: a.la, lo: a.lo, nm: a.name || '' }
      if (a.dv != null) p.dv = a.dv
      pts.push(p)
    })
    const name = cleanName(src && src.name)
    const auto = !name
    plans.push({
      name: auto ? (pts.length > 1 ? pts[0].id + '-' + pts[pts.length - 1].id : pts.length ? pts[0].id : 'PLANO NOVO') : name,
      auto,
      pts,
    })
  })
  return { plans, missing }
}

/**
 * No celular: compara o documento guardado com o que o relógio mandou.
 * Devolve { store } (guardar o do relógio), { reply } (mandar o do celular) ou {}.
 */
export function reconcile(phone, watch) {
  const pt = (phone && phone.ts) || 0
  const wt = (watch && watch.ts) || 0
  if (wt > pt) return { store: watch }
  if (pt > wt) return { reply: phone }
  return {}
}

export function parseDoc(raw, fallback) {
  try {
    const d = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (d && typeof d === 'object' && typeof d.ts === 'number') return d
  } catch (e) {}
  return fallback
}
