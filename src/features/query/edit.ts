import * as P from "@/features/table/pending"
import type { Batch, Grid, Shape, Target } from "@/lib/types"

const eq = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase()

export function source(g: Grid, db: string | null): Target | string {
  const os = g.cols.map((c) => c.origin)
  if (!os.length || os.some((o) => !o)) return "tem coluna calculada"
  const t = os[0]!.table
  if (os.some((o) => o!.table !== t)) return "junta mais de uma tabela"
  const i = t.lastIndexOf(".")
  const d = i < 0 ? db : t.slice(0, i)
  if (!d) return "sem banco selecionado"
  return { db: d, table: t.slice(i + 1) }
}

export function keys(g: Grid, s: Shape): string[] | string {
  const pk = s.columns.filter((c) => c.pk).map((c) => c.name)
  if (!pk.length) return "tabela sem chave primária"
  const miss = pk.filter((k) => !g.cols.some((c) => eq(c.origin?.col, k)))
  if (miss.length) return `falta ${miss.join(", ")} no resultado`
  return pk.map((k) => g.cols.find((c) => eq(c.origin?.col, k))!.origin!.col)
}

const real = (g: Grid, name: string) => g.cols.find((c) => c.name === name)?.origin?.col ?? name

export function batch(p: P.Pending, g: Grid, t: Target, pk: string[]): Batch {
  const cols = g.cols.map((c) => ({ ...c, name: c.origin?.col ?? c.name }))
  const edits = Object.fromEntries(Object.entries(p.edits).map(([r, set]) => [r, Object.fromEntries(Object.entries(set).map(([c, v]) => [real(g, c), v]))]))
  return P.batch({ ...p, edits }, { ...g, cols }, t, pk)
}

export function patch(g: Grid, p: P.Pending): Grid {
  return { ...g, rows: g.rows.map((r, i) => (p.edits[i] ? g.cols.map((c) => P.value(p, g, i, c.name)) : r)) }
}
