// Tela de configurações no app Zepp (celular): planos de voo e ajustes do relógio.
// Tudo fica no settingsStorage; o serviço do celular (app-side) troca com o relógio.

import { OPTIONS } from '../lib/alerts.js'
import { MAX_PLANS } from '../lib/plans.js'
import { CFG_DEFAULT, cleanCfg, cleanName, parseDoc, parsePoints } from '../lib/sync.js'

const BOX = { border: '1px solid #cfd8dc', borderRadius: '10px', padding: '8px 10px', marginBottom: '12px', background: '#ffffff' }
const HINT = { fontSize: '12px', color: '#607d8b', marginBottom: '8px' }
const TITLE = { fontSize: '17px', fontWeight: 'bold', color: '#263238', margin: '14px 0 6px' }
const BTN = { fontSize: '13px', borderRadius: '18px', padding: '2px 14px', color: '#ffffff', background: '#1976d2', marginRight: '8px' }
const INPUT = { fontSize: '15px', color: '#102027' }

function when(ms) {
  if (!ms) return 'ainda não sincronizou'
  const d = new Date(ms)
  const p = (n) => (n < 10 ? '0' + n : '' + n)
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' às ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

AppSettingsPage({
  build(props) {
    const store = props.settingsStorage
    const plans = parseDoc(store.getItem('plans'), { ts: 0, list: [] })
    if (!Array.isArray(plans.list)) plans.list = []
    const cfgDoc = parseDoc(store.getItem('cfg'), { ts: 0, v: CFG_DEFAULT })
    const cfg = cleanCfg(cfgDoc.v)
    const status = parseDoc(store.getItem('status'), { ts: 0, missing: [] })

    const savePlans = () => store.setItem('plans', JSON.stringify({ ts: Date.now(), list: plans.list }))
    const saveCfg = () => store.setItem('cfg', JSON.stringify({ ts: Date.now(), v: cfg }))

    const items = []
    items.push(Text({ style: { fontSize: '20px', fontWeight: 'bold', color: '#102027' } }, 'PT2VHF Flight Nav'))
    items.push(Text({ style: HINT, paragraph: true }, 'Última sincronização: ' + when(status.ts) + '. Para sincronizar, abra no relógio Rota > Planos de voo, com o celular por perto.'))
    const missing = Array.isArray(status.missing) ? status.missing : []
    if (missing.length) {
      items.push(Text({ style: { fontSize: '13px', color: '#c62828', marginBottom: '8px' }, paragraph: true }, 'Códigos que o relógio não achou na base: ' + missing.join(', ') + '. Corrija e sincronize de novo.'))
    }

    // ---- planos de voo
    items.push(Text({ style: TITLE }, 'Planos de voo'))
    items.push(Text({ style: HINT, paragraph: true }, 'Escreva os pontos na ordem, separados por espaço: aeródromos (SBBR), VORs (BSI), fixos (5 letras) e helipontos. Nome vazio vira origem-destino.'))
    plans.list.forEach((pl, i) => {
      const n = parsePoints(pl.pts).length
      items.push(
        View({ style: BOX }, [
          TextInput({
            label: 'Nome do plano ' + (i + 1),
            value: pl.name || '',
            subStyle: INPUT,
            maxLength: 16,
            onChange: (val) => {
              pl.name = cleanName(val)
              savePlans()
            },
          }),
          TextInput({
            label: 'Pontos (' + n + ')',
            value: pl.pts || '',
            subStyle: INPUT,
            onChange: (val) => {
              pl.pts = parsePoints(val).join(' ')
              savePlans()
            },
          }),
          View({ style: { display: 'flex', flexDirection: 'row', marginTop: '6px' } }, [
            Button({
              label: 'Inverter',
              style: BTN,
              onClick: () => {
                pl.pts = parsePoints(pl.pts).reverse().join(' ')
                savePlans()
              },
            }),
            Button({
              label: 'Apagar',
              style: Object.assign({}, BTN, { background: '#c62828' }),
              onClick: () => {
                plans.list.splice(i, 1)
                savePlans()
              },
            }),
          ]),
        ])
      )
    })
    if (plans.list.length < MAX_PLANS) {
      items.push(
        Button({
          label: '+ Novo plano',
          style: Object.assign({}, BTN, { background: '#2e7d32' }),
          onClick: () => {
            plans.list.push({ name: '', pts: '' })
            savePlans()
          },
        })
      )
    }

    // ---- configurações
    items.push(Text({ style: TITLE }, 'Alertas'))
    const pick = (key, label, unit) =>
      Select({
        label,
        value: String(cfg[key]),
        options: OPTIONS[key].map((v) => ({ name: v ? v + ' ' + unit : 'Desligado', value: String(v) })),
        onChange: (val) => {
          cfg[key] = Number(val)
          saveCfg()
        },
      })
    const flag = (key, label) =>
      Toggle({
        label,
        value: !!cfg[key],
        onChange: (val) => {
          cfg[key] = !!val
          saveCfg()
        },
      })
    items.push(
      View({ style: BOX }, [
        pick('fuel', 'Troca de tanque a cada', 'min'),
        pick('wpt', 'Aviso antes do waypoint', 'NM'),
        pick('xte', 'Aviso de fora da rota', 'NM'),
        flag('gps', 'Aviso de GPS perdido'),
      ])
    )
    items.push(Text({ style: TITLE }, 'Navegação e mapa'))
    items.push(
      View({ style: BOX }, [
        flag('mag', 'Rumos magnéticos (desligado: verdadeiros)'),
        flag('heli', 'Mostrar helipontos'),
        flag('fix', 'Mostrar fixos no mapa'),
        flag('awy', 'Mostrar aerovias de baixa'),
        flag('wac', 'Cartas WAC no mapa'),
      ])
    )
    items.push(Text({ style: HINT, paragraph: true }, 'Vale o lado editado por último: se você mudar no relógio depois, é o relógio que atualiza esta tela.'))

    return View({ style: { padding: '12px 16px 40px', background: '#eceff1' } }, items)
  },
})
