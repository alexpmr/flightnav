import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createRuntime, cycle, dismiss, evaluate, present, withDefaults } from '../lib/alerts.js'

const MIN = 60000
const sol = (dist, xte) => ({ index: 0, wpt: { id: 'SBGO' }, dist, xte })
const ids = (list) => list.map((a) => a.id)

test('padrões e ciclo de opções', () => {
  assert.deepEqual(withDefaults(null), { fuel: 0, wpt: 5, xte: 0, gps: true })
  assert.equal(withDefaults({ wpt: 0 }).wpt, 0)
  assert.equal(cycle('fuel', 0), 15)
  assert.equal(cycle('fuel', 60), 0)
  assert.equal(cycle('xte', 5), 0)
})

test('tanque: conta da decolagem, repete e exige confirmação', () => {
  const rt = createRuntime()
  const cfg = { fuel: 30, wpt: 0, xte: 0, gps: false }
  // no solo, parado: o tempo não corre
  assert.deepEqual(evaluate(cfg, rt, { now: 0, gpsOk: true, gs: 0, sol: null }), [])
  assert.deepEqual(evaluate(cfg, rt, { now: 50 * MIN, gpsOk: true, gs: 5, sol: null }), [])
  // decola aos 60 min
  assert.deepEqual(evaluate(cfg, rt, { now: 60 * MIN, gpsOk: true, gs: 80, sol: null }), [])
  assert.deepEqual(evaluate(cfg, rt, { now: 89 * MIN, gpsOk: true, gs: 120, sol: null }), [])
  const a = evaluate(cfg, rt, { now: 90 * MIN, gpsOk: true, gs: 120, sol: null })
  assert.deepEqual(a, [{ id: 'fuel', text: 'TROCAR TANQUE', sticky: true }])
  assert.deepEqual(evaluate(cfg, rt, { now: 91 * MIN, gpsOk: true, gs: 120, sol: null }), [])
  assert.deepEqual(ids(evaluate(cfg, rt, { now: 120 * MIN, gpsOk: true, gs: 120, sol: null })), ['fuel'])
})

test('tanque: mudar o intervalo em voo reinicia a contagem', () => {
  const rt = createRuntime()
  evaluate({ fuel: 30 }, rt, { now: 0, gpsOk: true, gs: 100, sol: null })
  assert.deepEqual(evaluate({ fuel: 15 }, rt, { now: 20 * MIN, gpsOk: true, gs: 100, sol: null }), [])
  assert.deepEqual(ids(evaluate({ fuel: 15 }, rt, { now: 35 * MIN, gpsOk: true, gs: 100, sol: null })), ['fuel'])
  // desligado não dispara mais
  assert.deepEqual(evaluate({ fuel: 0 }, rt, { now: 200 * MIN, gpsOk: true, gs: 100, sol: null }), [])
})

test('waypoint: uma vez por waypoint, só em movimento', () => {
  const rt = createRuntime()
  const cfg = { wpt: 5, gps: false }
  assert.deepEqual(evaluate(cfg, rt, { now: 0, gpsOk: true, gs: 120, sol: sol(6, 0) }), [])
  // parado no pátio do próprio aeródromo: não avisa
  assert.deepEqual(evaluate(cfg, rt, { now: 1, gpsOk: true, gs: 0, sol: sol(0.1, 0) }), [])
  const a = evaluate(cfg, rt, { now: 2, gpsOk: true, gs: 120, sol: sol(4.96, 0) })
  assert.deepEqual(a, [{ id: 'wpt', text: 'SBGO 5.0NM', sticky: false }])
  assert.deepEqual(evaluate(cfg, rt, { now: 3, gpsOk: true, gs: 120, sol: sol(3, 0) }), [])
  // waypoint seguinte dispara de novo
  const next = { index: 1, wpt: { id: 'SBUL' }, dist: 4, xte: 0 }
  assert.deepEqual(ids(evaluate(cfg, rt, { now: 4, gpsOk: true, gs: 120, sol: next })), ['wpt'])
})

test('fora da rota: dispara no limite, com lado, e só rearma ao voltar', () => {
  const rt = createRuntime()
  const cfg = { wpt: 0, xte: 2, gps: false }
  assert.deepEqual(evaluate(cfg, rt, { now: 0, gpsOk: true, gs: 120, sol: sol(40, 1.9) }), [])
  const a = evaluate(cfg, rt, { now: 1, gpsOk: true, gs: 120, sol: sol(40, -2.14) })
  assert.deepEqual(a, [{ id: 'xte', text: 'FORA DA ROTA 2.1NM E', sticky: false }])
  assert.deepEqual(evaluate(cfg, rt, { now: 2, gpsOk: true, gs: 120, sol: sol(40, -3) }), [])
  // oscilar perto do limite não repete o alerta
  assert.deepEqual(evaluate(cfg, rt, { now: 3, gpsOk: true, gs: 120, sol: sol(40, -1.8) }), [])
  assert.deepEqual(evaluate(cfg, rt, { now: 4, gpsOk: true, gs: 120, sol: sol(40, -2.2) }), [])
  // voltou para a rota e saiu de novo
  evaluate(cfg, rt, { now: 5, gpsOk: true, gs: 120, sol: sol(40, 0.5) })
  assert.match(evaluate(cfg, rt, { now: 6, gpsOk: true, gs: 120, sol: sol(40, 2.5) })[0].text, /2\.5NM D$/)
})

test('GPS perdido: só após 10 s sem posição, some quando volta, não repete com sinal oscilando', () => {
  const S = 1000
  const rt = createRuntime()
  const cfg = { wpt: 0, gps: true }
  const step = (t, gpsOk) => {
    const fresh = evaluate(cfg, rt, { now: t * S, gpsOk, gs: 0, sol: null })
    return { fresh: ids(fresh), shown: present(rt, fresh, t * S) }
  }
  // nunca teve posição: nada
  assert.deepEqual(step(0, false).fresh, [])
  step(1, true)
  // perde por 9 s: ainda nada; aos 10 s avisa uma vez e vibra uma vez
  for (let t = 2; t <= 10; t++) assert.deepEqual(step(t, false).fresh, [], 't=' + t)
  const fired = step(12, false)
  assert.deepEqual(fired.fresh, ['gps'])
  assert.equal(fired.shown.buzz, true)
  let buzzes = 0
  for (let t = 13; t <= 60; t++) {
    const r = step(t, false)
    assert.deepEqual(r.fresh, [])
    if (r.shown.buzz) buzzes++
  }
  assert.equal(buzzes, 0)
  // posição volta: o aviso sai da tela na hora
  rt.active = { id: 'gps', text: 'GPS PERDIDO', sticky: false, since: 60 * S, lastBuzz: 60 * S }
  assert.equal(step(61, true).shown.active, null)
  // sinal oscilando (volta e cai a cada poucos segundos): nenhum aviso novo
  for (let t = 62; t <= 120; t++) assert.deepEqual(step(t, t % 6 < 3).fresh, [], 't=' + t)
  // 30 s firmes com posição rearmam; nova perda longa avisa de novo
  for (let t = 121; t <= 152; t++) step(t, true)
  for (let t = 153; t <= 162; t++) assert.deepEqual(step(t, false).fresh, [])
  assert.deepEqual(step(163, false).fresh, ['gps'])
  // desligado nas opções: nunca avisa
  const off = createRuntime()
  evaluate({ gps: false }, off, { now: 0, gpsOk: true, gs: 0, sol: null })
  assert.deepEqual(evaluate({ gps: false }, off, { now: 60 * S, gpsOk: false, gs: 0, sol: null }), [])
})

test('exibição: um por vez, os comuns somem sozinhos, tanque fica até tocar', () => {
  const rt = createRuntime()
  let r = present(rt, [{ id: 'wpt', text: 'A', sticky: false }, { id: 'fuel', text: 'B', sticky: true }], 0)
  assert.equal(r.active.text, 'A')
  assert.ok(r.buzz)
  r = present(rt, [], 4000)
  assert.equal(r.active.text, 'A')
  assert.ok(!r.buzz)
  // aos 8 s o primeiro sai e entra o do tanque
  r = present(rt, [], 8000)
  assert.equal(r.active.text, 'B')
  assert.ok(r.buzz)
  // continua na tela e vibra de novo a cada 10 s
  r = present(rt, [], 17000)
  assert.equal(r.active.text, 'B')
  assert.ok(!r.buzz)
  r = present(rt, [], 18000)
  assert.ok(r.buzz)
  dismiss(rt)
  assert.equal(present(rt, [], 19000).active, null)
})
