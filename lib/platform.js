// Ligação com o Zepp OS: arquivos, armazenamento, sensores e tela.
// Tudo o que depende do relógio fica aqui; o restante de lib/ é JavaScript puro.

import { getDeviceInfo } from '@zos/device'
import { pauseDropWristScreenOff, pausePalmScreenOff, setPageBrightTime } from '@zos/display'
import { closeSync, O_RDONLY, openAssetsSync, readSync, statAssetsSync } from '@zos/fs'
import { back } from '@zos/router'
import { Compass, Geolocation } from '@zos/sensor'
import { LocalStorage } from '@zos/storage'

import { createAirways } from './airways.js'
import { createBasemap } from './basemap.js'
import { createDb } from './db.js'
import { addFlight, createLogRuntime, identNear, resumeLog, updateLog } from './flightlog.js'
import { createTracker, emptyRoute } from './nav.js'
import { applyCfg, cfgOf, exportPlans, importPlans } from './sync.js'
import { declination } from './wmm.js'

const KEY_STATE = 'fn_state'
const KEY_TILES = 'fn_tiles'
const KEY_LOG = 'fn_log'
const KEY_CUR = 'fn_cur'
const KEY_PLANS = 'fn_plans'
const KEY_SYNC = 'fn_sync'
const SYNC_GAP_MS = 15000
const SYNC_TIMEOUT_MS = 10000
const CUR_SAVE_MS = 30000

function globals() {
  return getApp()._options.globalData
}

let storage = null
function store() {
  if (!storage) storage = new LocalStorage()
  return storage
}

export function screen() {
  const d = getDeviceInfo()
  return { w: d.width, h: d.height }
}

export function getDb() {
  const g = globals()
  if (g.db) return g.db
  const path = 'raw/apt.bin'
  const size = statAssetsSync({ path }).size
  const buffer = new ArrayBuffer(size)
  const fd = openAssetsSync({ path, flag: O_RDONLY })
  readSync({ fd, buffer })
  closeSync({ fd })
  g.db = createDb(buffer)
  return g.db
}

/** Mapa de fundo vetorial embutido; null se o arquivo não puder ser lido. */
export function getBasemap() {
  const g = globals()
  if (g.basemap !== undefined && g.basemap !== null) return g.basemap || null
  try {
    const path = 'raw/map.bin'
    const size = statAssetsSync({ path }).size
    const buffer = new ArrayBuffer(size)
    const fd = openAssetsSync({ path, flag: O_RDONLY })
    readSync({ fd, buffer })
    closeSync({ fd })
    g.basemap = createBasemap(buffer)
  } catch (e) {
    g.basemap = false
  }
  return g.basemap || null
}

/** Aerovias de baixa embutidas; null se o arquivo não puder ser lido. */
export function getAirways() {
  const g = globals()
  if (g.airways !== undefined && g.airways !== null) return g.airways || null
  try {
    const path = 'raw/awy.bin'
    const size = statAssetsSync({ path }).size
    const buffer = new ArrayBuffer(size)
    const fd = openAssetsSync({ path, flag: O_RDONLY })
    readSync({ fd, buffer })
    closeSync({ fd })
    g.airways = createAirways(buffer)
  } catch (e) {
    g.airways = false
  }
  return g.airways || null
}

export function getTracker() {
  const g = globals()
  if (!g.tracker) g.tracker = createTracker()
  return g.tracker
}

/** Rota e preferências, persistidas entre execuções. */
export function getState() {
  const g = globals()
  if (g.state) return g.state
  let st = null
  try {
    const raw = store().getItem(KEY_STATE)
    if (raw) st = JSON.parse(raw)
  } catch (e) {
    st = null
  }
  if (!st || !Array.isArray(st.route)) st = emptyRoute()
  if (st.mag == null) st.mag = true
  if (st.zoom == null) st.zoom = 9
  if (st.wac == null) st.wac = true
  if (st.heli == null) st.heli = true
  if (st.fix == null) st.fix = true
  if (st.awy == null) st.awy = true
  g.state = st
  // retrato inicial das configurações, sem contar como edição
  const m = syncMeta()
  if (!m.snap) {
    m.snap = JSON.stringify(cfgOf(st))
    saveSyncMeta()
  }
  return st
}

export function saveState() {
  try {
    const st = getState()
    store().setItem(KEY_STATE, JSON.stringify(st))
    // configuração mudou no relógio: anota a hora, para a sincronização com o celular
    const m = syncMeta()
    const snap = JSON.stringify(cfgOf(st))
    if (snap !== m.snap) {
      if (m.snap) m.c = Date.now()
      m.snap = snap
      saveSyncMeta()
    }
  } catch (e) {
    console.log('saveState falhou: ' + e)
  }
}

/** Planos de voo guardados (ver lib/plans.js). */
export function getPlans() {
  const g = globals()
  if (g.plans) return g.plans
  let list = null
  try {
    const raw = store().getItem(KEY_PLANS)
    if (raw) list = JSON.parse(raw)
  } catch (e) {
    list = null
  }
  g.plans = Array.isArray(list) ? list.filter((p) => p && Array.isArray(p.pts)) : []
  return g.plans
}

/** `ts`: hora da edição; só a sincronização passa a do celular. */
export function savePlans(ts) {
  try {
    store().setItem(KEY_PLANS, JSON.stringify(getPlans()))
    const m = syncMeta()
    m.p = ts || Date.now()
    saveSyncMeta()
  } catch (e) {
    console.log('savePlans falhou: ' + e)
  }
}

// Horas da última edição dos planos (p) e das configurações (c), e o retrato das
// configurações (snap) para notar quando elas mudam. Ver lib/sync.js.
function syncMeta() {
  const g = globals()
  if (g.sync) return g.sync
  let m = null
  try {
    const raw = store().getItem(KEY_SYNC)
    if (raw) m = JSON.parse(raw)
  } catch (e) {
    m = null
  }
  g.sync = m && typeof m === 'object' ? m : { p: 0, c: 0, snap: '' }
  return g.sync
}

function saveSyncMeta() {
  try {
    store().setItem(KEY_SYNC, JSON.stringify(syncMeta()))
  } catch (e) {}
}

/**
 * Troca planos e configurações com o celular; vale o lado editado por último.
 * `page` é uma BasePage (tem request). Resolve com { ok, changed, missing } ou
 * { skipped } se já sincronizou há pouco; nunca rejeita.
 */
export function syncPhone(page, force) {
  const g = globals()
  const now = Date.now()
  if (!force && g.syncAt && now - g.syncAt < SYNC_GAP_MS) return Promise.resolve({ skipped: true })
  g.syncAt = now
  const m = syncMeta()
  const st = getState()
  const plans = getPlans()
  const params = {
    plans: { ts: m.p || (plans.length ? 1 : 0), list: exportPlans(plans) },
    cfg: { ts: m.c || 1, v: cfgOf(st) },
  }
  let req
  try {
    req = page.request({ method: 'sync', params }, { timeout: SYNC_TIMEOUT_MS })
  } catch (e) {
    return Promise.resolve({ ok: false })
  }
  return req
    .then((r) => {
      const out = { ok: true, changed: false, missing: [] }
      if (r && r.cfg && r.cfg.v) {
        applyCfg(st, r.cfg.v)
        m.c = r.cfg.ts
        m.snap = JSON.stringify(cfgOf(st))
        saveSyncMeta()
        saveState()
        out.changed = true
      }
      if (r && r.plans && Array.isArray(r.plans.list)) {
        const db = getDb()
        const res = importPlans(r.plans.list, (id) => {
          const i = db.findIdent(id)
          return i >= 0 ? db.get(i) : null
        })
        plans.length = 0
        res.plans.forEach((p) => plans.push(p))
        savePlans(r.plans.ts)
        out.changed = true
        out.missing = res.missing
        page.request({ method: 'sync.report', params: { missing: res.missing } }, { timeout: SYNC_TIMEOUT_MS }).catch(() => {})
      }
      return out
    })
    .catch(() => ({ ok: false }))
}

/**
 * Volta até o HSI a partir de uma página funda (ex.: depois de abrir um plano):
 * a página chama goHome(); as intermediárias chamam unwinding() ao aparecer e,
 * se der true, não desenham nada; o HSI chama arrivedHome().
 */
export function goHome() {
  globals().goHome = true
  back()
}

export function unwinding() {
  const g = globals()
  if (!g.goHome) return false
  // build e onResume podem chamar em seguida: um só back() por página
  if (!g.unwindTimer) {
    g.unwindTimer = setTimeout(() => {
      g.unwindTimer = null
      back()
    }, 30)
  }
  return true
}

export function arrivedHome() {
  globals().goHome = false
}

/** Índice das cartas já recebidas do celular: { "9_190_270": 1, ... } */
export function getTiles() {
  const g = globals()
  if (g.tiles) return g.tiles
  let t = null
  try {
    const raw = store().getItem(KEY_TILES)
    if (raw) t = JSON.parse(raw)
  } catch (e) {
    t = null
  }
  g.tiles = t && typeof t === 'object' ? t : {}
  return g.tiles
}

export function saveTiles() {
  try {
    store().setItem(KEY_TILES, JSON.stringify(getTiles()))
  } catch (e) {
    console.log('saveTiles falhou: ' + e)
  }
}

export function clearTiles() {
  globals().tiles = {}
  saveTiles()
}

/** Mantém a tela acesa enquanto a página estiver aberta. */
export function keepAwake() {
  try {
    setPageBrightTime({ brightTime: 2147483000 })
    pauseDropWristScreenOff({ duration: 0 })
    pausePalmScreenOff({ duration: 0 })
  } catch (e) {
    console.log('keepAwake: ' + e)
  }
}

function coord(sensorValue, dms, negative) {
  // O valor decimal dá a precisão; o sinal vem do hemisfério informado em DMS.
  const v = Math.abs(Number(sensorValue))
  if (dms && dms.direction) return dms.direction === negative ? -v : v
  return Number(sensorValue)
}

/** Liga GPS e bússola. `read()` devolve {la, lo} ou null sem posição válida. */
export function startSensors() {
  const geo = new Geolocation()
  geo.start()
  let compass = null
  try {
    compass = new Compass()
    compass.start()
  } catch (e) {
    compass = null
  }
  return {
    read() {
      try {
        if (geo.getStatus() !== 'A') return null
        const la = coord(geo.getLatitude(), geo.getLatitude({ format: 'DMS' }), 'S')
        const lo = coord(geo.getLongitude(), geo.getLongitude({ format: 'DMS' }), 'W')
        if (isNaN(la) || isNaN(lo) || (la === 0 && lo === 0)) return null
        return { la, lo }
      } catch (e) {
        return null
      }
    },
    /** Proa magnética da bússola, ou null se indisponível ou não calibrada. */
    compass() {
      try {
        if (!compass) return null
        if (typeof compass.getStatus === 'function' && !compass.getStatus()) return null
        const a = Number(compass.getDirectionAngle())
        return isNaN(a) ? null : a
      } catch (e) {
        return null
      }
    },
    stop() {
      try {
        geo.stop()
        if (compass) compass.stop()
      } catch (e) {}
    },
  }
}

let declCache = { la: 999, lo: 999, v: 0 }
/** Declinação magnética no ponto, recalculada só quando a posição muda de fato. */
export function declAt(la, lo) {
  if (Math.abs(la - declCache.la) > 0.25 || Math.abs(lo - declCache.lo) > 0.25) {
    declCache = { la, lo, v: declination(la, lo, 0) }
  }
  return declCache.v
}

/** Converte rumo verdadeiro para a referência escolhida (magnética ou verdadeira). */
export function refBearing(trueDeg, la, lo) {
  if (trueDeg == null) return null
  return getState().mag ? trueDeg - declAt(la, lo) : trueDeg
}

// ---- registro de voo ----

function readJson(key) {
  try {
    const raw = store().getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch (e) {
    return null
  }
}

function writeJson(key, value) {
  try {
    store().setItem(key, JSON.stringify(value))
  } catch (e) {
    console.log('gravar ' + key + ' falhou: ' + e)
  }
}

/** Voos concluídos, do mais recente para o mais antigo. */
export function getLog() {
  const g = globals()
  if (!g.log) {
    const list = readJson(KEY_LOG)
    g.log = Array.isArray(list) ? list : []
  }
  return g.log
}

export function clearLog() {
  globals().log = []
  writeJson(KEY_LOG, [])
}

function logRuntime() {
  const g = globals()
  if (g.logRt) return g.logRt
  g.logRt = createLogRuntime()
  g.logSaved = 0
  // voo que estava em andamento quando o app foi fechado
  const ident = (la, lo) => identNear(getDb(), la, lo)
  const closed = resumeLog(g.logRt, readJson(KEY_CUR), Date.now(), ident)
  if (closed) {
    addFlight(getLog(), closed)
    writeJson(KEY_LOG, getLog())
    writeJson(KEY_CUR, null)
  }
  return g.logRt
}

/** Voo em andamento ({ t0, from, dist, max, ... }) ou null. */
export function currentFlight() {
  return logRuntime().cur
}

/** Chamar a cada segundo no HSI e no mapa. */
export function tickLog(now, gpsOk) {
  const g = globals()
  const rt = logRuntime()
  const tr = getTracker()
  if (tr.la == null) return
  const r = updateLog(rt, { now, gpsOk, la: tr.la, lo: tr.lo, gs: tr.gs }, (la, lo) => identNear(getDb(), la, lo))
  if (r.event === 'landing') {
    addFlight(getLog(), r.flight)
    writeJson(KEY_LOG, getLog())
    writeJson(KEY_CUR, null)
  } else if (rt.cur && (r.event === 'takeoff' || now - g.logSaved >= CUR_SAVE_MS)) {
    // guarda o voo em andamento, para sobreviver ao fechamento do app
    g.logSaved = now
    writeJson(KEY_CUR, rt.cur)
  }
}
