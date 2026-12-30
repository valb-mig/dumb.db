export const day = (at: number, now: number) => {
  const d = new Date(at).toDateString()
  const t = new Date(now)
  if (d === t.toDateString()) return "Hoje"
  t.setDate(t.getDate() - 1)
  if (d === t.toDateString()) return "Ontem"
  return new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
}

export const days = <T>(list: T[], at: (x: T) => number, now = Date.now()) =>
  list.reduce<{ day: string; items: T[] }[]>((g, x) => {
    const k = day(at(x), now)
    const last = g[g.length - 1]
    if (last?.day === k) last.items.push(x)
    else g.push({ day: k, items: [x] })
    return g
  }, [])
