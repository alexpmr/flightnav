import { BaseApp } from '@zeppos/zml/base-app'

App(
  BaseApp({
    // Compartilhado entre as páginas: base de aeródromos, rastreador GPS e rota.
    globalData: {
      db: null,
      tracker: null,
      state: null,
      tiles: null,
      alerts: null,
    },
    onCreate() {},
    onDestroy() {},
  })
)
