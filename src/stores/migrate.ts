import { create } from "zustand"

interface State {
  open: boolean
  conn: string | null
  db: string | null
  tables: string[]
  show: (conn: string, db: string, tables?: string[]) => void
  hide: () => void
}

export const useMigrate = create<State>((set) => ({
  open: false,
  conn: null,
  db: null,
  tables: [],
  show: (conn, db, tables = []) => set({ open: true, conn, db, tables }),
  hide: () => set({ open: false }),
}))
