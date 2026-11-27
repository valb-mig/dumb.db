import { toast } from "sonner"

import { clip, ipc, savePath } from "./ipc"
import type { Fail, Format, Src } from "./types"

export const formats: { f: Format; label: string; ext: string }[] = [
  { f: "csv", label: "CSV", ext: "csv" },
  { f: "tsv", label: "TSV (planilha)", ext: "tsv" },
  { f: "json", label: "JSON", ext: "json" },
  { f: "md", label: "Markdown", ext: "md" },
  { f: "sql", label: "INSERT", ext: "sql" },
]

const of = (f: Format) => formats.find((x) => x.f === f)!

const lines = (n: number, verb: string) => (n === 1 ? `1 linha ${verb}a` : `${n.toLocaleString("pt-BR")} linhas ${verb}as`)

const fail = (e: unknown) => (e as Fail).message ?? String(e)

export async function copy(conn: string, src: Src, f: Format, head = true) {
  try {
    const d = await ipc.export(conn, src, f, head)
    await clip(d.text ?? "")
    toast.success(`${lines(d.rows, "copiad")} como ${of(f).label}`)
  } catch (e) {
    toast.error(fail(e))
  }
}

export async function save(conn: string, src: Src, f: Format, name: string) {
  const x = of(f)
  const path = await savePath(`${name}.${x.ext}`, { name: x.label, ext: x.ext })
  if (!path) return
  toast.promise(ipc.export(conn, src, f, true, path), {
    loading: "Exportando…",
    success: (d) => `${lines(d.rows, "salv")} em ${path}`,
    error: fail,
  })
}
