// Registro de voo automático. Lógica pura: recebe a posição a cada segundo e
// decide quando o voo começa e termina. A gravação fica em lib/platform.js.

import { distNm } from './geo.js'

const TAKEOFF_KT = 40 // acima disso por TAKEOFF_MS: decolou
const TAKEOFF_MS = 5000
const LANDED_KT = 25 // abaixo disso por LANDED_MS: pousou
const LANDED_MS = 30000
const RESUME_MS = 10 * 60000 // app reaberto depois disso: o voo anterior é encerrado
const AERODROME_NM = 3 // distância máxima para atribuir um aeródromo à decolagem/pouso
export const MAX_FLIGHTS = 50

export function createLogRuntime() {
  return { cur: null, fastSince: null }
}

function finish(cur, t1, to) {
  return {
    t0: cur.t0,
    t1,
    from: cur.from,
    to,
    dist: Math.round(cur.dist * 10) / 10,
    max: Math.round(cur.max),
  }
}

/**
 * inp = { now (ms), gpsOk, la, lo, gs (kt) }
 * `identAt(la, lo)` devolve o código do aeródromo no local, ou ''.
 * Retorna { event: 'takeoff' | 'landing' | null, flight } (flight só no pouso).
 */
export function updateLog(rt, inp, identAt) {
  const { now, gpsOk, la, lo, gs } = inp
  const cur = rt.cur
  if (!cur) {
    if (!gpsOk || gs < TAKEOFF_KT) {
      rt.fastSince = null
      return { event: null }
    }
    if (rt.fastSince == null) rt.fastSince = now
    if (now - rt.fastSince < TAKEOFF_MS) return { event: null }
    rt.cur = { t0: rt.fastSince, from: identAt(la, lo), dist: 0, max: gs, la, lo, last: now, slowSince: null }
    rt.fastSince = null
    return { event: 'takeoff' }
  }
  if (!gpsOk) return { event: null } // sem posição não dá para concluir nada
  cur.dist += distNm(cur.la, cur.lo, la, lo)
  cur.la = la
  cur.lo = lo
  cur.last = now
  if (gs > cur.max) cur.max = gs
  if (gs >= LANDED_KT) {
    cur.slowSince = null
    return { event: null }
  }
  if (cur.slowSince == null) cur.slowSince = now
  if (now - cur.slowSince < LANDED_MS) return { event: null }
  const flight = finish(cur, cur.slowSince, identAt(la, lo))
  rt.cur = null
  return { event: 'landing', flight }
}

/**
 * Retoma um voo salvo quando o app é reaberto. Se passou tempo demais, encerra-o
 * no último instante conhecido e devolve o voo para ser gravado.
 */
export function resumeLog(rt, saved, now, identAt) {
  if (!saved || saved.t0 == null) return null
  if (now - saved.last <= RESUME_MS) {
    rt.cur = saved
    rt.cur.slowSince = null
    return null
  }
  return finish(saved, saved.last, identAt(saved.la, saved.lo))
}

export function addFlight(list, flight) {
  list.unshift(flight)
  while (list.length > MAX_FLIGHTS) list.pop()
  return list
}

export function totalHours(list) {
  let ms = 0
  for (let i = 0; i < list.length; i++) ms += list[i].t1 - list[i].t0
  return ms / 3600000
}

const HELIPORT_NM = 1 // helipontos são pontuais: só valem bem de perto
const F_HELI = 16 // mesmos valores de db.js
const F_NOT_RUNWAY = 8 | 16 | 64

/**
 * Código do local de decolagem/pouso: a pista mais próxima a até AERODROME_NM;
 * sem pista por perto, um heliponto a até HELIPORT_NM; senão ''.
 */
export function identNear(db, la, lo) {
  const a = db.nearest(la, lo, 1, 0, F_NOT_RUNWAY)[0]
  if (a && distNm(la, lo, a.la, a.lo) <= AERODROME_NM) return a.id
  const h = db.nearest(la, lo, 1, F_HELI)[0]
  return h && distNm(la, lo, h.la, h.lo) <= HELIPORT_NM ? h.id : ''
}

function p2(n) {
  return (n < 10 ? '0' : '') + n
}

/** Duração em ms -> "1h05". */
export function fmtDur(ms) {
  const min = Math.max(0, Math.round(ms / 60000))
  return Math.floor(min / 60) + 'h' + p2(min % 60)
}

/** Instante em ms -> "23/12 14:05Z" (UTC). */
export function fmtWhen(ms) {
  const d = new Date(ms)
  return p2(d.getUTCDate()) + '/' + p2(d.getUTCMonth() + 1) + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + 'Z'
}
