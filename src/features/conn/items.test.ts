import { describe, expect, it } from "vitest"

import type { Table } from "@/lib/types"

import { away, type Item, items } from "./items"

const t = (name: string, view = false): Table => ({ name, view, rows: null, size: 1024, tx: true })

const big = [...Array.from({ length: 700 }, (_, i) => t(`pedidos_${i}_tb`)), t("fornecedores_tb"), t("lojas_tb"), t("vw_pedidos", true), t("vw_lojas", true)]

const none = () => false
const names = (xs: Item[]) => xs.flatMap((x) => (x.kind === "row" ? [x.t.name] : []))
const heads = (xs: Item[]) => xs.flatMap((x) => (x.kind === "head" ? [`${x.label} ${x.n}`] : []))

describe("lista da sidebar", () => {
  it("filtrar um banco com centenas de tabelas deixa só as que batem, sem diferenciar caixa", () => {
    const xs = items(big, "  LOJA ", none, false)
    expect(names(xs)).toEqual(["lojas_tb", "vw_lojas"])
    expect(heads(xs)).toEqual(["Tabelas 1", "Views 1"])
  })

  it("tabela fixada aparece no topo e continua na lista de tabelas", () => {
    const xs = items(big, "fornecedores", (x) => x.name === "fornecedores_tb", false)
    expect(heads(xs)).toEqual(["Fixadas 1", "Tabelas 1"])
    expect(new Set(xs.map((x) => x.key)).size).toBe(xs.length)
  })

  it("views ficam recolhidas até abrir, mas aparecem quando o filtro bate", () => {
    expect(names(items(big, "", none, false))).not.toContain("vw_pedidos")
    expect(names(items(big, "", none, true))).toContain("vw_pedidos")
    expect(names(items(big, "vw_", none, false))).toEqual(["vw_pedidos", "vw_lojas"])
  })

  it("fixadas de outra conexão ou de outro banco entram junto e respondem ao filtro", () => {
    const far = away(["prod/acme/pedidos", "local/acme/estoque", "prod/analytics/eventos"], "prod", "acme")
    expect(far.map((p) => p.table)).toEqual(["estoque", "eventos"])
    expect(heads(items(big, "", none, false, far))[0]).toBe("Fixadas 2")
    expect(items(big, "estoq", none, false, far).filter((x) => x.kind === "away")).toHaveLength(1)
  })
})
