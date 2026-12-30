import { create } from "zustand"

import { ipc } from "@/lib/ipc"
import type { Ask, Mcp, Note } from "@/lib/types"

interface State {
  asks: Ask[]
  notes: Note[] | null
  mcp: Mcp | null
  auto: boolean
  open: string | null
  load: () => Promise<void>
  read: () => Promise<void>
  rest: () => void
  review: (id: string | null) => void
  decide: (id: string, ok: boolean, sql?: string | null) => Promise<void>
  set: (m: Mcp) => void
  setAuto: (on: boolean) => Promise<void>
}

export const useAgent = create<State>((set, get) => ({
  asks: [],
  notes: null,
  mcp: null,
  auto: false,
  open: null,
  load: async () => {
    const [asks, mcp, auto] = await Promise.all([ipc.asks(), ipc.mcp(), ipc.auto()])
    set({ asks, mcp, auto })
    if (get().notes) await get().read()
  },
  read: async () => set({ notes: await ipc.notes() }),
  rest: () => set({ notes: null }),
  decide: async (id, ok, sql = null) => {
    try {
      await ipc.decide(id, ok, sql)
      if (get().open === id) set({ open: null })
    } finally {
      await get().load()
    }
  },
  review: (open) => set({ open }),
  set: (mcp) => set({ mcp }),
  setAuto: async (on) => set({ auto: await ipc.autoSwitch(on) }),
}))
