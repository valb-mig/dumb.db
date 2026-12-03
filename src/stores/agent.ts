import { create } from "zustand"

import { ipc } from "@/lib/ipc"
import type { Ask, Mcp, Note } from "@/lib/types"

interface State {
  asks: Ask[]
  notes: Note[]
  mcp: Mcp | null
  auto: boolean
  open: string | null
  load: () => Promise<void>
  review: (id: string | null) => void
  decide: (id: string, ok: boolean, sql?: string | null) => Promise<void>
  set: (m: Mcp) => void
  setAuto: (on: boolean) => Promise<void>
}

export const useAgent = create<State>((set, get) => ({
  asks: [],
  notes: [],
  mcp: null,
  auto: false,
  open: null,
  load: async () => {
    const [asks, notes, mcp, auto] = await Promise.all([ipc.asks(), ipc.notes(), ipc.mcp(), ipc.auto()])
    set({ asks, notes, mcp, auto })
  },
  decide: async (id, ok, sql = null) => {
    try {
      await ipc.decide(id, ok, sql)
    } finally {
      await get().load()
    }
  },
  review: (open) => set({ open }),
  set: (mcp) => set({ mcp }),
  setAuto: async (on) => set({ auto: await ipc.autoSwitch(on) }),
}))
