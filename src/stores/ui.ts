import { create } from "zustand"

interface State {
  side: boolean
  pins: string[]
  toggle: () => void
  fold: () => void
  fit: () => void
  pin: (key: string) => void
  unpin: (conn: string) => void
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
  side: read("side", true),
  pins: read<string[]>("pins", []),
  toggle: () => {
    const side = !get().side
    if (!narrow()) keep("side", side)
    set({ side })
  },
  fold: () => {
    if (get().side && narrow()) set({ side: false })
  },
  fit: () => set({ side: !narrow() && read("side", true) }),
  pin: (key) => {
    const pins = get().pins.includes(key) ? get().pins.filter((p) => p !== key) : [...get().pins, key]
    keep("pins", pins)
    set({ pins })
  },
  unpin: (conn) => {
    const pins = get().pins.filter((p) => !p.startsWith(`${conn}/`))
    keep("pins", pins)
    set({ pins })
  },
}))
