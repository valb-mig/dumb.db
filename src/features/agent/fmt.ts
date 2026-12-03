import type { Note } from "@/lib/types"

export const label = (client: string) => (/claude/i.test(client) ? "Claude Code" : client)

export const when = (at: number) => {
  const m = Math.round((Date.now() - at) / 60_000)
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

export const hm = (at: number) => new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

export const day = (at: number, now: number) => {
  const d = new Date(at).toDateString()
  const t = new Date(now)
  if (d === t.toDateString()) return "Hoje"
  t.setDate(t.getDate() - 1)
  if (d === t.toDateString()) return "Ontem"
  return new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
}

export const days = (notes: Note[], now = Date.now()) =>
  notes.reduce<{ day: string; notes: Note[] }[]>((g, n) => {
    const k = day(n.at, now)
    const last = g[g.length - 1]
    if (last?.day === k) last.notes.push(n)
    else g.push({ day: k, notes: [n] })
    return g
  }, [])
