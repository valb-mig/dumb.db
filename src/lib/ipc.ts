import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"

import type { Ask, Batch, Conn, Done, Entry, Event, Format, Grid, Job, Mcp, Note, Outcome, Overview, Page, Report, Shape, Src, Table, Target } from "./types"

export const tauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
export const mock = import.meta.env.DEV && import.meta.env.VITE_MOCK === "1"

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!tauri && mock) return (await import("./mock")).handle(cmd, args) as Promise<T>
  return invoke<T>(cmd, args)
}

export const ipc = {
  conns: () => call<Conn[]>("conns"),
  save: (conn: Conn, pass?: string | null) => call<Conn>("conn_save", { conn, pass: pass ?? null }),
  remove: (id: string) => call<void>("conn_remove", { id }),
  order: (ids: string[]) => call<void>("conn_order", { ids }),
  probe: (conn: Conn, pass?: string | null) => call<string>("conn_probe", { conn, pass: pass ?? null }),
  connect: (id: string) => call<Overview>("connect", { id }),
  disconnect: (id: string) => call<void>("disconnect", { id }),
  tables: (id: string, db: string) => call<Table[]>("tables", { id, db }),
  shape: (id: string, target: Target) => call<Shape>("shape", { id, target }),
  page: (id: string, target: Target, page: Page) => call<Grid>("page", { id, target, page }),
  export: (id: string, src: Src, format: Format, head = true, path: string | null = null) => call<Done>("export", { id, src, format, head, path }),
  preview: (id: string, batch: Batch) => call<string[]>("preview", { id, batch }),
  apply: (id: string, batch: Batch) => call<number[]>("apply", { id, batch }),
  query: (id: string, db: string | null, sql: string) => call<Grid[]>("query", { id, db, sql }),
  history: (id: string) => call<Entry[]>("history", { id }),
  migrate: (job: Job) => call<Report>("migrate", { job }),
  cancel: (id: string) => call<void>("migrate_cancel", { id }),
  mcp: () => call<Mcp>("mcp_status"),
  mcpSwitch: (on: boolean) => call<Mcp>("mcp_switch", { on }),
  mcpRenew: () => call<Mcp>("mcp_renew"),
  auto: () => call<boolean>("auto"),
  autoSwitch: (on: boolean) => call<boolean>("auto_switch", { on }),
  asks: () => call<Ask[]>("asks"),
  decide: (id: string, ok: boolean, sql: string | null = null) => call<Outcome>("decide", { id, ok, sql }),
  notes: () => call<Note[]>("notes"),
}

export function onBus(fn: (e: Event) => void) {
  if (tauri) return listen<Event>("bus", (e) => fn(e.payload))
  const h = (e: globalThis.Event) => fn((e as CustomEvent<Event>).detail)
  window.addEventListener("bus", h)
  return Promise.resolve(() => window.removeEventListener("bus", h))
}

export async function clip(text: string) {
  if (!tauri) return navigator.clipboard.writeText(text)
  const { writeText } = await import("@tauri-apps/plugin-clipboard-manager")
  return writeText(text)
}

export async function savePath(name: string, kind = { name: "SQL", ext: "sql" }) {
  if (!tauri) return `/home/user/${name}`
  const { save } = await import("@tauri-apps/plugin-dialog")
  return save({ defaultPath: name, filters: [{ name: kind.name, extensions: [kind.ext] }] })
}
