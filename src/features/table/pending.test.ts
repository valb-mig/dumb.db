import { describe, expect, it } from "vitest"

import type { Grid } from "@/lib/types"

import { add, batch, dirty, drop, edit, empty, fill, remove, size, value } from "./pending"

const grid: Grid = {
  sql: "",
  cols: [
    { name: "id_pedido", ty: "INT", kind: "num", origin: null },
    { name: "atualizado_em", ty: "DATETIME", kind: "date", origin: null },
    { name: "obs", ty: "VARCHAR", kind: "text", origin: null },
  ],
  rows: [
    ["1", "2013-04-18 09:52:27", null],
    ["2", "2013-10-07 16:35:38", "Cliente cancelou"],
  ],
  affected: null,
  ms: 0,
}

const target = { db: "acme", table: "pedidos" }

describe("edição pendente", () => {
  it("célula editada fica marcada e mostra o valor novo", () => {
    const p = edit(empty(), grid, 1, "atualizado_em", "2026-11-11 10:20:00")
    expect(dirty(p, 1, "atualizado_em")).toBe(true)
    expect(value(p, grid, 1, "atualizado_em")).toBe("2026-11-11 10:20:00")
    expect(size(p)).toBe(1)
  })

  it("voltar ao valor original desfaz a alteração", () => {
    let p = edit(empty(), grid, 1, "obs", "Pago")
    p = edit(p, grid, 1, "obs", "Cliente cancelou")
    expect(size(p)).toBe(0)
  })

  it("NULL para texto conta como alteração", () => {
    const p = edit(empty(), grid, 0, "obs", "")
    expect(dirty(p, 0, "obs")).toBe(true)
  })

  it("excluir linha descarta as edições dela", () => {
    let p = edit(empty(), grid, 1, "obs", "x")
    p = remove(p, grid, 1)
    expect(p.edits[1]).toBeUndefined()
    expect(size(p)).toBe(1)
    expect(edit(p, grid, 1, "obs", "y")).toBe(p)
  })

  it("excluir de novo restaura a linha", () => {
    expect(size(remove(remove(empty(), grid, 0), grid, 0))).toBe(0)
  })

  it("linha nova descartada some sem virar delete", () => {
    let p = add(empty(), "n1")
    p = fill(p, "n1", "obs", "Pedido via app")
    p = drop(p, "n1")
    expect(batch(p, grid, target, ["id_pedido"]).changes).toEqual([])
  })

  it("salvar gera update pela chave original mesmo com a PK editada", () => {
    let p = edit(empty(), grid, 1, "id_pedido", "20")
    p = edit(p, grid, 1, "obs", "Pago")
    expect(batch(p, grid, target, ["id_pedido"]).changes).toEqual([
      {
        op: "update",
        key: [["id_pedido", "2"]],
        set: [
          ["id_pedido", "20"],
          ["obs", "Pago"],
        ],
      },
    ])
  })

  it("lote mistura update, insert e delete na ordem da barra", () => {
    let p = edit(empty(), grid, 0, "obs", "a")
    p = fill(add(p, "n1"), "n1", "obs", "nova")
    p = remove(p, grid, 1)
    expect(batch(p, grid, target, ["id_pedido"]).changes.map((c) => c.op)).toEqual(["update", "insert", "delete"])
  })

  it("edição feita num resultado nunca é gravada em outro com as linhas em outra ordem", () => {
    const p = edit(empty(), grid, 0, "obs", "Pago")
    const turned = { ...grid, rows: [...grid.rows].reverse() }
    expect(() => batch(p, turned, target, ["id_pedido"])).toThrow("Nada foi gravado")
    expect(batch(edit(p, turned, 1, "obs", "x"), turned, target, ["id_pedido"]).changes).toEqual([
      { op: "update", key: [["id_pedido", "1"]], set: [["obs", "x"]] },
    ])
    expect(batch(remove(p, turned, 0), turned, target, ["id_pedido"]).changes).toEqual([{ op: "delete", key: [["id_pedido", "2"]] }])
  })
})
