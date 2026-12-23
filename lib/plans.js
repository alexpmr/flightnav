// Planos de voo guardados. Lógica pura: quem lê e grava é lib/platform.js.
// plano = { name, auto (nome gerado sozinho), pts: [{ id, la, lo, nm, dv? }] }

import { crossTrack, distNm } from './geo.js'
import { activate } from './nav.js'

export const MAX_PLANS = 30
export const MAX_PTS = 40
export const NAME_MAX = 16

function pt(w) {
  const p = { id: w.id, la: w.la, lo: w.lo, nm: w.name || w.nm || '' }
  if (w.dv != null) p.dv = w.dv
  return p
}

/** Nome padrão: origem-destino. */
export function autoName(pts) {
  if (!pts.length) return 'PLANO NOVO'
  if (pts.length === 1) return pts[0].id
  return pts[0].id + '-' + pts[pts.length - 1].id
}

function refreshName(p) {
  if (p.auto) p.name = autoName(p.pts)
}

/** Cria um plano com os pontos dados (pode ser vazio). Devolve o índice, ou -1 se a lista está cheia. */
export function createPlan(plans, pts) {
  if (plans.length >= MAX_PLANS) return -1
  const p = { name: '', auto: true, pts: (pts || []).slice(0, MAX_PTS).map(pt) }
  refreshName(p)
  plans.push(p)
  return plans.length - 1
}

export function deletePlan(plans, i) {
  if (i >= 0 && i < plans.length) plans.splice(i, 1)
}

/** Nome escolhido pelo piloto; vazio volta ao nome automático. */
export function renamePlan(p, name) {
  const n = String(name || '').trim().toUpperCase().slice(0, NAME_MAX)
  p.auto = !n
  p.name = n
  refreshName(p)
}

export function addPoint(p, w) {
  if (p.pts.length >= MAX_PTS) return false
  p.pts.push(pt(w))
  refreshName(p)
  return true
}

export function removePoint(p, i) {
  if (i < 0 || i >= p.pts.length) return
  p.pts.splice(i, 1)
  refreshName(p)
}

/** Troca o ponto i com o anterior (sobe uma posição). */
export function movePointUp(p, i) {
  if (i <= 0 || i >= p.pts.length) return
  const t = p.pts[i - 1]
  p.pts[i - 1] = p.pts[i]
  p.pts[i] = t
  refreshName(p)
}

export function reversePlan(p) {
  p.pts.reverse()
  refreshName(p)
}

/** Distância total do plano, em NM. */
export function planDist(p) {
  let d = 0
  for (let i = 1; i < p.pts.length; i++) d += distNm(p.pts[i - 1].la, p.pts[i - 1].lo, p.pts[i].la, p.pts[i].lo)
  return d
}

/**
 * "De onde estou": índice do waypoint a voar agora. Acha a perna mais próxima da
 * posição e devolve o fim dela; antes do primeiro ponto, devolve o primeiro.
 */
export function resumeIndex(pts, la, lo) {
  if (pts.length < 2) return 0
  let best = Infinity
  let idx = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const len = distNm(a.la, a.lo, b.la, b.lo)
    const ct = crossTrack(a.la, a.lo, b.la, b.lo, la, lo)
    let d
    let next = i + 1
    if (ct.atd < 0) {
      d = distNm(la, lo, a.la, a.lo)
      if (i === 0) next = 0 // ainda não chegou ao início do plano
    } else if (ct.atd > len) {
      d = distNm(la, lo, b.la, b.lo)
    } else {
      d = Math.abs(ct.xte)
    }
    // empate (ao lado de um ponto): vale a perna seguinte, o ponto já ficou para trás
    if (d <= best + 0.05) {
      best = d
      idx = next
    }
  }
  return idx
}

/**
 * Carrega o plano como rota ativa (substitui a rota atual).
 * mode 'start': vai para o primeiro ponto; 'here': segue do ponto onde a aeronave está.
 * Nos dois casos a perna ativa começa na posição atual.
 */
export function openPlan(st, p, pos, mode) {
  st.route = p.pts.map(pt)
  st.act = 0
  st.from = null
  if (!st.route.length) return
  const i = mode === 'here' && pos ? resumeIndex(st.route, pos.la, pos.lo) : 0
  activate(st, i, pos)
}
