import { Settings } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"
import { toast } from "sonner"

import { Dot } from "@/app/dot"
import { Button } from "@/components/ui/button"
import { Editor } from "@/features/query/editor"
import { color } from "@/lib/conn"
import type { Ask, Fail, Note, Op } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"
import { useUi } from "@/stores/ui"

const tint: Partial<Record<Op, string>> = {
  read: "text-muted-foreground",
  update: "text-pending",
  insert: "text-added",
  delete: "text-removed",
  alter: "text-sensitive",
}

const none: string[] = []

const nocols = async () => []

const tall = (sql: string) => Math.min(Math.max(sql.split("\n").length, 2), 14) * 22 + 24

const when = (at: number) => {
  const m = Math.round((Date.now() - at) / 60_000)
  return m < 1 ? "agora" : m < 60 ? `há ${m} min` : new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

const hm = (at: number) => new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

const label = (client: string) => (/claude/i.test(client) ? "Claude Code" : client)

function Head({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-[11px] tracking-wider text-faint uppercase">
      {children}
      <span className="ml-auto tracking-normal normal-case">{right}</span>
    </h3>
  )
}

function Card({ a }: { a: Ask }) {
  const decide = useAgent((s) => s.decide)
  const c = useConns((s) => s.list.find((x) => x.id === a.conn))
  const [busy, setBusy] = useState(false)
  const [sql, setSql] = useState(a.sql)
  const [rev, setRev] = useState(0)
  const read = a.limit != null
  const edited = sql.trim() !== a.sql.trim()
  const go = async (ok: boolean) => {
    if (busy) return
    setBusy(true)
    try {
      await decide(a.id, ok, ok && edited ? sql : null)
    } catch (e) {
      toast.error((e as Fail).message ?? String(e))
      setBusy(false)
    }
  }
  const undo = () => {
    setSql(a.sql)
    setRev(rev + 1)
  }

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center gap-2 px-4 pt-3 text-[12.5px]">
        <span className="font-medium">{label(a.client)}</span>
        <span className="text-faint">{when(a.at)}</span>
        <span className="ml-auto flex items-center gap-2 text-muted-foreground">
          <Dot color={color(c)} />
          {a.name}
          {a.db && (
            <>
              <span className="text-faint">/</span>
              {a.db}
            </>
          )}
        </span>
        {a.ops
          .filter((o) => read || o !== "read")
          .map((o) => (
            <span key={o} className={cn("rounded border px-1.5 font-mono text-[10.5px] uppercase", tint[o])}>
              {o}
            </span>
          ))}
      </div>
      {a.why && <p className="px-4 pt-1.5 text-[12.5px] text-muted-foreground">{a.why}</p>}
      <div className="mx-4 my-3 overflow-hidden rounded-md" style={{ height: tall(sql) }}>
        <Editor key={rev} value={a.sql} engine={c?.engine ?? "mysql"} tables={none} cols={nocols} onChange={setSql} onRun={() => go(true)} />
      </div>
      <div className="flex items-center gap-3 px-4 pb-3 text-[12px]">
        {a.rows != null && <span className="font-mono text-[11.5px] text-muted-foreground">≈ {a.rows.toLocaleString("pt-BR")} linhas</span>}
        {read && <span className="font-mono text-[11.5px] text-muted-foreground">até {a.limit} linhas</span>}
        {edited && (
          <span className="flex items-center gap-2 text-pending">
            editado
            <button onClick={undo} disabled={busy} className="text-faint hover:text-foreground">
              desfazer
            </button>
          </span>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => go(false)} disabled={busy} className="text-muted-foreground">
            Recusar
          </Button>
          <Button size="sm" onClick={() => go(true)} disabled={busy}>
            {edited ? "Aprovar editado" : read ? "Aprovar e consultar" : "Aprovar e executar"}
          </Button>
        </div>
      </div>
    </div>
  )
}

function Line({ n }: { n: Note }) {
  const tone = n.bad ? "text-removed" : n.tag === "na fila" ? "text-pending" : n.tag?.includes("mascarad") ? "text-sensitive" : "text-faint"
  return (
    <div className="grid grid-cols-[44px_1fr] gap-2 border-t border-line py-2.5 text-[12.5px]">
      <span className="font-mono text-[11px] text-faint">{hm(n.at)}</span>
      <div className="min-w-0">
        <p className="truncate">
          <span>{n.tool}</span> <span className="font-mono text-[11.5px] text-muted-foreground">{n.text}</span>
        </p>
        {n.tag && <p className={cn("mt-0.5 truncate text-[11.5px]", tone)}>{n.tag}</p>}
      </div>
    </div>
  )
}

export function AgentView() {
  const { asks, notes, mcp, auto, load } = useAgent()
  const setPrefs = useUi((s) => s.setPrefs)
  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-6xl px-8 py-6">
        <div className="mb-8 flex items-center">
          <h1 className="text-[17px] font-medium">Agente</h1>
          {auto && (
            <button onClick={() => setPrefs(true)} className="ml-3 rounded bg-pending-soft px-1.5 py-px text-[11.5px] text-pending">
              Modo auto
            </button>
          )}
          <button onClick={() => setPrefs(true)} className="ml-auto flex items-center gap-2 text-[12px] text-muted-foreground hover:text-foreground">
            <span className={cn("size-1.5 rounded-full", mcp?.away || mcp?.on ? "bg-added" : mcp?.error ? "bg-removed" : "bg-faint")} />
            {mcp?.away ? "MCP rodando em background (serviço dumb-db)" : `Servidor MCP ${mcp?.error ? "com erro" : mcp?.on ? "ligado" : "desligado"}`}
            <Settings className="size-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-12">
          <section>
            <Head>
              Fila de aprovação <span className="tabular-nums">{asks.length}</span>
            </Head>
            {mcp?.away && (
              <p className="mb-4 text-[12.5px] text-muted-foreground">
                A fila fica com o serviço em background e não chega aqui. Com o Modo auto desligado, o que precisaria de aprovação volta recusado para o agente,
                com essa explicação.
              </p>
            )}
            {asks.length ? (
              <div className="flex flex-col gap-3">
                {asks.map((a) => (
                  <Card key={a.id} a={a} />
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-faint">{auto ? "Modo auto ligado: o que cairia aqui roda direto." : "Nada esperando aprovação."}</p>
            )}
          </section>
          <section>
            <Head>Atividade</Head>
            {notes.length ? notes.slice(0, 20).map((n, i) => <Line key={i} n={n} />) : <p className="text-[13px] text-faint">Nenhuma chamada ainda.</p>}
          </section>
        </div>
      </div>
    </div>
  )
}
