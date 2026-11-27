import { create } from "zustand"

export type Tab =
  | { id: string; kind: "table"; conn: string; db: string; table: string }
  | { id: string; kind: "query"; conn: string; db: string | null; title: string; sql: string }
  | { id: string; kind: "conn"; conn: string }
  | { id: string; kind: "agent" }

type New = Tab extends infer T ? (T extends Tab ? Omit<T, "id"> : never) : never

interface State {
  tabs: Tab[]
  active: string | null
  open: (t: New) => string
  close: (id: string) => void
  focus: (id: string) => void
  write: (id: string, sql: string) => void
}

const twin = (a: Tab, b: New) => {
  if (a.kind !== b.kind) return false
  if (a.kind === "table" && b.kind === "table") return a.conn === b.conn && a.db === b.db && a.table === b.table
  if (a.kind === "conn" && b.kind === "conn") return a.conn === b.conn
  return a.kind === "agent"
}

let seq = 0

export const useTabs = create<State>((set, get) => ({
  tabs: [],
  active: null,
  open: (t) => {
    const hit = t.kind === "query" ? undefined : get().tabs.find((x) => twin(x, t))
    if (hit) {
      set({ active: hit.id })
      return hit.id
    }
    const id = `t${++seq}`
    set((s) => ({ tabs: [...s.tabs, { ...t, id } as Tab], active: id }))
    return id
  },
  close: (id) =>
    set((s) => {
      const i = s.tabs.findIndex((t) => t.id === id)
      const tabs = s.tabs.filter((t) => t.id !== id)
      const active = s.active === id ? (tabs[Math.min(i, tabs.length - 1)]?.id ?? null) : s.active
      return { tabs, active }
    }),
  focus: (id) => set({ active: id }),
  write: (id, sql) => set((s) => ({ tabs: s.tabs.map((t) => (t.id === id && t.kind === "query" ? { ...t, sql } : t)) })),
}))

export function nextQuery(tabs: Tab[]) {
  const n = tabs.filter((t) => t.kind === "query").length + 1
  return `Consulta ${n}`
}
