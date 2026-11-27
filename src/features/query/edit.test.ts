import { describe, expect, it } from "vitest"

import * as P from "@/features/table/pending"
import type { Col, Grid, Shape } from "@/lib/types"

import { batch, keys, patch, source } from "./edit"

const col = (name: string, table: string | null, real = name): Col => ({ name, ty: "", kind: "text", origin: table ? { table, col: real } : null })

const grid = (cols: Col[], rows: string[][]): Grid => ({ sql: "", cols, rows, affected: null, ms: 0 })

const shape = (pk: string[], ...rest: string[]): Shape => ({
  columns: [...pk, ...rest].map((name) => ({ name, ty: "", null: true, default: null, pk: pk.includes(name), auto: false, comment: null, opts: [] })),
  indexes: [],
  fks: [],
  ddl: "",
})

const cad = grid(
  [col("id", "clientes"), col("cliente", "clientes", "nome_completo"), col("cidade", "clientes")],
  [
    ["1", "PAULO", "CARUARU"],
    ["2", "FULANO", "CARUARU"],
  ],
)

describe("editar resultado de consulta", () => {
  it("SELECT de uma tabela só, com alias, edita a tabela de origem no banco da aba", () => {
    expect(source(cad, "acme")).toEqual({ db: "acme", table: "clientes" })
  })

  it("origem com banco na frente vale mais que o banco da aba", () => {
    expect(source(grid([col("id", "outro.t")], []), "acme")).toEqual({ db: "outro", table: "t" })
  })

  it("join, coluna calculada ou falta de chave deixam o resultado só leitura com o motivo", () => {
    expect(source(grid([col("id", "a"), col("x", "b")], []), "acme")).toBe("junta mais de uma tabela")
    expect(source(grid([col("id", "a"), col("total", null)], []), "acme")).toBe("tem coluna calculada")
    expect(keys(grid([col("nome_completo", "clientes")], []), shape(["id"], "nome_completo"))).toBe("falta id no resultado")
    expect(keys(cad, shape([], "id"))).toBe("tabela sem chave primária")
  })

  it("editar a coluna com alias grava na coluna real, achando a linha pela chave", () => {
    const pk = keys(cad, shape(["id"], "nome_completo", "cidade")) as string[]
    const p = P.edit(P.empty(), cad, 1, "cliente", "FULANO DE TAL")
    expect(batch(p, cad, { db: "acme", table: "clientes" }, pk)).toEqual({
      target: { db: "acme", table: "clientes" },
      changes: [{ op: "update", key: [["id", "2"]], set: [["nome_completo", "FULANO DE TAL"]] }],
    })
  })

  it("depois de salvar a grade mostra o valor novo sem rodar a consulta de novo", () => {
    const p = P.edit(P.empty(), cad, 0, "cidade", "RECIFE")
    expect(patch(cad, p).rows).toEqual([
      ["1", "PAULO", "RECIFE"],
      ["2", "FULANO", "CARUARU"],
    ])
  })
})
