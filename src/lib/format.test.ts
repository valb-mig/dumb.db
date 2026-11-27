import { describe, expect, it } from "vitest"

import { count, size, text } from "./format"

describe("formatação como no Heidi", () => {
  it("tamanho de tabela em pt-BR", () => {
    expect(size(20_552_704)).toBe("19,6 MiB")
    expect(size(1_395_864_371)).toBe("1,3 GiB")
    expect(size(49_152)).toBe("48,0 KiB")
    expect(size(null)).toBe("")
  })

  it("contagem com ponto de milhar", () => {
    expect(count(40512)).toBe("40.512")
  })

  it("binário aparece em hex", () => {
    expect(text({ hex: "dead" })).toBe("0xdead")
    expect(text(null)).toBe("NULL")
  })
})
