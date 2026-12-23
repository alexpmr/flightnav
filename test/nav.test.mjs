import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { createBasemap, L_COAST, L_STATE } from '../lib/basemap.js'
import { createDb, F_FIX, F_HELI, F_NOT_RUNWAY, F_PUBLIC, F_VOR } from '../lib/db.js'
import { angDiff, bearing, crossTrack, distNm, fmtDeg, fmtDist, fmtEte } from '../lib/geo.js'
import { activate, addWpt, createTracker, directTo, emptyRoute, hasFix, pushFix, removeWpt, solve } from '../lib/nav.js'
import { corridorTiles, keyFromFile, latToPx, lonToPx, pxToLat, pxToLon, tileBounds3857, tileFile, visibleTiles } from '../lib/tiles.js'
import { declination } from '../lib/wmm.js'
import { layersFor, wacUrl } from '../lib/wms.js'

const buf = readFileSync(new URL('../assets/common.r/raw/apt.bin', import.meta.url))
const db = createDb(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`)

const SBBR = db.get(db.findIdent('SBBR'))
const SBSP = db.get(db.findIdent('SBSP'))
const SBGO = db.get(db.findIdent('SBGO'))

test('base: todos os aeródromos da ANAC, ordenados e localizáveis', () => {
  assert.ok(db.count > 4000)
  for (let i = 1; i < db.count; i++) assert.ok(db.get(i - 1).id < db.get(i).id)
  near(SBBR.la, -15.871, 0.01)
  near(SBBR.lo, -47.919, 0.01)
  near(SBBR.el, 3497, 30)
  assert.equal(SBBR.uf, 'DF')
  assert.ok(SBBR.fl & F_PUBLIC)
  assert.equal(db.findIdent('ZZZZ'), -1)
})

test('base: busca por código, nome e município', () => {
  assert.equal(db.search('sbbr', 5)[0].id, 'SBBR')
  assert.ok(db.search('SBB', 20).every((a) => a.id.startsWith('SBB')))
  assert.ok(db.search('GOIANIA', 20).some((a) => a.id === 'SBGO'))
  assert.deepEqual(db.search('', 5), [])
})

test('base: mais próximos em ordem de distância', () => {
  const list = db.nearest(SBBR.la, SBBR.lo, 10)
  assert.equal(list[0].id, 'SBBR')
  for (let i = 1; i < list.length; i++) {
    assert.ok(distNm(SBBR.la, SBBR.lo, list[i - 1].la, list[i - 1].lo) <= distNm(SBBR.la, SBBR.lo, list[i].la, list[i].lo) + 0.2)
  }
  assert.ok(db.nearest(SBBR.la, SBBR.lo, 10, F_PUBLIC).every((a) => a.fl & F_PUBLIC))
})

test('geometria: distância e rumo conhecidos', () => {
  // SBBR -> SBSP: cerca de 471 NM, rumo verdadeiro próximo de 171 graus
  near(distNm(SBBR.la, SBBR.lo, SBSP.la, SBSP.lo), 471, 3)
  near(bearing(SBBR.la, SBBR.lo, SBSP.la, SBSP.lo), 171, 2)
  near(distNm(0, 0, 0, 1), 60.04, 0.05)
  near(bearing(0, 0, 1, 0), 0, 1e-9)
  near(bearing(0, 0, 0, 1), 90, 1e-9)
  assert.equal(angDiff(350, 10), -20)
  assert.equal(angDiff(10, 350), 20)
})

test('geometria: desvio lateral com sinal', () => {
  // perna para o norte; aeronave 1 NM a leste -> à direita da rota
  const r = crossTrack(0, 0, 1, 0, 0.5, 1 / 60.04)
  near(r.xte, 1, 0.01)
  near(r.atd, 30, 0.1)
  near(crossTrack(0, 0, 1, 0, 0.5, -1 / 60.04).xte, -1, 0.01)
})

test('formatação', () => {
  assert.equal(fmtDeg(4.6), '005°')
  assert.equal(fmtDeg(359.7), '000°')
  assert.equal(fmtDist(73.34), '73.3NM')
  assert.equal(fmtDist(471.2), '471NM')
  assert.equal(fmtEte(42 / 60 + 52 / 3600), '42:52')
  assert.equal(fmtEte(1.5), '1h30')
  assert.equal(fmtEte(null), '--:--')
})

test('declinação magnética no Brasil (WMM2025)', () => {
  near(declination(-15.87, -47.92, 0, 2026.97), -22.16, 0.05)
  near(declination(-3.0, -60.0, 0, 2026.97), -17.06, 0.05)
})

test('rastreador: velocidade e rumo a partir das posições', () => {
  const tr = createTracker()
  // 120 kt para o leste no equador: 1/30 NM por segundo
  for (let s = 0; s <= 10; s++) pushFix(tr, 0, (s * (120 / 3600)) / 60.04, s * 1000)
  near(tr.gs, 120, 1)
  near(tr.trk, 90, 0.5)
  assert.ok(hasFix(tr, 10500))
  assert.ok(!hasFix(tr, 20000))
})

test('rastreador: parado não inventa rumo', () => {
  const tr = createTracker()
  for (let s = 0; s <= 8; s++) pushFix(tr, -15.87 + (s % 2) * 1e-6, -47.92, s * 1000)
  assert.equal(tr.trk, null)
  assert.ok(tr.gs < 1)
})

test('rota: Direct-to, solução do HSI e sequenciamento', () => {
  const st = emptyRoute()
  const pos = { la: SBBR.la, lo: SBBR.lo }
  addWpt(st, SBGO, pos)
  addWpt(st, SBSP, pos)
  assert.equal(st.act, 0)
  let s = solve(st, pos.la, pos.lo, 120)
  assert.equal(s.wpt.id, 'SBGO')
  near(s.xte, 0, 0.01)
  near(s.dtk, s.brg, 0.01)
  near(s.ete, s.dist / 120, 1e-9)
  near(s.radial, (s.brg + 180) % 360, 1)
  assert.ok(s.total > s.dist + 400)

  // 2 NM à direita da rota, a meio caminho
  const mid = { la: (SBBR.la + SBGO.la) / 2, lo: (SBBR.lo + SBGO.lo) / 2 }
  const off = { la: mid.la + 2 / 60, lo: mid.lo - 0.5 / 60 }
  s = solve(st, off.la, off.lo, 120)
  assert.ok(Math.abs(s.xte) > 1 && Math.abs(s.xte) < 3)
  // o curso desejado continua sendo o da perna, não o rumo direto
  near(s.dtk, bearing(SBBR.la, SBBR.lo, SBGO.la, SBGO.lo), 1)

  // sobre SBGO: passa para SBSP, e a perna nova começa em SBGO
  s = solve(st, SBGO.la, SBGO.lo + 0.001, 120)
  assert.ok(s.sequenced)
  assert.equal(s.wpt.id, 'SBSP')
  assert.ok(s.last)
  near(st.from.la, SBGO.la, 1e-9)

  // no destino não há para onde sequenciar
  s = solve(st, SBSP.la, SBSP.lo, 120)
  assert.ok(!s.sequenced)
  assert.equal(solve(emptyRoute(), 0, 0, 100), null)
})

test('rota: remover e reativar waypoints', () => {
  const st = emptyRoute()
  const pos = { la: -16, lo: -48 }
  ;[SBBR, SBGO, SBSP].forEach((w) => addWpt(st, w, pos))
  activate(st, 2, pos)
  removeWpt(st, 0, pos)
  assert.equal(st.act, 1)
  assert.equal(st.route[st.act].id, 'SBSP')
  removeWpt(st, 1, pos)
  assert.equal(st.route[st.act].id, 'SBGO')
  removeWpt(st, 0, pos)
  assert.equal(st.route.length, 0)
  assert.equal(st.from, null)
})

test('tiles: projeção, cobertura da tela e corredor da rota', () => {
  near(pxToLat(latToPx(-15.87, 9), 9), -15.87, 1e-9)
  near(pxToLon(lonToPx(-47.92, 9), 9), -47.92, 1e-9)
  const vis = visibleTiles(-15.87, -47.92, 9, 480, 480)
  assert.ok(vis.length >= 4 && vis.length <= 9)
  assert.ok(vis.every((t) => t.sx > -256 && t.sx < 480 && t.sy > -256 && t.sy < 480))
  assert.equal(keyFromFile('data://download/' + tileFile(9, 187, 278)), '9_187_278')
  const cor = corridorTiles([SBBR, SBGO], [8, 9], 160)
  assert.ok(cor.length > 10 && cor.length <= 160)
  assert.equal(new Set(cor.map(String)).size, cor.length)
  const b = tileBounds3857(0, 0, 0)
  near(b[0], -20037508.34, 0.01)
  near(b[3], 20037508.34, 0.01)
})

test('WMS: escolhe as cartas WAC que cobrem o tile', () => {
  const t = visibleTiles(-15.87, -47.92, 9, 10, 10)[0]
  assert.deepEqual(layersFor(t.z, t.x, t.y), ['ICA:WAC_3140_BRASILIA'])
  const url = wacUrl(t.z, t.x, t.y)
  assert.match(url, /srs=EPSG:3857/)
  assert.match(url, /layers=ICA:WAC_3140_BRASILIA&bbox=-?\d/)
  // meio do Atlântico: sem carta
  const sea = visibleTiles(-20, -10, 9, 10, 10)[0]
  assert.equal(wacUrl(sea.z, sea.x, sea.y), null)
})

test('VORs: frequência, declinação da estação, busca e filtros', () => {
  const vors = []
  for (let i = 0; i < db.count; i++) if (db.get(i).fl & F_VOR) vors.push(db.get(i))
  assert.ok(vors.length >= 60 && vors.length <= 90, 'VORs na base: ' + vors.length)
  for (const v of vors) {
    assert.equal(v.id.length, 3)
    assert.ok(v.freq >= 108 && v.freq <= 118, v.id + ' ' + v.freq)
    assert.ok(v.dv <= -5 && v.dv >= -26, v.id + ' declinação ' + v.dv)
  }
  const cgo = db.get(db.findIdent('CGO'))
  assert.equal(cgo.freq, 116.9)
  assert.equal(cgo.name, 'CONGONHAS')
  // fica ao lado do aeroporto de Congonhas
  assert.ok(distNm(cgo.la, cgo.lo, SBSP.la, SBSP.lo) < 2)
  // declinação publicada da estação bate com o modelo dentro de poucos graus
  assert.ok(Math.abs(cgo.dv - declination(cgo.la, cgo.lo, 0, 2026.97)) < 3)
  assert.equal(db.search('CGO', 5)[0].id, 'CGO')
  // nunca aparecem como local de pouso
  assert.ok(db.nearest(cgo.la, cgo.lo, 10, 0, F_VOR).every((a) => !(a.fl & F_VOR)))
  assert.equal(db.nearest(cgo.la, cgo.lo, 1)[0].id, 'CGO')
  assert.ok(db.nearest(cgo.la, cgo.lo, 5, F_PUBLIC).every((a) => !(a.fl & F_VOR)))
  // no mapa entram junto com os públicos, antes dos privados
  const box = db.inBox(cgo.la - 0.3, cgo.la + 0.3, cgo.lo - 0.3, cgo.lo + 0.3, 5)
  assert.ok(box.some((a) => a.id === 'CGO'))
})

test('VOR na rota leva a declinação da estação', () => {
  const st = emptyRoute()
  addWpt(st, db.get(db.findIdent('CGO')), { la: -23, lo: -46 })
  addWpt(st, SBSP, null)
  assert.equal(typeof st.route[0].dv, 'number')
  assert.equal(st.route[1].dv, undefined)
})

test('emergência: Direct-to entra antes do ativo e preserva a rota', () => {
  const st = emptyRoute()
  const A = { id: 'AAAA', la: -16, lo: -48 }
  const B = { id: 'BBBB', la: -17, lo: -48 }
  const X = { id: 'XXXX', la: -16.5, lo: -47.5, name: 'DESVIO' }
  const pos = { la: -16.4, lo: -48 }
  addWpt(st, A, null)
  addWpt(st, B, null)
  activate(st, 1, pos)
  directTo(st, X, pos)
  assert.deepEqual(st.route.map((w) => w.id), ['AAAA', 'XXXX', 'BBBB'])
  assert.equal(st.route[st.act].id, 'XXXX')
  assert.deepEqual(st.from, pos)
  // repetir o mesmo destino não duplica
  directTo(st, X, { la: -16.45, lo: -47.8 })
  assert.deepEqual(st.route.map((w) => w.id), ['AAAA', 'XXXX', 'BBBB'])
  assert.deepEqual(st.from, { la: -16.45, lo: -47.8 })
  // rota vazia: vira o único waypoint
  const e = emptyRoute()
  directTo(e, X, pos)
  assert.equal(e.route.length, 1)
  assert.equal(e.act, 0)
  assert.equal(solve(e, pos.la, pos.lo, 120).wpt.id, 'XXXX')
  // rota já concluída (ativo além do fim)
  const done = emptyRoute()
  addWpt(done, A, null)
  done.act = 1
  directTo(done, X, pos)
  assert.equal(done.route[done.act].id, 'XXXX')
})

test('pistas: públicos têm comprimento e piso vindos do DECEA', () => {
  const sbbr = db.get(db.findIdent('SBBR'))
  assert.equal(sbbr.len, 3300)
  assert.equal(sbbr.rwy, 11)
  assert.ok(sbbr.fl & 2)
  assert.equal(db.get(db.findIdent('SBSP')).len, 1883)
  let pub = 0
  let semPista = 0
  for (let i = 0; i < db.count; i++) {
    const a = db.get(i)
    if (!(a.fl & F_PUBLIC)) continue
    pub++
    if (!a.len) semPista++
    else assert.ok(a.len >= 300 && a.len <= 5000, a.id + ' ' + a.len)
  }
  assert.ok(semPista <= 10, semPista + ' públicos sem pista de ' + pub)
})

test('mapa de fundo: linhas e cidades recortadas pelo retângulo', () => {
  const b = readFileSync(new URL('../assets/common.r/raw/map.bin', import.meta.url))
  const map = createBasemap(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
  assert.ok(map.nLines > 1000 && map.nPlaces > 300)
  // Rio de Janeiro: tem litoral, e todo ponto devolvido fica perto do retângulo
  const types = {}
  let pts = 0
  map.lines(-23.5, -22.3, -44, -42.5, (type, n, lon, lat) => {
    types[type] = true
    for (let i = 0; i < n; i++) {
      pts++
      assert.ok(lon(i) > -47 && lon(i) < -39.5 && lat(i) > -26.5 && lat(i) < -19.5)
    }
  })
  assert.ok(types[L_COAST] && pts > 50)
  // interior de Goiás: nenhum litoral, mas há divisa de estado por perto
  const inland = {}
  map.lines(-17, -14.5, -49.5, -46.5, (type) => (inland[type] = true))
  assert.ok(!inland[L_COAST] && inland[L_STATE])
  // alto-mar: nada
  let n = 0
  map.lines(-20, -19, -32, -31, () => n++)
  assert.equal(n, 0)
  // cidades: só as maiores no nível 0; Brasília aparece
  const big = map.places(-35, 6, -75, -30, 0)
  assert.ok(big.length >= 5 && big.length < 80)
  assert.ok(map.places(-16.5, -15, -48.5, -47, 2).some((c) => c.name === 'BRASILIA'))
})

test('helipontos e fixos: marcados, filtráveis e depois das pistas', () => {
  let heli = 0
  let fix = 0
  for (let i = 0; i < db.count; i++) {
    const a = db.get(i)
    if (a.fl & F_HELI) heli++
    if (a.fl & F_FIX) fix++
    if (a.fl & (F_HELI | F_FIX)) assert.equal(a.fl & F_PUBLIC, 0)
    if (a.fl & F_FIX) assert.equal(a.fl & F_HELI, 0)
  }
  assert.ok(heli > 1500, 'helipontos: ' + heli)
  assert.ok(fix > 3000, 'fixos: ' + fix)
  // centro de São Paulo: sem filtro a lista é quase toda de helipontos; filtrando, só pistas
  assert.ok(db.nearest(-23.59, -46.68, 15).filter((a) => a.fl & F_HELI).length >= 10)
  assert.ok(db.nearest(-23.59, -46.68, 15, 0, F_NOT_RUNWAY).every((a) => !(a.fl & F_NOT_RUNWAY)))
  assert.ok(db.nearest(-23.59, -46.68, 15, F_HELI).every((a) => a.fl & F_HELI))
  // no mapa as pistas vêm antes, para não serem cortadas pelo limite
  const box = db.inBox(-23.75, -23.45, -46.85, -46.5, 500)
  const first = box.findIndex((a) => a.fl & (F_HELI | F_FIX))
  assert.ok(first > 0)
  assert.ok(box.slice(first).every((a) => a.fl & (F_HELI | F_FIX)))
  assert.ok(db.inBox(-23.75, -23.45, -46.85, -46.5, 500, F_HELI | F_FIX).every((a) => !(a.fl & (F_HELI | F_FIX))))
  // busca: SBSP vem antes de qualquer heliponto ou fixo; um fixo é achado pelo nome
  assert.equal(db.search('SBSP', 5)[0].id, 'SBSP')
  const f = db.search('TOKIM', 3)[0]
  assert.equal(f.id, 'TOKIM')
  assert.ok(f.fl & F_FIX)
  assert.ok(Math.abs(f.la + 21.9245) < 0.001 && Math.abs(f.lo + 44.1927) < 0.001)
})

test('versão mostrada no app acompanha o app.json; abertura é a primeira página', async () => {
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'))
  const { VERSION } = await import('../lib/version.js')
  assert.equal(VERSION, app.app.version.name)
  assert.equal(app.targets.common.module.page.pages[0], 'page/splash/index')
})

test('resumo da tela Sobre bate com a base embutida', async () => {
  const { DB_INFO } = await import('../lib/dbinfo.js')
  const n = { aerodromos: 0, publicos: 0, helipontos: 0, vors: 0, fixos: 0 }
  for (let i = 0; i < db.count; i++) {
    const f = db.get(i).fl
    if (f & F_VOR) n.vors++
    else if (f & F_HELI) n.helipontos++
    else if (f & F_FIX) n.fixos++
    else {
      n.aerodromos++
      if (f & F_PUBLIC) n.publicos++
    }
  }
  for (const k in n) assert.equal(DB_INFO[k], n[k], k)
  assert.match(DB_INFO.deceaEmenda, /^\d{4}-\d{2}-\d{2}$/)
  assert.match(DB_INFO.anac, /^\d{4}-\d{2}-\d{2}$/)
})
