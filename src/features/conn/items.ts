import type { Table } from "@/lib/types"

export type Item = { key: string } & ({ kind: "head"; label: string; n: number; open?: boolean } | { kind: "row"; t: Table } | { kind: "gap" })

export const heights = { head: 32, row: 26, gap: 8 }

const rows = (sec: string, ts: Table[]): Item[] => ts.map((t) => ({ key: `${sec}:${t.name}`, kind: "row", t }))

export function items(all: Table[], filter: string, pinned: (t: Table) => boolean, views: boolean): Item[] {
  const f = filter.trim().toLowerCase()
  const hit = f ? all.filter((t) => t.name.toLowerCase().includes(f)) : all
  const fix = hit.filter(pinned)
  const plain = hit.filter((t) => !t.view)
  const seen = hit.filter((t) => t.view)
  const open = views || !!f
  const out: Item[] = []

  if (fix.length) out.push({ key: "h:fix", kind: "head", label: "Fixadas", n: fix.length }, ...rows("fix", fix), { key: "g:fix", kind: "gap" })
  out.push({ key: "h:tab", kind: "head", label: "Tabelas", n: plain.length }, ...rows("tab", plain))
  if (seen.length) {
    out.push({ key: "g:tab", kind: "gap" }, { key: "h:view", kind: "head", label: "Views", n: seen.length, open })
    if (open) out.push(...rows("view", seen))
  }
  return out
}
