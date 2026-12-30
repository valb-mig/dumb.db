import { describe, expect, it } from "vitest"

import type { Note } from "@/lib/types"

import { days } from "./days"

const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).getTime()
const now = at(3, 15)

const note = (when: number, text: string): Note => ({
  at: when,
  client: "claude-code",
  tool: "consultar",
  conn: "BLOG - LOCAL",
  db: "public",
  text,
  tag: "5 linhas",
  bad: false,
})

describe("atividade do agente", () => {
  it("separa as chamadas por dia, da mais recente para a mais antiga", () => {
    const list = [note(at(3, 14), "SELECT 3"), note(at(3, 9), "SELECT 2"), note(at(2, 22), "SELECT 1"), note(at(1, 8), "SELECT 0")]
    const g = days(list, (n) => n.at, now)
    expect(g.map((x) => x.day.slice(0, 5))).toEqual(["Hoje", "Ontem", "01 de"])
    expect(g[0].items.map((n) => n.text)).toEqual(["SELECT 3", "SELECT 2"])
  })

  it("sem chamadas não mostra nenhum dia", () => {
    expect(days([] as Note[], (n) => n.at, now)).toEqual([])
  })
})
