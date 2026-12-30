import type { Ask, Op } from "@/lib/types"

export const label = (client: string) => (/claude/i.test(client) ? "Claude Code" : client)

export const when = (at: number) => {
  const m = Math.round((Date.now() - at) / 60_000)
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

export const hm = (at: number) => new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

const verbs: Partial<Record<Op, string>> = { update: "mudar", insert: "incluir", delete: "apagar" }

export const wish = (a: Pick<Ask, "ops" | "rows" | "limit">) => {
  if (a.limit != null) return `ler até ${a.limit.toLocaleString("pt-BR")} linhas`
  const acts = a.ops.flatMap((o) => verbs[o] ?? [])
  const rows = acts.length
    ? `${acts.join(" e ")} ${a.rows != null ? `cerca de ${a.rows.toLocaleString("pt-BR")} ${a.rows === 1 ? "linha" : "linhas"}` : "linhas"}`
    : ""
  const alter = a.ops.includes("alter") ? "mudar a estrutura" : ""
  return [rows, alter].filter(Boolean).join(" e ") || "executar um comando"
}
