import type { Cell, Col, Grid } from "@/lib/types"

export const tone: Record<Col["kind"], string> = {
  num: "text-num text-right",
  date: "text-date",
  text: "text-foreground",
  bool: "text-num",
  bytes: "text-faint",
  json: "text-foreground",
}

export function show(c: Cell, kind: Col["kind"]) {
  if (c === null) return "NULL"
  if (typeof c !== "string") return `0x${c.hex}`
  if (kind === "num" && /^-?\d{4,}$/.test(c)) return c.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  return c
}

export function widths(g: Grid) {
  const sample = g.rows.slice(0, 60)
  return g.cols.map((c, i) => {
    const longest = sample.reduce((m, r) => {
      const v = r[i]
      return Math.max(m, v === null ? 4 : typeof v === "string" ? Math.min(v.length, 48) : Math.min(v.hex.length + 2, 24))
    }, 0)
    const chars = Math.max(c.name.length + 3, c.ty.length, longest)
    return Math.round(Math.min(360, Math.max(72, chars * 7.4 + 26)))
  })
}
