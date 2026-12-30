import { Pencil } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Origin } from "@/components/origin"
import { Page, Section, Split } from "@/components/page"
import { Button } from "@/components/ui/button"
import Code from "@/features/query/code"
import { days } from "@/lib/days"
import type { Ask, Fail, Note } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"

import { hm, label, when, wish } from "./fmt"
import { Auto, Server } from "./server"

const STEP = 50

function Item({ a, first }: { a: Ask; first: boolean }) {
  const c = useConns((s) => s.list.find((x) => x.id === a.conn))
  const decide = useAgent((s) => s.decide)
  const review = useAgent((s) => s.review)
  const [busy, setBusy] = useState(false)

  const go = async (ok: boolean) => {
    setBusy(true)
    try {
      await decide(a.id, ok)
    } catch (e) {
      toast.error((e as Fail).message ?? String(e))
      setBusy(false)
    }
  }

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-pencil p-4">
      <div>
        <h3 className="text-base font-semibold first-letter:uppercase">{wish(a)}</h3>
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-faint">
          <Origin conn={c} name={a.name} db={a.db} />
          <span>
            {label(a.client)}, {when(a.at)}
          </span>
        </p>
      </div>
      {a.why && <p className="[overflow-wrap:anywhere] text-muted-foreground select-text">{a.why}</p>}
      <div className="max-h-72 overflow-auto rounded-md bg-card py-2">
        <Code text={a.sql} engine={c?.engine} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant={first ? "default" : "outline"} onClick={() => go(true)} disabled={busy}>
          {a.limit != null ? "Aprovar leitura" : "Aprovar e executar"}
        </Button>
        <Button variant="outline" onClick={() => review(a.id)} disabled={busy}>
          <Pencil />
          Editar SQL
        </Button>
        <Button variant="ghost" onClick={() => go(false)} disabled={busy}>
          Recusar
        </Button>
      </div>
    </section>
  )
}

function Done({ n }: { n: Note }) {
  const [open, setOpen] = useState(false)
  return (
    <div
      onClick={() => !getSelection()?.toString() && setOpen(!open)}
      className="grid cursor-pointer grid-cols-[48px_minmax(0,1fr)_fit-content(50%)] gap-x-3 gap-y-0.5 border-t py-3 hover:bg-hover @max-md:grid-cols-[48px_minmax(0,1fr)]"
    >
      <span title={new Date(n.at).toLocaleString("pt-BR")} className="text-[13px] text-faint">
        {hm(n.at)}
      </span>
      <span className="truncate">
        {n.tool} em {n.conn}
        {n.db && <span className="text-faint"> / {n.db}</span>}
      </span>
      <span className={cn("text-[13px] text-faint @min-md:text-right @max-md:col-start-2", n.bad && "text-removed", n.tag === "na fila" && "text-pencil")}>
        {n.tag}
      </span>
      <span className={cn("col-start-2 col-end-[-1] font-mono text-[13px] text-faint", open ? "break-words whitespace-pre-wrap select-text" : "truncate")}>
        {open ? n.text : n.text.slice(0, 300)}
      </span>
    </div>
  )
}

export default function AgentView() {
  const { asks, notes, mcp, load, read, rest } = useAgent()
  const [n, setN] = useState(STEP)

  useEffect(() => {
    read()
    return rest
  }, [read, rest])

  useEffect(() => {
    if (!mcp?.away) return
    const t = setInterval(() => document.visibilityState === "visible" && load().catch(() => {}), 2000)
    return () => clearInterval(t)
  }, [mcp?.away, load])

  const groups = useMemo(() => days((notes ?? []).slice(0, n), (x) => x.at), [notes, n])

  return (
    <Page title="Agente" note="O que a IA pede e faz nos seus bancos">
      <Split
        side={
          <>
            <Server />
            <Auto />
          </>
        }
      >
        {!!asks.length && (
          <Section title="Esperam você">
            {asks.map((a, i) => (
              <Item key={a.id} a={a} first={!i} />
            ))}
          </Section>
        )}
        {groups.map((g) => (
          <Section key={g.day} title={g.day}>
            <div>
              {g.items.map((x, i) => (
                <Done key={`${x.at}-${i}`} n={x} />
              ))}
            </div>
          </Section>
        ))}
        {notes && notes.length > n && (
          <Button variant="outline" className="w-fit" onClick={() => setN(n + STEP)}>
            Mostrar mais
          </Button>
        )}
        {notes && !notes.length && !asks.length && <p className="text-faint">O agente ainda não usou nenhuma conexão.</p>}
      </Split>
    </Page>
  )
}
