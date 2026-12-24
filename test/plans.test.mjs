import assert from 'node:assert/strict'
import { test } from 'node:test'

import { emptyRoute, solve } from '../lib/nav.js'
import {
  addPoint, autoName, createPlan, deletePlan, MAX_PLANS, MAX_PTS, movePointUp, openPlan, planDist,
  removePoint, renamePlan, resumeIndex, reversePlan,
} from '../lib/plans.js'

// quatro pontos em linha, de sul para norte, 60 NM entre cada um
const A = { id: 'AAAA', la: -20, lo: -48, name: 'Alfa' }
const B = { id: 'BBB', la: -19, lo: -48, name: 'Bravo VOR', dv: -21 }
const Cc = { id: 'CHARL', la: -18, lo: -48, name: 'Fixo' }
const D = { id: 'DDDD', la: -17, lo: -48, name: 'Delta' }
const ids = (p) => p.pts.map((w) => w.id).join(' ')

test('plano: criar, nome automático, editar pontos, inverter, renomear e apagar', () => {
  const plans = []
  const i = createPlan(plans, [A, B])
  assert.equal(i, 0)
  const p = plans[0]
  assert.equal(p.name, 'AAAA-BBB')
  assert.equal(p.pts[1].dv, -21) // VOR guarda a declinação
  assert.equal(p.pts[0].nm, 'Alfa')
  addPoint(p, Cc)
  addPoint(p, D)
  assert.equal(p.name, 'AAAA-DDDD')
  assert.ok(Math.abs(planDist(p) - 180) < 1)
  movePointUp(p, 2)
  assert.equal(ids(p), 'AAAA CHARL BBB DDDD')
  movePointUp(p, 0) // o primeiro não sobe
  assert.equal(ids(p), 'AAAA CHARL BBB DDDD')
  removePoint(p, 1)
  assert.equal(ids(p), 'AAAA BBB DDDD')
  reversePlan(p)
  assert.equal(ids(p), 'DDDD BBB AAAA')
  assert.equal(p.name, 'DDDD-AAAA')
  renamePlan(p, '  travessia do cerrado longa ')
  assert.equal(p.name, 'TRAVESSIA DO CER')
  reversePlan(p)
  assert.equal(p.name, 'TRAVESSIA DO CER') // nome escolhido não muda
  renamePlan(p, '')
  assert.equal(p.name, 'AAAA-DDDD') // vazio volta ao automático
  assert.equal(autoName([]), 'PLANO NOVO')
  createPlan(plans, [])
  assert.equal(plans[1].name, 'PLANO NOVO')
  deletePlan(plans, 0)
  assert.equal(plans.length, 1)
  assert.equal(plans[0].name, 'PLANO NOVO')
})

test('plano: limites de quantidade', () => {
  const plans = []
  for (let i = 0; i < MAX_PLANS; i++) assert.equal(createPlan(plans, [A]), i)
  assert.equal(createPlan(plans, [A]), -1)
  const p = plans[0]
  while (p.pts.length < MAX_PTS) assert.equal(addPoint(p, B), true)
  assert.equal(addPoint(p, B), false)
})

test('de onde estou: escolhe o próximo ponto pela perna mais próxima', () => {
  const pts = [A, B, Cc, D]
  assert.equal(resumeIndex(pts, -20.5, -48), 0) // antes do início: vai ao primeiro
  assert.equal(resumeIndex(pts, -19.6, -48.05), 1) // na primeira perna
  assert.equal(resumeIndex(pts, -18.4, -47.9), 2) // na segunda perna, um pouco ao lado
  assert.equal(resumeIndex(pts, -17.2, -48), 3) // na última perna
  assert.equal(resumeIndex(pts, -16.5, -48), 3) // passou do destino
  assert.equal(resumeIndex(pts, -19.0, -48.3), 2) // ao lado de B: segue para o ponto seguinte
  assert.equal(resumeIndex([A], -10, -40), 0)
})

test('abrir plano: do início ou de onde estou; o plano guardado não é alterado', () => {
  const plans = []
  createPlan(plans, [A, B, Cc, D])
  const p = plans[0]
  const pos = { la: -18.5, lo: -48.02 }
  const st = emptyRoute()
  st.route = [{ id: 'VELHO', la: 0, lo: 0 }]

  openPlan(st, p, pos, 'start')
  assert.equal(st.route.length, 4)
  assert.equal(st.act, 0)
  assert.equal(solve(st, pos.la, pos.lo).wpt.id, 'AAAA')

  openPlan(st, p, pos, 'here')
  assert.equal(st.act, 2)
  const sol = solve(st, pos.la, pos.lo)
  assert.equal(sol.wpt.id, 'CHARL')
  assert.ok(Math.abs(sol.xte) < 0.01) // a perna ativa começa na posição atual

  openPlan(st, p, null, 'here') // sem GPS: começa do início
  assert.equal(st.act, 0)

  st.route[0].id = 'MUDOU'
  st.route.pop()
  assert.equal(ids(p), 'AAAA BBB CHARL DDDD')
})

// ---- sincronização com o celular (lib/sync.js)
import { applyCfg, cfgOf, cleanCfg, exportPlans, importPlans, parseDoc, parsePoints, reconcile } from '../lib/sync.js'

test('celular: pontos digitados viram códigos; planos vão e voltam', () => {
  assert.deepEqual(parsePoints(' sbbr, bsi-SBUL\n charl '), ['SBBR', 'BSI', 'SBUL', 'CHARL'])
  assert.deepEqual(parsePoints(''), [])
  const base = { AAAA: A, BBB: B, CHARL: Cc, DDDD: D }
  const find = (id) => base[id] || null
  const plans = []
  createPlan(plans, [A, B, D])
  createPlan(plans, [Cc])
  renamePlan(plans[1], 'treino')
  const list = exportPlans(plans)
  assert.deepEqual(list, [{ name: '', pts: 'AAAA BBB DDDD' }, { name: 'TREINO', pts: 'CHARL' }])
  const back = importPlans(list, find)
  assert.deepEqual(back.missing, [])
  assert.deepEqual(back.plans, plans)
  // código desconhecido fica de fora e é avisado, uma vez só
  const bad = importPlans([{ name: '', pts: 'AAAA XXXX DDDD XXXX' }, { name: '', pts: '' }], find)
  assert.deepEqual(bad.missing, ['XXXX'])
  assert.equal(bad.plans[0].name, 'AAAA-DDDD')
  assert.equal(bad.plans[0].pts.length, 2)
  assert.equal(bad.plans[1].name, 'PLANO NOVO')
  assert.deepEqual(importPlans(null, find), { plans: [], missing: [] })
})

test('celular: vale o lado editado por último; configurações são validadas', () => {
  const phone = { ts: 200, list: [] }
  assert.deepEqual(reconcile(phone, { ts: 300, list: [1] }), { store: { ts: 300, list: [1] } })
  assert.deepEqual(reconcile(phone, { ts: 100, list: [1] }), { reply: phone })
  assert.deepEqual(reconcile(phone, { ts: 200, list: [1] }), {})
  assert.deepEqual(reconcile({ ts: 0 }, { ts: 1, list: [] }), { store: { ts: 1, list: [] } }) // primeira vez
  assert.deepEqual(parseDoc('lixo', { ts: 0 }), { ts: 0 })
  assert.deepEqual(parseDoc('{"ts":5,"list":[]}', null), { ts: 5, list: [] })

  const st = { al: { fuel: 30, wpt: 2, xte: 0, gps: false }, mag: false, heli: true, fix: true, awy: false, wac: false }
  assert.deepEqual(cfgOf(st), { fuel: 30, wpt: 2, xte: 0, gps: false, mag: false, heli: true, fix: true, awy: false, wac: false })
  assert.deepEqual(cleanCfg({ fuel: '45', wpt: 7, xte: 'x', gps: 0 }), { fuel: 45, wpt: 5, xte: 0, gps: false, mag: true, heli: true, fix: true, awy: true, wac: true })
  applyCfg(st, { fuel: 15, wpt: 10, xte: 2, gps: true, mag: true, heli: false, fix: false, awy: true, wac: true })
  assert.deepEqual(cfgOf(st), { fuel: 15, wpt: 10, xte: 2, gps: true, mag: true, heli: false, fix: false, awy: true, wac: true })
})

test('aerovias de baixa embutidas: leitura e recorte por área', async () => {
  const { readFileSync } = await import('node:fs')
  const { createAirways } = await import('../lib/airways.js')
  const { AWY_INFO } = await import('../lib/awyinfo.js')
  const buf = readFileSync(new URL('../assets/common.r/raw/awy.bin', import.meta.url))
  const awy = createAirways(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  assert.equal(awy.count, AWY_INFO.trechos)
  assert.ok(awy.count > 500)
  const all = []
  awy.segments(-40, 12, -80, -25, (s) => all.push(s))
  assert.equal(all.length, awy.count)
  assert.equal(new Set(all.map((s) => s.name)).size, AWY_INFO.aerovias)
  assert.ok(all.every((s) => /^[A-Z]{1,2}\d{1,3}[A-Z]?$/.test(s.name)), 'nomes de aerovia')
  assert.ok(all.every((s) => s.la1 > -40 && s.la1 < 12 && s.lo1 > -80 && s.lo1 < -25))
  assert.ok(all.some((s) => s.conv) && all.some((s) => !s.conv))
  // só os trechos perto de Brasília
  const near = []
  awy.segments(-16.5, -15.5, -48.5, -47.5, (s) => near.push(s))
  assert.ok(near.length > 0 && near.length < 60)
})
