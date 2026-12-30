import { ClipboardCopy, FileCode, Server } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Choice } from "@/components/choice"
import { Mark } from "@/components/origin"
import { Page, Section } from "@/components/page"
import { Seg } from "@/components/seg"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { count, size } from "@/lib/format"
import { clip, ipc, onBus, savePath } from "@/lib/ipc"
import type { Fail, How, Job } from "@/lib/types"
import { key, useConns } from "@/stores/conns"
import type { Question } from "@/stores/sure"
import { type Tab, useTabs } from "@/stores/tabs"

import { Pick, type Sel } from "./pick"
import { type Item, Progress } from "./progress"
import { Route } from "./route"

const modes: [How, string][] = [
  ["insert", "Só inserir"],
  ["wipe", "Apagar as do destino e inserir"],
  ["ignore", "Inserir e pular as repetidas"],
  ["replace", "Substituir as repetidas"],
  ["upsert", "Atualizar as repetidas"],
  ["none", "Não copiar linhas"],
]

const leave: Question = { title: "Fechar a aba da migração?", text: "Ela continua andando, sem mostrar o progresso.", yes: "Fechar aba" }

type Kind = "conn" | "file" | "text"

function Tick({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: string }) {
  return (
    <label className="flex items-center gap-2">
      <Checkbox checked={on} onCheckedChange={(v) => set(!!v)} />
      {children}
    </label>
  )
}

const input =
  "h-[34px] min-w-0 rounded-md border bg-background px-3 font-mono text-[13px] outline-none placeholder:text-faint hover:border-strong focus:border-pencil"

export default function MigrateView({ tab }: { tab: Extract<Tab, { kind: "migrate" }> }) {
  const list = useConns((s) => s.list)
  const live = useConns((s) => s.live)
  const cache = useConns((s) => s.tables)
  const hold = useTabs((s) => s.hold)
  const src = list.find((c) => c.id === tab.conn)

  const [sel, setSel] = useState<Sel>({ db: tab.db, tables: tab.tables })
  const [o, setO] = useState({ drop_db: false, create_db: false, drop_table: false, create_table: true, how: "insert" as How, kb: 1024 })
  const [kind, setKind] = useState<Kind>("conn")
  const [to, setTo] = useState<{ id: string; db: string }>({ id: "", db: "" })
  const [dbs, setDbs] = useState<string[]>([])
  const [path, setPath] = useState(`${tab.db}.sql`)
  const [job, setJob] = useState<string | null>(null)
  const [items, setItems] = useState<Record<string, Item>>({})
  const [phase, setPhase] = useState<"idle" | "running" | "done" | "error">("idle")

  const peers = list.filter((c) => c.engine === src?.engine)
  const dst = list.find((c) => c.id === to.id)

  useEffect(() => {
    if (!src) return
    const other = peers.find((c) => c.id !== src.id) ?? src
    setTo({ id: other.id, db: other.id === src.id ? "" : tab.db })
  }, [src?.id])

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

  useEffect(() => hold(tab.id, phase === "running" ? leave : null), [phase, hold, tab.id])

  const bytes = useMemo(() => {
    const t = src ? cache[key(src.id, sel.db)] : undefined
    return sel.tables.reduce((a, n) => a + (t?.find((x) => x.name === n)?.size ?? 0), 0)
  }, [sel, cache, src])

  if (!src) return null

  const n = sel.tables.length
  const warn =
    kind !== "conn"
      ? null
      : o.drop_db
        ? `O banco ${to.db} será apagado`
        : o.how === "wipe"
          ? `As linhas atuais ${n === 1 ? "da tabela" : `das ${n} tabelas`} serão apagadas`
          : o.drop_table
            ? `${n === 1 ? "A tabela será recriada" : `As ${n} tabelas serão recriadas`} sem as linhas atuais`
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
      } else toast.success(`Migração pronta: ${count(rows)} linhas em ${(r.ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`)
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

  const into = kind === "conn" ? { conn: dst, name: dst?.name ?? "", db: to.db } : { name: kind === "file" ? path || "Arquivo .sql" : "Área de transferência" }
  const done = Object.values(items).filter((x) => x.state === "done").length
  const tables = `${n} ${n === 1 ? "tabela" : "tabelas"}`
  const route = (
    <Route
      from={{ conn: src, name: src.name, db: sel.db, note: "Só leitura" }}
      to={{
        ...into,
        note: phase === "idle" ? (warn ?? "Recebe as tabelas") : phase === "done" ? "Pronto" : "Recebe as linhas",
        risk: phase === "idle" && !!warn,
      }}
      load={phase === "idle" ? (bytes ? size(bytes) : tables) : `${done} de ${n} ${n === 1 ? "pronta" : "prontas"}`}
    />
  )

  if (phase !== "idle")
    return (
      <Page
        title={phase === "running" ? `Migrando ${tables}` : phase === "done" ? `${tables} ${n === 1 ? "migrada" : "migradas"}` : "A migração parou"}
        note={phase === "error" ? "O que já tinha sido copiado continua no destino." : undefined}
        actions={
          busy ? (
            <Button variant="outline" size="lg" onClick={() => job && ipc.cancel(job)}>
              Cancelar
            </Button>
          ) : (
            <Button variant="outline" size="lg" onClick={() => setPhase("idle")}>
              Voltar às opções
            </Button>
          )
        }
      >
        {route}
        <Section title="Tabelas">
          <Progress order={sel.tables} items={items} />
        </Section>
      </Page>
    )

  return (
    <Page
      title="Migrar tabelas"
      note="Copia de um banco para outro. A origem não muda."
      actions={
        <Button size="lg" onClick={run} disabled={!ready}>
          Migrar {n > 0 && tables}
        </Button>
      }
    >
      {route}
      <div className="grid grid-cols-2 items-start gap-x-12 gap-y-8 @max-4xl:grid-cols-1">
        <Pick conn={src.id} dbs={live[src.id]?.dbs ?? [sel.db]} sel={sel} setSel={setSel} />
        <div className="flex min-w-0 flex-col gap-8">
          <Section title="Para onde">
            <Seg<Kind>
              value={kind}
              onChange={setKind}
              items={[
                [
                  "conn",
                  <>
                    <Server />
                    Conexão
                  </>,
                ],
                [
                  "file",
                  <>
                    <FileCode />
                    Arquivo .sql
                  </>,
                ],
                [
                  "text",
                  <>
                    <ClipboardCopy />
                    Copiar SQL
                  </>,
                ],
              ]}
            />
            {kind === "conn" && (
              <div className="grid grid-cols-2 gap-3 @max-md:grid-cols-1">
                <Choice
                  value={to.id}
                  onChange={(id) => setTo({ id, db: id === src.id ? "" : sel.db })}
                  items={peers.map((c) => [
                    c.id,
                    <>
                      <Mark conn={c} />
                      {c.name}
                    </>,
                  ])}
                />
                <input
                  value={to.db}
                  onChange={(e) => setTo({ ...to, db: e.target.value })}
                  list={`into-${tab.id}`}
                  placeholder="banco"
                  aria-label="Banco de destino"
                  spellCheck={false}
                  className={input}
                />
                <datalist id={`into-${tab.id}`}>
                  {dbs.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
            )}
            {kind === "file" && (
              <div className="flex gap-3">
                <input
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  aria-label="Arquivo de destino"
                  spellCheck={false}
                  className={`${input} flex-1`}
                />
                <Button variant="outline" className="h-[34px]" onClick={choose}>
                  Escolher
                </Button>
              </div>
            )}
          </Section>
          <Section title="Linhas">
            <Choice value={o.how} items={modes} onChange={(how) => setO({ ...o, how })} />
          </Section>
          <Section title="Antes de copiar">
            <div className="grid w-fit grid-cols-2 gap-x-6 gap-y-2">
              <Tick on={o.create_table} set={(v) => setO({ ...o, create_table: v })}>
                Criar tabela
              </Tick>
              <Tick on={o.drop_table} set={(v) => setO({ ...o, drop_table: v })}>
                Apagar tabela
              </Tick>
              <Tick on={o.create_db} set={(v) => setO({ ...o, create_db: v })}>
                Criar banco
              </Tick>
              <Tick on={o.drop_db} set={(v) => setO({ ...o, drop_db: v })}>
                Apagar banco
              </Tick>
            </div>
          </Section>
          <label className="flex w-36 flex-col gap-1.5">
            <span className="text-[13px] font-medium text-muted-foreground">INSERT de até (KB)</span>
            <input
              value={o.kb}
              onChange={(e) => setO({ ...o, kb: Math.max(0, +e.target.value.replace(/\D/g, "") || 0) })}
              className={input}
              inputMode="numeric"
            />
          </label>
        </div>
      </div>
    </Page>
  )
}
