import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useUi } from "./ui"

let narrow = false
let saved: Record<string, string> = {}

const resize = (n: boolean) => {
  narrow = n
  useUi.getState().fit()
}

describe("painel lateral", () => {
  beforeEach(() => {
    narrow = false
    saved = { side: "true" }
    vi.stubGlobal("matchMedia", () => ({ matches: narrow }))
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => saved[k] ?? null,
      setItem: (k: string, v: string) => (saved[k] = v),
    })
    useUi.setState({ side: true, panel: "db" })
  })

  afterEach(() => vi.unstubAllGlobals())

  it("janela estreita recolhe o painel ao abrir uma aba", () => {
    narrow = true
    useUi.getState().fold()
    expect(useUi.getState().side).toBe(false)
  })

  it("janela larga mantém o painel ao abrir uma aba", () => {
    useUi.getState().fold()
    expect(useUi.getState().side).toBe(true)
  })

  it("encolher a janela recolhe o painel e alargar devolve", () => {
    resize(true)
    expect(useUi.getState().side).toBe(false)
    resize(false)
    expect(useUi.getState().side).toBe(true)
  })

  it("fechar o painel na janela estreita não muda a escolha da janela larga", () => {
    resize(true)
    useUi.getState().toggle()
    useUi.getState().toggle()
    expect(saved.side).toBe("true")
    resize(false)
    expect(useUi.getState().side).toBe(true)
  })

  it("fechar o painel na janela larga continua fechado depois de encolher e alargar", () => {
    useUi.getState().toggle()
    resize(true)
    resize(false)
    expect(useUi.getState().side).toBe(false)
  })
})
