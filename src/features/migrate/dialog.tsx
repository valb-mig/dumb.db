import { ArrowRight, ClipboardCopy, FileCode, Loader2, Plug, TriangleAlert } from "lucide-react"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Dot } from "@/app/dot"
import { Choice } from "@/components/choice"
import { Seg } from "@/components/seg"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { color, loud } from "@/lib/conn"
import { size } from "@/lib/format"
import { clip, ipc, onBus, savePath } from "@/lib/ipc"
import type { Fail, How, Job } from "@/lib/types"
import { key, useConns } from "@/stores/conns"
import { useMigrate } from "@/stores/migrate"

import { Pick, type Sel } from "./pick"
import { type Item, Progress } from "./progress"

const modes: [How, string][] = [
  ["none", "Nenhum"],
  ["insert", "Inserir"],
  ["wipe", "Remover e inserir"],
  ["ignore", "Inserir ignorando duplicados"],
  ["replace", "Substituir"],
  ["upsert", "Atualizar existentes"],
]

type Kind = "conn" | "file" | "text"

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-8 shrink-0 grid-cols-[96px_minmax(0,1fr)] items-center gap-4 max-md:grid-cols-1 max-md:gap-1.5">
      <span className="text-[12.5px] text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">{children}</div>
    </div>
  )
}

function Tick({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: string }) {
  return (
    <label className="flex items-center gap-2 text-[13px]">
      <Checkbox checked={on} onCheckedChange={(v) => set(!!v)} />
      {children}
    </label>
  )
}

export function Migrate() {
  const { open, conn: from, db: fromDb, tables: preset, hide } = useMigrate()
  const list = useConns((s) => s.list)
  const live = useConns((s) => s.live)
  const cache = useConns((s) => s.tables)
  const src = list.find((c) => c.id === from)

  const [sel, setSel] = useState<Sel>({ db: "", tables: [] })
  const [o, setO] = useState({ drop_db: false, create_db: false, drop_table: false, create_table: true, how: "insert" as How, kb: 1024 })
  const [kind, setKind] = useState<Kind>("conn")
  const [to, setTo] = useState<{ id: string; db: string }>({ id: "", db: "" })
  const [dbs, setDbs] = useState<string[]>([])
  const [path, setPath] = useState("")
  const [job, setJob] = useState<string | null>(null)
  const [items, setItems] = useState<Record<string, Item>>({})
  const [phase, setPhase] = useState<"idle" | "running" | "done" | "error">("idle")

  const peers = list.filter((c) => c.engine === src?.engine)
  const dst = list.find((c) => c.id === to.id)

  useEffect(() => {
    if (!open || !src || !fromDb) return
    setSel({ db: fromDb, tables: preset })
    setPhase("idle")
    setItems({})
    const other = peers.find((c) => c.id !== src.id) ?? src
    setTo({ id: other.id, db: other.id === src.id ? "" : fromDb })
    setPath(`${fromDb}.sql`)
  }, [open])

  useEffect(() => {
    if (!to.id) return
    ;(live[to.id] ? Promise.resolve(live[to.id]) : ipc.connect(to.id)).then((x) => setDbs(x.dbs)).catch(() => setDbs([]))
  }, [to.id])

  useEffect(() => {
    if (!job) return
    const off = onBus((e) => e.type === "migrate" && e.id === job && setItems((s) => ({ ...s, [e.table]: { done: e.done, total: e.total, state: e.state } })))
    return () => {
      off.then((f) => f())
    }
  }, [job])

  const bytes = useMemo(() => {
    const t = src ? cache[key(src.id, sel.db)] : undefined
    return sel.tables.reduce((a, n) => a + (t?.find((x) => x.name === n)?.size ?? 0), 0)
  }, [sel, cache, src])

  if (!src || !fromDb) return null

  const n = sel.tables.length
  const target = kind === "conn" ? dst : undefined
  const warn =
    kind !== "conn"
      ? null
      : o.drop_db
        ? `O banco ${to.db} será eliminado em ${dst?.name}.`
        : o.how === "wipe"
          ? `Os dados ${n === 1 ? "da tabela" : `das ${n} tabelas`} no destino serão apagados.`
          : o.drop_table
            ? `${n === 1 ? "A tabela será recriada" : `As ${n} tabelas serão recriadas`} no destino, sem os dados atuais.`
            : null
  const ready = n > 0 && (kind === "text" || (kind === "file" ? !!path : !!to.id && !!to.db))
  const busy = phase === "running"

  const run = async () => {
    const id = crypto.randomUUID()
    const j: Job = {
      id,
      conn: src.id,
      db: sel.db,
      tables: sel.tables,
      ...o,
      dest: kind === "conn" ? { kind, id: to.id, db: to.db } : kind === "file" ? { kind, path } : { kind },
    }
    setJob(id)
    setItems({})
    setPhase("running")
    try {
      const r = await ipc.migrate(j)
      setPhase("done")
      const rows = r.tables.reduce((a, [, x]) => a + x, 0)
      if (r.text != null) {
        await clip(r.text)
        toast.success("SQL copiado para a área de transferência")
      } else toast.success(`Migração concluída · ${rows.toLocaleString("pt-BR")} linhas em ${(r.ms / 1000).toLocaleString("pt-BR")} s`)
      if (kind === "conn")
        useConns
          .getState()
          .pick(to.id, to.db)
          .catch(() => {})
    } catch (e) {
      setPhase("error")
      toast.error((e as Fail).message ?? String(e))
    }
  }

  const choose = async () => {
    const p = await savePath(path || `${sel.db}.sql`)
    if (p) setPath(p)
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && hide()}>
      <DialogContent
        showCloseButton={!busy}
        className="flex h-[640px] max-h-[calc(100vh-48px)] w-[1000px] max-w-[calc(100vw-48px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1000px] max-md:max-h-[calc(100vh-24px)] max-md:max-w-[calc(100vw-24px)]"
      >
        <div className="border-b px-5 py-4 max-md:px-4 max-md:py-3">
          <DialogTitle className="text-[15px] font-medium">Migrar dados</DialogTitle>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted-foreground">
            <Dot color={color(src)} />
            {src.name}
            <span className="text-faint">/</span>
            {sel.db}
            <ArrowRight className="size-3.5 text-faint" />
            {kind === "conn" && dst ? (
              <>
                <Dot color={color(dst)} />
                {dst.name}
                <span className="text-faint">/</span>
                {to.db || "—"}
              </>
            ) : kind === "file" ? (
              "arquivo .sql"
            ) : (
              "área de transferência"
            )}
          </p>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)] max-md:grid-cols-1 max-md:grid-rows-2">
          <div className="flex min-h-0 flex-col border-r max-md:border-r-0 max-md:border-b">
            <Pick conn={src.id} dbs={live[src.id]?.dbs ?? [sel.db]} sel={sel} setSel={setSel} />
          </div>
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-5 max-md:px-4 max-md:py-4">
            <Row label="Banco">
              <Tick on={o.drop_db} set={(v) => setO({ ...o, drop_db: v })}>
                Eliminar
              </Tick>
              <Tick on={o.create_db} set={(v) => setO({ ...o, create_db: v })}>
                Criar
              </Tick>
            </Row>
            <Row label="Tabela">
              <Tick on={o.drop_table} set={(v) => setO({ ...o, drop_table: v })}>
                Eliminar
              </Tick>
              <Tick on={o.create_table} set={(v) => setO({ ...o, create_table: v })}>
                Criar
              </Tick>
            </Row>
            <div className="h-px bg-border" />
            <Row label="Dados">
              <Choice value={o.how} items={modes} onChange={(how) => setO({ ...o, how })} className="w-72 max-w-full" />
            </Row>
            <Row label="INSERT máximo">
              <label className="flex h-8 items-center rounded-md border bg-card pr-2.5 focus-within:border-strong">
                <input
                  value={o.kb}
                  onChange={(e) => setO({ ...o, kb: Math.max(0, +e.target.value.replace(/\D/g, "") || 0) })}
                  className="w-20 bg-transparent px-2.5 text-right font-mono text-[12.5px] outline-none"
                  inputMode="numeric"
                />
                <span className="text-[11.5px] text-faint">KB</span>
              </label>
            </Row>
            <div className="h-px bg-border" />
            <Row label="Saída">
              <Seg<Kind>
                value={kind}
                onChange={setKind}
                items={[
                  [
                    "conn",
                    <>
                      <Plug className="size-3.5" />
                      Conexão
                    </>,
                  ],
                  [
                    "file",
                    <>
                      <FileCode className="size-3.5" />
                      Arquivo .sql
                    </>,
                  ],
                  [
                    "text",
                    <>
                      <ClipboardCopy className="size-3.5" />
                      Área de transferência
                    </>,
                  ],
                ]}
              />
            </Row>
            {kind === "conn" && (
              <Row label="Destino">
                <Choice
                  value={to.id}
                  onChange={(id) => setTo({ id, db: id === src.id ? "" : sel.db })}
                  items={peers.map((c) => [
                    c.id,
                    <>
                      <Dot color={color(c)} />
                      {c.name}
                    </>,
                  ])}
                  className="w-56 max-w-full"
                />
                <input
                  value={to.db}
                  onChange={(e) => setTo({ ...to, db: e.target.value })}
                  list="migrate-dbs"
                  placeholder="banco"
                  spellCheck={false}
                  className="h-8 w-44 max-w-full min-w-0 rounded-md border bg-card px-2.5 font-mono text-[12.5px] outline-none focus:border-strong"
                />
                <datalist id="migrate-dbs">
                  {dbs.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </Row>
            )}
            {kind === "file" && (
              <Row label="Arquivo">
                <input
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  spellCheck={false}
                  className="h-8 min-w-0 flex-1 rounded-md border bg-card px-2.5 font-mono text-[12.5px] outline-none focus:border-strong"
                />
                <Button variant="outline" size="sm" className="h-8" onClick={choose}>
                  Escolher
                </Button>
              </Row>
            )}
            {warn && (
              <p className="flex items-center gap-2 rounded-md bg-removed-soft px-3 py-2 text-[12.5px] text-removed">
                <TriangleAlert className="size-3.5 shrink-0" />
                {warn}
                {loud(target) && <span className="font-medium">({target?.name})</span>}
              </p>
            )}
          </div>
        </div>

        {phase !== "idle" && <Progress order={sel.tables} items={items} />}

        <div className="flex h-14 shrink-0 items-center gap-2 border-t px-5 max-md:px-4">
          <span className="truncate text-[12.5px] text-muted-foreground">
            {n} {n === 1 ? "tabela" : "tabelas"}
            {bytes > 0 && <span className="text-faint"> · {size(bytes)}</span>}
          </span>
          <div className="ml-auto flex shrink-0 gap-2">
            {busy ? (
              <Button variant="ghost" onClick={() => job && ipc.cancel(job)} className="text-muted-foreground">
                Cancelar
              </Button>
            ) : (
              <Button variant="ghost" onClick={hide} className="text-muted-foreground">
                {phase === "done" ? "Fechar" : "Cancelar"}
              </Button>
            )}
            <Button onClick={run} disabled={!ready || busy}>
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              Migrar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
