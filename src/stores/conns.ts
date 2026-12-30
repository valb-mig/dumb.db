import { create } from "zustand"

import { ipc } from "@/lib/ipc"
import type { Conn, Fail, Overview, Table } from "@/lib/types"

interface State {
  ready: boolean
  list: Conn[]
  live: Record<string, Overview>
  active: string | null
  db: Record<string, string>
  tables: Record<string, Table[]>
  busy: Record<string, boolean>
  fail: Record<string, string>
  load: () => Promise<void>
  connect: (id: string) => Promise<void>
  pick: (id: string, db: string) => Promise<void>
  close: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
}

export const key = (id: string, db: string) => `${id}/${db}`

export const useConns = create<State>((set, get) => ({
  ready: false,
  list: [],
  live: {},
  active: null,
  db: {},
  tables: {},
  busy: {},
  fail: {},
  load: async () => set({ list: await ipc.conns(), ready: true }),
  connect: async (id) => {
    set((s) => {
      const fail = { ...s.fail }
      delete fail[id]
      return { busy: { ...s.busy, [id]: true }, active: id, fail }
    })
    try {
      const o = await ipc.connect(id)
      const c = get().list.find((x) => x.id === id)
      const db = get().db[id] ?? (c?.db && o.dbs.includes(c.db) ? c.db : o.dbs[0])
      set((s) => ({ live: { ...s.live, [id]: o } }))
      if (db) await get().pick(id, db)
    } catch (e) {
      set((s) => ({ fail: { ...s.fail, [id]: (e as Fail).message ?? String(e) } }))
    } finally {
      set((s) => ({ busy: { ...s.busy, [id]: false } }))
    }
  },
  pick: async (id, db) => {
    set((s) => ({ db: { ...s.db, [id]: db } }))
    const t = await ipc.tables(id, db)
    set((s) => ({ tables: { ...s.tables, [key(id, db)]: t } }))
  },
  close: async (id) => {
    await ipc.disconnect(id)
    set((s) => {
      const live = { ...s.live }
      delete live[id]
      return { live }
    })
  },
  remove: async (id) => {
    await ipc.remove(id)
    set((s) => {
      const live = { ...s.live }
      delete live[id]
      return { live, active: s.active === id ? null : s.active }
    })
    await get().load()
  },
}))
