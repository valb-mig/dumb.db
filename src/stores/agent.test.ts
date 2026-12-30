import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Ask } from "@/lib/types"

const ipc = vi.hoisted(() => ({ asks: vi.fn(), mcp: vi.fn(), auto: vi.fn(), decide: vi.fn() }))
vi.mock("@/lib/ipc", () => ({ ipc }))

import { useAgent } from "./agent"

const ask = (id: string) => ({ id, sql: "SELECT 1" }) as Ask

describe("pedidos do agente", () => {
  beforeEach(() => {
    ipc.asks.mockResolvedValue([ask("b")])
    ipc.decide.mockResolvedValue({ state: "refused" })
    useAgent.setState({ asks: [ask("a"), ask("b")], open: "a", notes: null })
  })

  it("decidir fecha a janela do pedido, e o próximo volta a ter cartão", async () => {
    await useAgent.getState().decide("a", true)
    expect(useAgent.getState().open).toBeNull()
    expect(useAgent.getState().asks.map((a) => a.id)).toEqual(["b"])
  })

  it("decisão recusada pelo app mantém a janela aberta para corrigir o SQL", async () => {
    ipc.decide.mockRejectedValue({ message: "SQL editado" })
    await expect(useAgent.getState().decide("a", true, "DROP TABLE x")).rejects.toBeTruthy()
    expect(useAgent.getState().open).toBe("a")
  })
})
