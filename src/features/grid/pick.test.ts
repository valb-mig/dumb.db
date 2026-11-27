import { describe, expect, it } from "vitest"

import { box, cut, has, many } from "./pick"

const cols = ["id", "nome", "cpf", "uf"]
const data = [
  ["1", "Ana", "111", "PB"],
  ["2", "Bia", "222", "PE"],
  ["3", "Caio", null, "RN"],
  ["4", "Davi", "444", "CE"],
]
const get = (r: number, c: string) => data[r][cols.indexOf(c)]

describe("seleção na grade", () => {
  it("arrastar de baixo para cima e da direita para a esquerda dá o mesmo intervalo", () => {
    expect(box({ r: 3, c: 2 }, { r: 1, c: 1 })).toEqual(box({ r: 1, c: 1 }, { r: 3, c: 2 }))
  })

  it("copiar o intervalo leva só as colunas e linhas marcadas, NULL incluído", () => {
    const s = cut(box({ r: 1, c: 1 }, { r: 2, c: 2 }), cols, get)
    expect(s.cols).toEqual(["nome", "cpf"])
    expect(s.rows).toEqual([
      ["Bia", "222"],
      ["Caio", null],
    ])
  })

  it("clicar no número da linha marca a linha inteira", () => {
    const b = box({ r: 2, c: 0 }, { r: 2, c: cols.length - 1 })
    expect(cut(b, cols, get).rows).toEqual([["3", "Caio", null, "RN"]])
    expect(has(b, 2)).toBe(true)
    expect(has(b, 1)).toBe(false)
  })

  it("uma célula só não conta como intervalo, então Ctrl+C copia o valor puro", () => {
    expect(many(box({ r: 1, c: 1 }, { r: 1, c: 1 }))).toBe(false)
    expect(many(box({ r: 1, c: 1 }, { r: 1, c: 2 }))).toBe(true)
  })
})
