import { same } from "@/lib/format"
import type { Batch, Cell, Change, Grid, Pair, Target } from "@/lib/types"

export interface Pending {
  edits: Record<number, Record<string, Cell>>
  added: { id: string; row: Record<string, Cell> }[]
  removed: number[]
  of?: Cell[][]
}

export const empty = (): Pending => ({ edits: {}, added: [], removed: [] })

const at = (g: Grid, row: number, col: string) => g.rows[row]?.[g.cols.findIndex((c) => c.name === col)] ?? null

const own = (p: Pending, g: Grid): Pending => (!p.of || p.of === g.rows ? { ...p, of: g.rows } : { ...empty(), of: g.rows })

export function edit(prev: Pending, g: Grid, row: number, col: string, v: Cell): Pending {
  if (prev.of === g.rows && prev.removed.includes(row)) return prev
  const p = own(prev, g)
  const cur = { ...(p.edits[row] ?? {}) }
  if (same(at(g, row, col), v)) delete cur[col]
  else cur[col] = v
  const edits = { ...p.edits }
  if (Object.keys(cur).length) edits[row] = cur
  else delete edits[row]
  return { ...p, edits }
}

export function remove(prev: Pending, g: Grid, row: number): Pending {
  const p = own(prev, g)
  if (p.removed.includes(row)) return { ...p, removed: p.removed.filter((r) => r !== row) }
  const edits = { ...p.edits }
  delete edits[row]
  return { ...p, edits, removed: [...p.removed, row] }
}

export function add(p: Pending, id: string): Pending {
  return { ...p, added: [{ id, row: {} }, ...p.added] }
}

export function fill(p: Pending, id: string, col: string, v: Cell): Pending {
  return { ...p, added: p.added.map((a) => (a.id === id ? { ...a, row: { ...a.row, [col]: v } } : a)) }
}

export function drop(p: Pending, id: string): Pending {
  return { ...p, added: p.added.filter((a) => a.id !== id) }
}

export function value(p: Pending, g: Grid, row: number, col: string): Cell {
  const e = p.edits[row]
  return e && col in e ? e[col] : at(g, row, col)
}

export function dirty(p: Pending, row: number, col: string) {
  return !!p.edits[row] && col in p.edits[row]
}

export function size(p: Pending) {
  return Object.keys(p.edits).length + p.added.length + p.removed.length
}

export function batch(p: Pending, g: Grid, target: Target, pk: string[]): Batch {
  if (p.of && p.of !== g.rows) throw new Error("As alterações são de um resultado que não está mais na tela. Nada foi gravado.")
  const key = (row: number): Pair[] => pk.map((k) => [k, at(g, row, k)])
  const changes: Change[] = [
    ...Object.entries(p.edits).map(([r, set]): Change => ({ op: "update", key: key(+r), set: Object.entries(set) })),
    ...[...p.added].reverse().map((a): Change => ({ op: "insert", row: Object.entries(a.row) })),
    ...p.removed.map((r): Change => ({ op: "delete", key: key(r) })),
  ]
  return { target, changes }
}
