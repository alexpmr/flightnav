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

test('GPS perdido: só depois de ter tido posição, uma vez por perda', () => {
  const rt = createRuntime()
  const cfg = { wpt: 0, gps: true }
  assert.deepEqual(evaluate(cfg, rt, { now: 0, gpsOk: false, gs: 0, sol: null }), [])
  evaluate(cfg, rt, { now: 1, gpsOk: true, gs: 0, sol: null })
  assert.deepEqual(ids(evaluate(cfg, rt, { now: 2, gpsOk: false, gs: 0, sol: null })), ['gps'])
  assert.deepEqual(evaluate(cfg, rt, { now: 3, gpsOk: false, gs: 0, sol: null }), [])
  evaluate(cfg, rt, { now: 4, gpsOk: true, gs: 0, sol: null })
  assert.deepEqual(ids(evaluate(cfg, rt, { now: 5, gpsOk: false, gs: 0, sol: null })), ['gps'])
  assert.deepEqual(evaluate({ gps: false }, createRuntime(), { now: 0, gpsOk: false, gs: 0, sol: null }), [])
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
