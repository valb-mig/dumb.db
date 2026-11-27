import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete"

import type { Column } from "@/lib/types"

export type Load = (table: string) => Promise<Column[]>

const part = String.raw`(?:\x60[^\x60]*\x60|"[^"]*"|\[[^\]]*\]|[\w$]+)`
const tok = new RegExp(String.raw`${part}(?:\.${part})*|'(?:[^'\\]|\\.)*'|\S`, "g")
const seg = new RegExp(part, "g")
const tail = new RegExp(String.raw`${part}\.[\w$]*`)

const lead = new Set(["from", "join", "update"])

const words = new Set(
  [
    "as on using where join inner left right full cross outer natural straight_join set group order having limit offset union except",
    "intersect window returning for lock values select from and or not partition force ignore use lateral",
  ]
    .join(" ")
    .split(" "),
)

const unq = (s: string) => (/^[`"[]/.test(s) ? s.slice(1, -1) : s)

const ident = (s: string | undefined) => !!s && /^[`"[\w$]/.test(s)

export function refs(sql: string) {
  const out = new Map<string, string>()
  const t = sql.match(tok) ?? []
  for (let i = 0; i < t.length; i++) {
    if (!lead.has(t[i].toLowerCase())) continue
    let j = i + 1
    while (ident(t[j]) && !words.has(t[j].toLowerCase())) {
      const table = unq(t[j].match(seg)!.at(-1)!)
      out.set(table.toLowerCase(), table)
      j++
      if (t[j]?.toLowerCase() === "as") j++
      if (ident(t[j]) && !words.has(t[j].toLowerCase())) out.set(unq(t[j++]).toLowerCase(), table)
      if (t[j] !== ",") break
      j++
    }
  }
  return out
}

export const source =
  (load: () => Load) =>
  async (ctx: CompletionContext): Promise<CompletionResult | null> => {
    const m = ctx.matchBefore(tail)
    if (!m) return null
    const dot = m.text.lastIndexOf(".")
    const doc = ctx.state.doc.toString()
    const end = doc.indexOf(";", ctx.pos)
    const stmt = doc.slice(doc.lastIndexOf(";", ctx.pos - 1) + 1, end < 0 ? undefined : end)
    const table = refs(stmt).get(unq(m.text.slice(0, dot)).toLowerCase())
    if (!table) return null
    const cols = await load()(table)
    if (ctx.aborted || !cols.length) return null
    return {
      from: m.from + dot + 1,
      options: cols.map((c) => ({ label: c.name, type: "property", detail: c.ty, boost: c.pk ? 1 : 0 })),
      validFor: /^[\w$]*$/,
    }
  }
