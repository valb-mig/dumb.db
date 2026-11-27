import type { Cell } from "./types"

const units = ["B", "KiB", "MiB", "GiB", "TiB"]

export function size(bytes: number | null | undefined) {
  if (bytes == null) return ""
  let v = bytes
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${units[i]}`
}

export function count(n: number | null | undefined) {
  return n == null ? "" : n.toLocaleString("pt-BR")
}

export function text(c: Cell) {
  if (c === null) return "NULL"
  if (typeof c === "string") return c
  return `0x${c.hex}`
}

export function same(a: Cell, b: Cell) {
  if (a === null || b === null || typeof a === "string" || typeof b === "string") return a === b
  return a.hex === b.hex
}
