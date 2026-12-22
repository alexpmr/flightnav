// Serviço que roda no celular (app Zepp): baixa cartas WAC e METAR/TAF para o relógio.

import { BaseSideService, convertLib } from '@zeppos/zml/base-side'

import { tileFile, tileKey } from '../lib/tiles.js'
import { wacUrl, wxUrl } from '../lib/wms.js'

const TILE_TIMEOUT = 90000

const queue = [] // [z, x, y]
const queued = {}
let busy = false

AppSideService(
  BaseSideService({
    onInit() {},
    onRun() {},
    onDestroy() {},

    onRequest(req, res) {
      const params = req.params || {}
      if (req.method === 'tiles') {
        const list = params.tiles || []
        for (let i = 0; i < list.length; i++) {
          const k = tileKey(list[i][0], list[i][1], list[i][2])
          if (queued[k]) continue
          queued[k] = 1
          queue.push(list[i])
        }
        res(null, { queued: queue.length })
        this.pump()
      } else if (req.method === 'tiles.cancel') {
        while (queue.length) delete queued[tileKey.apply(null, queue.pop())]
        res(null, { queued: 0 })
      } else if (req.method === 'wx') {
        this.weather(params.ids || [], res)
      } else {
        res(null, { error: 'método desconhecido' })
      }
    },

    /** Um tile por vez: baixa, converte para o formato do relógio e transfere. */
    pump() {
      if (busy) return
      const t = queue.shift()
      if (!t) return
      busy = true
      const key = tileKey(t[0], t[1], t[2])
      let finished = false
      const done = (status) => {
        if (finished) return
        finished = true
        clearTimeout(watchdog)
        delete queued[key]
        // "ok" chega ao relógio como arquivo; os demais casos, como aviso
        if (status !== 'ok') this.call({ method: 'tile', params: { key, status } })
        busy = false
        this.pump()
      }
      const watchdog = setTimeout(() => done('fail'), TILE_TIMEOUT)

      const url = wacUrl(t[0], t[1], t[2])
      if (!url) return done('empty')
      const task = this.download(url, { headers: {}, timeout: 60000, filePath: tileFile(t[0], t[1], t[2]) })
      if (!task) return done('fail')
      task.onFail = () => done('fail')
      task.onSuccess = (data) => {
        convertLib
          .convert({ filePath: data.filePath, targetFilePath: data.filePath })
          .then(() => {
            const tf = this.sendFile(data.filePath, { type: 'tile', key })
            tf.on('change', (e) => {
              const s = e && e.data && e.data.readyState
              if (s === 'transferred') done('ok')
              else if (s === 'error') done('fail')
            })
          })
          .catch(() => done('fail'))
      }
    },

    weather(ids, res) {
      if (!ids.length) return res(null, { text: '' })
      fetch({ url: wxUrl(ids), method: 'GET' })
        .then((r) => {
          const body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body)
          res(null, { text: body })
        })
        .catch((e) => res(null, { text: '', error: String(e) }))
    },
  })
)
