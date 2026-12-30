import { create } from "zustand"

import type { Engine } from "@/lib/types"

import { type Question, sure } from "./sure"

export type Tab =
  | { id: string; kind: "table"; conn: string; db: string; table: string }
  | { id: string; kind: "query"; conn: string; db: string | null; title: string; sql: string }
  | { id: string; kind: "conn"; conn: string; engine?: Engine }
  | { id: string; kind: "history"; conn: string }
  | { id: string; kind: "migrate"; conn: string; db: string; tables: string[] }
  | { id: string; kind: "agent" }

type New = Tab extends infer T ? (T extends Tab ? Omit<T, "id"> : never) : never

interface State {
  tabs: Tab[]
  active: string | null
  held: Record<string, Question>
  open: (t: New) => string
  ask: (conn: string, db: string | null, sql?: string) => string
  close: (id: string) => void
  shut: (id: string) => Promise<void>
  purge: (conn: string) => void
  hold: (id: string, why: Question | null) => void
  focus: (id: string) => void
  write: (id: string, sql: string) => void
}

const twin = (a: Tab, b: New) => {
  if (a.kind !== b.kind) return false
  if (a.kind === "table" && b.kind === "table") return a.conn === b.conn && a.db === b.db && a.table === b.table
  if ((a.kind === "conn" && b.kind === "conn") || (a.kind === "history" && b.kind === "history")) return a.conn === b.conn
  return a.kind === "agent"
}

let seq = 0

export const useTabs = create<State>((set, get) => ({
  tabs: [],
  active: null,
  held: {},
  open: (t) => {
    const hit = get().tabs.find((x) => twin(x, t))
    if (hit) {
      set({ active: hit.id })
      return hit.id
    }
    const id = `t${++seq}`
    set((s) => ({ tabs: [...s.tabs, { ...t, id } as Tab], active: id }))
    return id
  },
  ask: (conn, db, sql = "") => get().open({ kind: "query", conn, db, title: nextQuery(get().tabs), sql }),
  close: (id) =>
    set((s) => {
      const held = { ...s.held }
      delete held[id]
      const i = s.tabs.findIndex((t) => t.id === id)
      const tabs = s.tabs.filter((t) => t.id !== id)
      const active = s.active === id ? (tabs[Math.min(i, tabs.length - 1)]?.id ?? null) : s.active
      return { tabs, active, held }
    }),
  shut: async (id) => {
    const { held, tabs, close } = get()
    const why = held[id]
    const t = tabs.find((x) => x.id === id)
    const name = t?.kind === "table" ? t.table : t?.kind === "query" ? t.title : null
    if (!why || (await sure(name ? { ...why, text: `Na aba ${name}.` } : why))) close(id)
  },
  purge: (conn) => {
    for (const t of get().tabs) if ("conn" in t && t.conn === conn) get().close(t.id)
  },
  hold: (id, why) =>
    set((s) => {
      if ((s.held[id] ?? null) === why) return s
      const held = { ...s.held }
      if (why) held[id] = why
      else delete held[id]
      return { held }
    }),
  focus: (id) => set({ active: id }),
  write: (id, sql) => set((s) => ({ tabs: s.tabs.map((t) => (t.id === id && t.kind === "query" ? { ...t, sql } : t)) })),
}))

export function nextQuery(tabs: Tab[]) {
  const n = tabs.filter((t) => t.kind === "query").length + 1
  return `Consulta ${n}`
}
