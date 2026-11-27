import type { Cell } from "@/lib/types"

export interface Pos {
  r: number
  c: number
}

export interface Box {
  r0: number
  r1: number
  c0: number
  c1: number
}

export const box = (a: Pos, b: Pos): Box => ({ r0: Math.min(a.r, b.r), r1: Math.max(a.r, b.r), c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c) })

export const has = (b: Box | null, r: number, c?: number) => !!b && r >= b.r0 && r <= b.r1 && (c === undefined || (c >= b.c0 && c <= b.c1))

export const many = (b: Box | null) => !!b && (b.r0 !== b.r1 || b.c0 !== b.c1)

export function cut<C>(b: Box, cols: C[], get: (r: number, c: C) => Cell) {
  const cs = cols.slice(b.c0, b.c1 + 1)
  const rows = Array.from({ length: b.r1 - b.r0 + 1 }, (_, i) => cs.map((c) => get(b.r0 + i, c)))
  return { cols: cs, rows }
}
