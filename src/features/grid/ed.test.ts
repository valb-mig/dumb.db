import { describe, expect, it } from "vitest"

import type { Column } from "@/lib/types"

import { day, ed, stamp } from "./ed"

const col = (ty: string, opts: string[] = [], nul = true): Column => ({ name: "x", ty, null: nul, default: null, pk: false, auto: false, comment: null, opts })

describe("editor da célula", () => {
  it("coluna enum abre lista com as opções da tabela", () => {
    expect(ed(col("enum('S','N')", ["S", "N"], false))).toEqual({ kind: "enum", opts: ["S", "N"], null: false })
  })

  it("date abre calendário; datetime e timestamp também, guardando a hora", () => {
    expect(ed(col("date"))).toEqual({ kind: "date", time: false, null: true })
    expect(ed(col("datetime(3)"))?.kind).toBe("date")
    expect(ed(col("timestamp without time zone"))).toEqual({ kind: "date", time: true, null: true })
    expect(ed(col("time"))).toBeUndefined()
    expect(ed(col("varchar(10)"))).toBeUndefined()
  })
})

describe("data escolhida no calendário", () => {
  it("abre no dia gravado, sem pular um dia por fuso", () => {
    const d = day("2022-05-17")!
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2022, 4, 17])
  })

  it("data zerada ou inválida do MySQL abre o calendário sem dia marcado", () => {
    expect(day("0000-00-00")).toBeUndefined()
    expect(day("2022-02-31")).toBeUndefined()
    expect(day(null)).toBeUndefined()
  })

  it("trocar o dia de um datetime mantém a hora e o fuso", () => {
    const d = new Date(2022, 4, 17)
    expect(stamp("2021-10-28 14:30:05", d, true)).toBe("2022-05-17 14:30:05")
    expect(stamp("2021-10-28 10:00:00-03", d, true)).toBe("2022-05-17 10:00:00-03")
    expect(stamp(null, d, true)).toBe("2022-05-17 00:00:00")
    expect(stamp("2021-10-28", d, false)).toBe("2022-05-17")
  })

  it("ano antigo não vira 19xx", () => {
    expect(day("0045-01-02")?.getFullYear()).toBe(45)
    expect(stamp(null, day("0045-01-02")!, false)).toBe("0045-01-02")
  })
})
