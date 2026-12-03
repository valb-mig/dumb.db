import { create } from "zustand"

import type { Src } from "@/lib/types"

export type Panel = "db" | "pins" | "history"

interface Stat {
  rows: number
  ms: number
  src?: Src
  name?: string
}

interface State {
  panel: Panel
  side: boolean
  stats: Record<string, Stat>
  pins: string[]
  prefs: boolean
  setPrefs: (v: boolean) => void
  show: (p: Panel) => void
  toggle: (p?: Panel) => void
  fold: () => void
  fit: () => void
  stat: (tab: string, s: Stat | null) => void
  pin: (key: string) => void
}

const read = <T>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k)
    return v === null ? d : (JSON.parse(v) as T)
  } catch {
    return d
  }
}

const keep = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {}
}

export const slim = "(width < 48rem)"

const narrow = () => matchMedia(slim).matches

export const pinKey = (conn: string, db: string, table: string) => `${conn}/${db}/${table}`

export const useUi = create<State>((set, get) => ({
  panel: "db",
  side: read("side", true),
  stats: {},
  pins: read<string[]>("pins", []),
  prefs: false,
  setPrefs: (prefs) => set({ prefs }),
  show: (panel) => {
    if (!narrow()) keep("side", true)
    set({ panel, side: true })
  },
  toggle: (p) => {
    const { panel, side, show } = get()
    if (p && p !== panel) return show(p)
    if (!narrow()) keep("side", !side)
    set({ side: !side })
  },
  fold: () => {
    if (get().side && narrow()) set({ side: false })
  },
  fit: () => set({ side: !narrow() && read("side", true) }),
  stat: (tab, s) =>
    set((st) => {
      const stats = { ...st.stats }
      if (s) stats[tab] = s
      else delete stats[tab]
      return { stats }
    }),
  pin: (key) => {
    const pins = get().pins.includes(key) ? get().pins.filter((p) => p !== key) : [...get().pins, key]
    keep("pins", pins)
    set({ pins })
  },
}))
