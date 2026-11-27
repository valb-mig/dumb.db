import type { Cell, Column } from "@/lib/types"

export type Ed = { kind: "enum"; opts: string[]; null: boolean } | { kind: "date"; time: boolean; null: boolean }

export function ed(c: Column | undefined): Ed | undefined {
  if (!c) return
  if (c.opts.length) return { kind: "enum", opts: c.opts, null: c.null }
  const t = c.ty.toLowerCase()
  if (t === "date") return { kind: "date", time: false, null: c.null }
  if (/^(datetime|timestamp)/.test(t)) return { kind: "date", time: true, null: c.null }
}

const ymd = /^(\d{4})-(\d{2})-(\d{2})/

export function day(v: Cell) {
  const m = typeof v === "string" ? ymd.exec(v) : null
  if (!m) return
  const [y, mo, d] = [+m[1], +m[2], +m[3]]
  if (!y || !mo || !d) return
  const out = new Date(2000, 0, 1)
  out.setFullYear(y, mo - 1, d)
  return out.getMonth() === mo - 1 ? out : undefined
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0")

export function stamp(v: Cell, d: Date, time: boolean) {
  const s = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  if (!time) return s
  const rest = typeof v === "string" && ymd.test(v) ? v.slice(10) : ""
  return s + (rest || " 00:00:00")
}
