import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { nextQuery, useTabs } from "./tabs"

const table = { kind: "table" as const, conn: "prod", db: "acme", table: "pedidos" }

describe("abas", () => {
  beforeEach(() => useTabs.setState({ tabs: [], active: null, held: {} }))
  afterEach(() => vi.unstubAllGlobals())

  it("abrir tabela já aberta foca a aba existente", () => {
    const { open } = useTabs.getState()
    const a = open(table)
    open({ kind: "query", conn: "prod", db: "acme", title: "Consulta 1", sql: "" })
    expect(open(table)).toBe(a)
    expect(useTabs.getState().tabs).toHaveLength(2)
    expect(useTabs.getState().active).toBe(a)
  })

  it("mesma tabela em outra conexão abre aba nova", () => {
    const { open } = useTabs.getState()
    const a = open(table)
    expect(open({ ...table, conn: "local" })).not.toBe(a)
  })

  it("fechar a aba ativa foca a vizinha", () => {
    const { open, close } = useTabs.getState()
    const a = open(table)
    const b = open({ ...table, table: "clientes" })
    const c = open({ ...table, table: "produtos" })
    useTabs.getState().focus(b)
    close(b)
    expect(useTabs.getState().active).toBe(c)
    close(c)
    expect(useTabs.getState().active).toBe(a)
  })

  it("consulta nova ganha o próximo número", () => {
    const { open } = useTabs.getState()
    open({ kind: "query", conn: "prod", db: null, title: nextQuery(useTabs.getState().tabs), sql: "" })
    expect(nextQuery(useTabs.getState().tabs)).toBe("Consulta 2")
  })

  it("fechar aba com alteração não salva pergunta antes, e só fecha com a confirmação", () => {
    const { open, hold, shut } = useTabs.getState()
    const a = open(table)
    hold(a, "Descartar?")
    const ask = vi.fn(() => false)
    vi.stubGlobal("confirm", ask)
    shut(a)
    expect(ask).toHaveBeenCalledWith("Descartar?")
    expect(useTabs.getState().tabs).toHaveLength(1)
    ask.mockReturnValue(true)
    shut(a)
    expect(useTabs.getState().tabs).toHaveLength(0)
    expect(useTabs.getState().held).toEqual({})
  })

  it("aba salva fecha sem perguntar", () => {
    const { open, hold, shut } = useTabs.getState()
    const a = open(table)
    hold(a, "Descartar?")
    hold(a, null)
    vi.stubGlobal("confirm", () => {
      throw new Error("não devia perguntar")
    })
    shut(a)
    expect(useTabs.getState().tabs).toHaveLength(0)
  })

  it("histórico é uma aba por conexão", () => {
    const { open } = useTabs.getState()
    const a = open({ kind: "history", conn: "prod" })
    expect(open({ kind: "history", conn: "prod" })).toBe(a)
    expect(open({ kind: "history", conn: "local" })).not.toBe(a)
  })
})
