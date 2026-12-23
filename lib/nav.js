// Estado de navegação: rastreador GPS (velocidade e rumo no solo), rota e solução do HSI.
// Sem dependências do relógio, para poder ser testado no Node.

import { angDiff, bearing, crossTrack, distNm, norm360 } from './geo.js'

const WINDOW_MS = 6000 // histórico de posições usado para calcular rumo e velocidade
const BASE_MS = 2500 // base mínima de tempo entre as duas posições comparadas
const STALE_MS = 5000 // sem posição nova por este tempo, o GPS é dado como perdido
const MIN_MOVE_NM = 0.008 // ~15 m: abaixo disso o rumo calculado é só ruído

export function createTracker() {
  return { fixes: [], la: null, lo: null, t: 0, gs: 0, trk: null }
}

/** Registra uma posição. `t` em milissegundos. */
export function pushFix(tr, la, lo, t) {
  const last = tr.fixes[tr.fixes.length - 1]
  if (last && t - last.t < 400) return
  tr.fixes.push({ la, lo, t })
  while (tr.fixes.length > 1 && t - tr.fixes[0].t > WINDOW_MS) tr.fixes.shift()
  tr.la = la
  tr.lo = lo
  tr.t = t
  const old = tr.fixes[0]
  const dt = t - old.t
  if (dt < BASE_MS) return
  const d = distNm(old.la, old.lo, la, lo)
  const gs = (d / dt) * 3600000
  tr.gs = tr.gs ? tr.gs * 0.5 + gs * 0.5 : gs
  if (d >= MIN_MOVE_NM) tr.trk = bearing(old.la, old.lo, la, lo)
  if (tr.gs < 1) tr.gs = 0
}

export function hasFix(tr, now) {
  return tr.la != null && now - tr.t <= STALE_MS
}

// ---- rota ----
// state = { route: [{id, la, lo, nm, dv?}], act: índice ativo, from: {la, lo} | null }
// `from` é a origem da perna ativa: a posição no momento do Direct-to, ou o waypoint anterior.

export function emptyRoute() {
  return { route: [], act: 0, from: null }
}

export function addWpt(st, w, pos) {
  const wp = { id: w.id, la: w.la, lo: w.lo, nm: w.name || w.nm || '' }
  if (w.dv != null) wp.dv = w.dv // VOR: declinação da estação, referência dos radiais
  st.route.push(wp)
  if (st.route.length === 1) activate(st, 0, pos)
}

export function removeWpt(st, i, pos) {
  if (i < 0 || i >= st.route.length) return
  st.route.splice(i, 1)
  if (!st.route.length) {
    st.act = 0
    st.from = null
  } else if (i < st.act) {
    st.act--
  } else if (i === st.act) {
    activate(st, Math.min(i, st.route.length - 1), pos)
  }
}

/** Direct-to: a perna passa a começar na posição atual. */
export function activate(st, i, pos) {
  if (i < 0 || i >= st.route.length) return
  st.act = i
  st.from = pos ? { la: pos.la, lo: pos.lo } : null
}

/**
 * Direct-to para um ponto fora da rota (ex.: emergência): ele entra antes do
 * waypoint ativo e passa a ser o ativo; o resto da rota fica como estava.
 */
export function directTo(st, w, pos) {
  const cur = st.route[st.act]
  if (!cur || cur.id !== w.id) {
    const wp = { id: w.id, la: w.la, lo: w.lo, nm: w.name || w.nm || '' }
    if (w.dv != null) wp.dv = w.dv
    st.route.splice(Math.min(st.act, st.route.length), 0, wp)
  }
  activate(st, Math.min(st.act, st.route.length - 1), pos)
}

export function reverseRoute(st, pos) {
  st.route.reverse()
  if (st.route.length) activate(st, 0, pos)
}

export function clearRoute(st) {
  st.route = []
  st.act = 0
  st.from = null
}

/** Avança para o próximo waypoint, voando a perna entre os dois. */
function sequence(st) {
  const prev = st.route[st.act]
  st.act++
  st.from = { la: prev.la, lo: prev.lo }
}

/**
 * Solução de navegação para a posição atual. Rumos verdadeiros.
 * Retorna null se não há waypoint ativo. Pode avançar o waypoint ativo (campo `sequenced`).
 */
export function solve(st, la, lo, gs) {
  if (!st.route.length) return null
  let sequenced = false
  let w = st.route[st.act]
  if (!st.from) st.from = { la, lo }

  let dist = distNm(la, lo, w.la, w.lo)
  let brg = bearing(la, lo, w.la, w.lo)
  let leg = legGeometry(st, w, la, lo, dist, brg)

  // Passagem pelo waypoint: muito perto, ou já ficou para trás ainda nas proximidades.
  const passed = dist < 0.5 || (dist < 5 && Math.abs(angDiff(brg, leg.dtk)) > 90)
  if (passed && st.act < st.route.length - 1) {
    sequence(st)
    sequenced = true
    w = st.route[st.act]
    dist = distNm(la, lo, w.la, w.lo)
    brg = bearing(la, lo, w.la, w.lo)
    leg = legGeometry(st, w, la, lo, dist, brg)
  }

  // Distância restante até o destino, pelas pernas seguintes.
  let total = dist
  for (let i = st.act; i < st.route.length - 1; i++) {
    const a = st.route[i]
    const b = st.route[i + 1]
    total += distNm(a.la, a.lo, b.la, b.lo)
  }

  const moving = gs > 20
  return {
    wpt: w,
    index: st.act,
    last: st.act === st.route.length - 1,
    dist,
    brg,
    dtk: leg.dtk,
    xte: leg.xte,
    radial: bearing(w.la, w.lo, la, lo),
    ete: moving ? dist / gs : null,
    total,
    eteTotal: moving ? total / gs : null,
    sequenced,
  }
}

function legGeometry(st, w, la, lo, dist, brg) {
  const f = st.from
  const legLen = distNm(f.la, f.lo, w.la, w.lo)
  if (legLen < 0.05) return { dtk: brg, xte: 0 }
  const { xte } = crossTrack(f.la, f.lo, w.la, w.lo, la, lo)
  // Curso desejado no ponto atual: o rumo para o waypoint corrigido pelo desvio lateral.
  // Em pernas longas isso acompanha a variação do rumo do círculo máximo.
  let dtk
  if (dist > Math.abs(xte) * 1.2 && dist > 0.2) {
    dtk = norm360(brg + (Math.asin(Math.max(-1, Math.min(1, xte / dist))) * 180) / Math.PI)
  } else {
    dtk = bearing(f.la, f.lo, w.la, w.lo)
  }
  return { dtk, xte }
}
