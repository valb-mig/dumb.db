import { beforeEach, describe, expect, it } from "vitest"

import { discard, useSure } from "./sure"
import { nextQuery, useTabs } from "./tabs"

const table = { kind: "table" as const, conn: "prod", db: "acme", table: "pedidos" }

describe("abas", () => {
  beforeEach(() => useTabs.setState({ tabs: [], active: null, held: {} }))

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

  it("aba com alteração não salva só fecha depois da resposta", async () => {
    const { open, hold, shut } = useTabs.getState()
    const a = open(table)
    hold(a, discard)
    const no = shut(a)
    expect(useSure.getState().ask).toEqual({ ...discard, text: "Na aba pedidos." })
    expect(useTabs.getState().tabs).toHaveLength(1)
    useSure.getState().answer(false)
    await no
    expect(useTabs.getState().tabs).toHaveLength(1)
    const yes = shut(a)
    useSure.getState().answer(true)
    await yes
    expect(useTabs.getState().tabs).toHaveLength(0)
    expect(useTabs.getState().held).toEqual({})
  })

  it("Ctrl+W de novo com a pergunta aberta não responde por você", async () => {
    const { open, hold, shut } = useTabs.getState()
    const a = open(table)
    hold(a, discard)
    const first = shut(a)
    await shut(a)
    expect(useTabs.getState().tabs).toHaveLength(1)
    useSure.getState().answer(false)
    await first
    expect(useTabs.getState().tabs).toHaveLength(1)
  })

  it("aba salva fecha sem perguntar", async () => {
    const { open, hold, shut } = useTabs.getState()
    const a = open(table)
    hold(a, discard)
    hold(a, null)
    await shut(a)
    expect(useTabs.getState().tabs).toHaveLength(0)
  })

  it("excluir a conexão fecha só as abas dela", () => {
    const { open, purge } = useTabs.getState()
    open(table)
    open({ kind: "history", conn: "prod" })
    const b = open({ ...table, conn: "local" })
    open({ kind: "agent" })
    purge("prod")
    expect(useTabs.getState().tabs.map((t) => t.kind)).toEqual(["table", "agent"])
    expect(useTabs.getState().tabs[0].id).toBe(b)
  })

  it("histórico é uma aba por conexão", () => {
    const { open } = useTabs.getState()
    const a = open({ kind: "history", conn: "prod" })
    expect(open({ kind: "history", conn: "prod" })).toBe(a)
    expect(open({ kind: "history", conn: "local" })).not.toBe(a)
  })
})
