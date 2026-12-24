import { BaseApp } from '@zeppos/zml/base-app'

App(
  BaseApp({
    // Compartilhado entre as páginas: base de aeródromos, rastreador GPS e rota.
    globalData: {
      db: null,
      basemap: null,
      airways: null,
      plans: null,
      goHome: false,
      tracker: null,
      state: null,
      tiles: null,
      alerts: null,
      log: null,
      logRt: null,
      logSaved: 0,
    },
    onCreate() {},
    onDestroy() {},
  })
)
