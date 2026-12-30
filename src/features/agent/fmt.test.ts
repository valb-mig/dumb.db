import { describe, expect, it } from "vitest"

import { wish } from "./fmt"

describe("o que o agente pede, em palavras", () => {
  it("leitura diz o limite de linhas", () => {
    expect(wish({ ops: ["read"], rows: 1840, limit: 200 })).toBe("ler até 200 linhas")
  })

  it("escrita diz a ação e a estimativa", () => {
    expect(wish({ ops: ["update"], rows: 1840, limit: null })).toBe("mudar cerca de 1.840 linhas")
    expect(wish({ ops: ["read", "delete"], rows: 1, limit: null })).toBe("apagar cerca de 1 linha")
  })

  it("script com várias operações lista todas", () => {
    expect(wish({ ops: ["update", "delete", "alter"], rows: null, limit: null })).toBe("mudar e apagar linhas e mudar a estrutura")
  })
})
