// Alertas configuráveis. Lógica pura: recebe a situação a cada segundo e devolve
// os alertas que acabaram de disparar. Quem vibra e mostra na tela é lib/alertui.js.

export const DEFAULTS = { fuel: 0, wpt: 5, xte: 0, gps: true }

// Valores oferecidos na tela de configuração; 0 = desligado.
export const OPTIONS = {
  fuel: [0, 15, 20, 30, 45, 60], // minutos entre trocas de tanque
  wpt: [0, 2, 5, 10], // NM antes do waypoint
  xte: [0, 1, 2, 5], // NM fora da rota
}

const FLYING_KT = 40 // acima disso considera decolado: começa a contar o tempo de tanque
const MOVING_KT = 20 // abaixo disso não avisa de waypoint nem de desvio (táxi, parado)
const GPS_LOST_MS = 10000 // só avisa depois de 10 s seguidos sem posição (sinal oscilando não conta)
const GPS_BACK_MS = 30000 // e só volta a avisar depois de 30 s seguidos com posição
const REARM = 0.8 // o alerta de desvio rearma ao voltar para 80% do limite

export function withDefaults(cfg) {
  const out = {}
  for (const k in DEFAULTS) out[k] = cfg && cfg[k] != null ? cfg[k] : DEFAULTS[k]
  return out
}

/** Próximo valor da lista de opções, voltando ao início no fim. */
export function cycle(key, value) {
  const list = OPTIONS[key]
  return list[(list.indexOf(value) + 1) % list.length]
}

export function createRuntime() {
  return {
    flightStart: null,
    fuelNext: null,
    fuelCfg: 0,
    wptKey: null,
    xteActive: false,
    gpsSeen: false,
    gpsLost: false, // já avisou desta perda
    gpsBadSince: null,
    gpsOkSince: null,
    queue: [], // alertas ainda não mostrados
    active: null, // alerta na tela: { id, text, sticky, since, lastBuzz }
  }
}

/**
 * inp = { now (ms), gpsOk, gs (kt), sol (resultado de nav.solve ou null) }
 * Retorna os alertas novos: [{ id, text, sticky }]. `sticky` fica até o piloto tocar.
 */
export function evaluate(cfgIn, rt, inp) {
  const cfg = withDefaults(cfgIn)
  const out = []
  const { now, gpsOk, gs, sol } = inp

  // GPS perdido: só depois de já ter tido posição e de ficar um tempo sem ela.
  // Quando a posição volta, o aviso sai da tela sozinho.
  if (gpsOk) {
    rt.gpsSeen = true
    rt.gpsBadSince = null
    if (rt.gpsOkSince == null) rt.gpsOkSince = now
    if (rt.gpsLost && now - rt.gpsOkSince >= GPS_BACK_MS) rt.gpsLost = false
    if (rt.active && rt.active.id === 'gps') rt.active = null
    rt.queue = rt.queue.filter((q) => q.id !== 'gps')
  } else {
    rt.gpsOkSince = null
    if (rt.gpsBadSince == null) rt.gpsBadSince = now
    if (cfg.gps && rt.gpsSeen && !rt.gpsLost && now - rt.gpsBadSince >= GPS_LOST_MS) {
      rt.gpsLost = true
      out.push({ id: 'gps', text: 'GPS PERDIDO', sticky: false })
    }
  }

  // Troca de tanque: conta a partir da decolagem; mudar o intervalo reinicia a contagem
  if (gpsOk && rt.flightStart == null && gs >= FLYING_KT) rt.flightStart = now
  if (cfg.fuel !== rt.fuelCfg) {
    rt.fuelCfg = cfg.fuel
    rt.fuelNext = cfg.fuel > 0 && rt.flightStart != null ? now + cfg.fuel * 60000 : null
  } else if (cfg.fuel > 0 && rt.flightStart != null && rt.fuelNext == null) {
    rt.fuelNext = rt.flightStart + cfg.fuel * 60000
  }
  if (rt.fuelNext != null && now >= rt.fuelNext) {
    while (rt.fuelNext <= now) rt.fuelNext += cfg.fuel * 60000
    out.push({ id: 'fuel', text: 'TROCAR TANQUE', sticky: true })
  }

  if (sol && gpsOk && gs >= MOVING_KT) {
    // Aproximação do waypoint: uma vez por waypoint
    const key = sol.index + ':' + sol.wpt.id
    if (cfg.wpt > 0 && sol.dist <= cfg.wpt && rt.wptKey !== key) {
      rt.wptKey = key
      out.push({ id: 'wpt', text: sol.wpt.id + ' ' + sol.dist.toFixed(1) + 'NM', sticky: false })
    }
    // Fora da rota
    const dev = Math.abs(sol.xte)
    if (cfg.xte > 0 && dev >= cfg.xte && !rt.xteActive) {
      rt.xteActive = true
      out.push({ id: 'xte', text: 'FORA DA ROTA ' + dev.toFixed(1) + 'NM ' + (sol.xte > 0 ? 'D' : 'E'), sticky: false })
    } else if (rt.xteActive && dev < cfg.xte * REARM) {
      rt.xteActive = false
    }
  }
  if (cfg.xte === 0) rt.xteActive = false

  return out
}

const SHOW_MS = 8000 // tempo na tela dos alertas que somem sozinhos
const REBUZZ_MS = 10000 // os que exigem confirmação vibram de novo neste intervalo

/**
 * Fila de exibição: um alerta por vez. Retorna { active, buzz } onde `buzz` diz
 * se é hora de vibrar. Chamado a cada segundo com os alertas novos.
 */
export function present(rt, fresh, now) {
  for (let i = 0; i < fresh.length; i++) {
    const a = fresh[i]
    // um alerta do mesmo tipo ainda na fila é substituído pelo mais novo
    const at = rt.queue.findIndex((q) => q.id === a.id)
    if (at >= 0) rt.queue[at] = a
    else rt.queue.push(a)
  }
  let buzz = false
  const cur = rt.active
  if (cur && !cur.sticky && now - cur.since >= SHOW_MS) rt.active = null
  if (!rt.active && rt.queue.length) {
    const a = rt.queue.shift()
    rt.active = { id: a.id, text: a.text, sticky: a.sticky, since: now, lastBuzz: now }
    buzz = true
  } else if (rt.active && rt.active.sticky && now - rt.active.lastBuzz >= REBUZZ_MS) {
    rt.active.lastBuzz = now
    buzz = true
  }
  return { active: rt.active, buzz }
}

/** O piloto tocou no alerta. */
export function dismiss(rt) {
  rt.active = null
}
