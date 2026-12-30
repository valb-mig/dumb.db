import type { Table } from "@/lib/types"

export interface Away {
  conn: string
  db: string
  table: string
}

export type Item = { key: string } & ({ kind: "head"; label: string; n: number; open?: boolean } | { kind: "row"; t: Table } | { kind: "away"; p: Away })

export const heights = { head: 36, row: 30, away: 30 }

const rows = (sec: string, ts: Table[]): Item[] => ts.map((t) => ({ key: `${sec}:${t.name}`, kind: "row", t }))

export function away(pins: string[], conn: string, db: string): Away[] {
  return pins.flatMap((k) => {
    const [c, d, ...rest] = k.split("/")
    return c === conn && d === db ? [] : [{ conn: c, db: d, table: rest.join("/") }]
  })
}

export function items(all: Table[], filter: string, pinned: (t: Table) => boolean, views: boolean, far: Away[] = []): Item[] {
  const f = filter.trim().toLowerCase()
  const hit = f ? all.filter((t) => t.name.toLowerCase().includes(f)) : all
  const out = f ? far.filter((p) => p.table.toLowerCase().includes(f)) : far
  const fix = hit.filter(pinned)
  const plain = hit.filter((t) => !t.view)
  const seen = hit.filter((t) => t.view)
  const open = views || !!f
  const list: Item[] = []

  if (fix.length + out.length)
    list.push(
      { key: "h:fix", kind: "head", label: "Fixadas", n: fix.length + out.length },
      ...rows("fix", fix),
      ...out.map((p): Item => ({ key: `far:${p.conn}/${p.db}/${p.table}`, kind: "away", p })),
    )
  list.push({ key: "h:tab", kind: "head", label: "Tabelas", n: plain.length }, ...rows("tab", plain))
  if (seen.length) {
    list.push({ key: "h:view", kind: "head", label: "Views", n: seen.length, open })
    if (open) list.push(...rows("view", seen))
  }
  return list
}
