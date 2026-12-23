import assert from 'node:assert/strict'
import { test } from 'node:test'

import { addFlight, createLogRuntime, fmtDur, fmtWhen, identNear, MAX_FLIGHTS, resumeLog, totalHours, updateLog } from '../lib/flightlog.js'

const S = 1000
const ident = (la) => (la < 0.01 ? 'SBAA' : la > 1.9 ? 'SBBB' : '')

/** Simula um trecho: `secs` segundos a `gs` kt para o norte, a partir de `st`. */
function run(rt, st, secs, gs, gpsOk = true) {
  const events = []
  for (let i = 0; i < secs; i++) {
    st.now += S
    st.la += gs / 3600 / 60
    const r = updateLog(rt, { now: st.now, gpsOk, la: st.la, lo: -48, gs }, ident)
    if (r.event) events.push(r)
  }
  return events
}

test('voo completo: decolagem, cruzeiro e pouso', () => {
  const rt = createLogRuntime()
  const st = { now: 1000000, la: 0 }
  assert.deepEqual(run(rt, st, 120, 10), []) // táxi
  // corrida de decolagem: vale só depois de 5 s acima de 40 kt
  let ev = run(rt, st, 4, 60)
  assert.deepEqual(ev, [])
  ev = run(rt, st, 3, 80)
  assert.equal(ev[0].event, 'takeoff')
  assert.equal(rt.cur.from, 'SBAA')
  const t0 = rt.cur.t0
  assert.equal(t0, 1000000 + 121 * S) // início da corrida, não o instante da confirmação
  assert.deepEqual(run(rt, st, 3600, 120), []) // 1 h de cruzeiro: 120 NM, 2 graus de latitude
  // pouso: 30 s abaixo de 25 kt
  assert.deepEqual(run(rt, st, 29, 15), [])
  ev = run(rt, st, 5, 10)
  assert.equal(ev.length, 1)
  const f = ev[0].flight
  assert.equal(ev[0].event, 'landing')
  assert.equal(f.from, 'SBAA')
  assert.equal(f.to, 'SBBB')
  assert.equal(f.max, 120)
  assert.ok(Math.abs(f.dist - 120.3) < 0.5, 'distância ' + f.dist)
  assert.equal(f.t1 - f.t0, (7 + 3600 + 1) * S - S) // termina quando a velocidade caiu
  assert.equal(rt.cur, null)
})

test('rajada curta acima de 40 kt não abre voo', () => {
  const rt = createLogRuntime()
  const st = { now: 0, la: 0.5 }
  run(rt, st, 3, 45)
  run(rt, st, 2, 10)
  assert.deepEqual(run(rt, st, 3, 45), [])
  assert.equal(rt.cur, null)
})

test('toque e arremetida e perda de GPS não encerram o voo', () => {
  const rt = createLogRuntime()
  const st = { now: 0, la: 0 }
  run(rt, st, 10, 90)
  assert.ok(rt.cur)
  run(rt, st, 20, 20) // menos de 30 s devagar
  assert.deepEqual(run(rt, st, 60, 90), [])
  assert.deepEqual(run(rt, st, 120, 0, false), []) // sem GPS
  assert.ok(rt.cur)
})

test('longe de qualquer aeródromo o campo fica vazio', () => {
  const rt = createLogRuntime()
  const st = { now: 0, la: 1 }
  run(rt, st, 10, 90)
  assert.equal(rt.cur.from, '')
})

test('app reaberto: retoma voo recente, encerra voo antigo', () => {
  const saved = { t0: 1000, from: 'SBAA', dist: 50, max: 130, la: 1.95, lo: -48, last: 600000, slowSince: 599000 }
  let rt = createLogRuntime()
  assert.equal(resumeLog(rt, { ...saved }, 600000 + 5 * 60000, ident), null)
  assert.equal(rt.cur.from, 'SBAA')
  assert.equal(rt.cur.slowSince, null)
  rt = createLogRuntime()
  const f = resumeLog(rt, { ...saved }, 600000 + 11 * 60000, ident)
  assert.deepEqual(f, { t0: 1000, t1: 600000, from: 'SBAA', to: 'SBBB', dist: 50, max: 130 })
  assert.equal(rt.cur, null)
  assert.equal(resumeLog(createLogRuntime(), null, 0, ident), null)
})

test('lista: mais recente primeiro, com limite e total de horas', () => {
  const list = []
  for (let i = 0; i < MAX_FLIGHTS + 5; i++) addFlight(list, { t0: i * 10000000, t1: i * 10000000 + 1800000, n: i })
  assert.equal(list.length, MAX_FLIGHTS)
  assert.equal(list[0].n, MAX_FLIGHTS + 4)
  assert.equal(totalHours(list), MAX_FLIGHTS / 2)
})

test('aeródromo só é atribuído se estiver perto', () => {
  const db = { nearest: () => [{ id: 'SBBR', la: -15.871, lo: -47.919 }] }
  assert.equal(identNear(db, -15.88, -47.92), 'SBBR')
  assert.equal(identNear(db, -15.6, -47.92), '')
})

test('local do voo: pista perto vence heliponto; heliponto só bem de perto', () => {
  const pista = { id: 'SBBR', la: -15.871, lo: -47.919 }
  const heli = { id: 'DF0061', la: -15.8278, lo: -47.8261 }
  const fake = (rwy, h) => ({ nearest: (la, lo, n, mask) => [mask === 16 ? h : rwy] })
  // em cima de um heliponto colado à pista: ainda é a pista
  assert.equal(identNear(fake(pista, { id: 'DF9999', la: -15.86, lo: -47.91 }), -15.86, -47.91), 'SBBR')
  // longe da pista, em cima do heliponto
  const longe = { id: 'SBGO', la: -16.63, lo: -49.22 }
  assert.equal(identNear(fake(longe, heli), -15.8278, -47.8261), 'DF0061')
  // longe da pista e a 2 NM do heliponto: nada
  assert.equal(identNear(fake(longe, heli), -15.861, -47.8261), '')
})

test('formatação', () => {
  assert.equal(fmtDur(65 * 60000), '1h05')
  assert.equal(fmtDur(0), '0h00')
  assert.equal(fmtWhen(Date.UTC(2026, 11, 23, 14, 5)), '23/12 14:05Z')
})
