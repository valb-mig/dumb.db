import { autocompletion, CompletionContext } from "@codemirror/autocomplete"
import { EditorState } from "@codemirror/state"
import { describe, expect, it } from "vitest"

import type { Column } from "@/lib/types"

import { refs, source } from "./cols"

const col = (name: string, pk = false): Column => ({ name, ty: "int", null: false, default: null, pk, auto: false, comment: null, opts: [] })

const db: Record<string, Column[]> = {
  clientes: [col("id", true), col("nome"), col("cpf")],
  pedidos: [col("id", true), col("cliente_id"), col("valor")],
}

const ask = async (sql: string) => {
  const pos = sql.indexOf("|")
  const doc = sql.replace("|", "")
  const asked: string[] = []
  const load = async (t: string) => (asked.push(t), db[t] ?? [])
  const state = EditorState.create({ doc, extensions: [autocompletion()] })
  const r = await source(() => load)(new CompletionContext(state, pos, false))
  return { labels: r?.options.map((o) => o.label) ?? null, from: r?.from, asked }
}

describe("sugestão de coluna por alias", () => {
  it("digitar o alias seguido de ponto lista as colunas da tabela apelidada", async () => {
    const r = await ask("SELECT * FROM clientes as c where c.|")
    expect(r.labels).toEqual(["id", "nome", "cpf"])
    expect(r.asked).toEqual(["clientes"])
  })

  it("começar a digitar o nome da coluna mantém a sugestão a partir do ponto", async () => {
    const sql = "SELECT * FROM clientes c WHERE c.no|"
    const r = await ask(sql)
    expect(r.labels).toContain("nome")
    expect(r.from).toBe(sql.indexOf("c.no") + 2)
  })

  it("join com alias sem AS sugere as colunas de cada lado", async () => {
    const sql = "SELECT a.| FROM clientes c JOIN pedidos a ON a.cliente_id = c.id"
    expect((await ask(sql)).labels).toEqual(["id", "cliente_id", "valor"])
  })

  it("o próprio nome da tabela serve de qualificador", async () => {
    expect((await ask("SELECT clientes.| FROM clientes")).labels).toEqual(["id", "nome", "cpf"])
  })

  it("alias de outra consulta no mesmo editor não vaza", async () => {
    const r = await ask("SELECT * FROM clientes c;\nSELECT c.| FROM pedidos a")
    expect(r.labels).toBeNull()
    expect(r.asked).toEqual([])
  })

  it("alias que não existe não busca coluna nenhuma", async () => {
    const r = await ask("SELECT x.| FROM clientes c")
    expect(r.labels).toBeNull()
    expect(r.asked).toEqual([])
  })
})

describe("leitura dos apelidos da consulta", () => {
  it("palavra reservada depois da tabela não vira alias", () => {
    expect([...refs("SELECT * FROM clientes WHERE id = 1 ORDER BY id")]).toEqual([["clientes", "clientes"]])
  })

  it("lista com vírgula, nome com crase e banco na frente resolvem para a tabela", () => {
    const m = refs('SELECT * FROM acme.`clientes` AS c, pedidos a LEFT JOIN "x" y ON 1')
    expect(m.get("c")).toBe("clientes")
    expect(m.get("a")).toBe("pedidos")
    expect(m.get("y")).toBe("x")
  })

  it("update com alias também resolve", () => {
    expect(refs("UPDATE clientes c SET c.nome = 'x'").get("c")).toBe("clientes")
  })
})
