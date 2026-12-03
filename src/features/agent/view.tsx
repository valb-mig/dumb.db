import { Settings } from "lucide-react"
import { useEffect, useState } from "react"

import { Dot } from "@/app/dot"
import { color } from "@/lib/conn"
import type { Note } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"
import { useUi } from "@/stores/ui"

import { days, hm, label } from "./fmt"

const tone = (n: Note) =>
  n.bad ? "text-removed" : n.tag === "na fila" ? "text-pending" : n.tag?.includes("mascarad") ? "text-sensitive" : "text-muted-foreground"

function Row({ n }: { n: Note }) {
  const c = useConns((s) => s.list.find((x) => x.name === n.conn))
  const [open, setOpen] = useState(false)

  return (
    <div
      onClick={() => !getSelection()?.toString() && setOpen(!open)}
      className="grid cursor-default grid-cols-[44px_minmax(0,1fr)] gap-3 border-t border-line py-3 text-[12.5px] hover:bg-hover/40"
    >
      <span title={new Date(n.at).toLocaleString("pt-BR")} className="pt-px font-mono text-[11px] text-faint">
        {hm(n.at)}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-medium">{n.tool}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <Dot color={color(c)} />
            <span className="truncate">{n.conn}</span>
            {n.db && (
              <>
                <span className="text-faint">/</span>
                <span className="truncate">{n.db}</span>
              </>
            )}
          </span>
          <span className="text-faint">{label(n.client)}</span>
          {n.tag && <span className={cn("ml-auto text-[11.5px]", tone(n))}>{n.tag}</span>}
        </div>
        <p className={cn("font-mono text-[11.5px] text-muted-foreground", open ? "break-words whitespace-pre-wrap select-text" : "truncate")}>{n.text}</p>
      </div>
    </div>
  )
}

export function AgentView() {
  const { notes, mcp, auto, load } = useAgent()
  const setPrefs = useUi((s) => s.setPrefs)

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!mcp?.away) return
    const t = setInterval(() => load().catch(() => {}), 2000)
    return () => clearInterval(t)
  }, [mcp?.away, load])

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-4xl px-8 py-6 @max-md:px-4">
        <div className="mb-2 flex min-w-0 items-center">
          <h1 className="shrink-0 text-[17px] font-medium">Agente</h1>
          {auto && (
            <button onClick={() => setPrefs(true)} className="ml-3 shrink-0 rounded bg-pending-soft px-1.5 py-px text-[11.5px] text-pending">
              Modo auto
            </button>
          )}
          <button
            onClick={() => setPrefs(true)}
            className="ml-auto flex min-w-0 items-center gap-2 pl-3 text-[12px] text-muted-foreground hover:text-foreground"
          >
            <span className={cn("size-1.5 shrink-0 rounded-full", mcp?.away || mcp?.on ? "bg-added" : mcp?.error ? "bg-removed" : "bg-faint")} />
            <span className="truncate">
              {mcp?.away ? "MCP rodando em background (serviço dumb-db)" : `Servidor MCP ${mcp?.error ? "com erro" : mcp?.on ? "ligado" : "desligado"}`}
            </span>
            <Settings className="size-3.5 shrink-0" />
          </button>
        </div>
        <p className="text-[12.5px] text-faint">
          {mcp?.away
            ? auto
              ? "Pedidos de aprovação não chegam nesta janela, mas com o Modo auto ligado eles rodam direto."
              : "Pedidos de aprovação não chegam nesta janela: com o Modo auto desligado, voltam recusados para o agente."
            : auto
              ? "Modo auto ligado: o que pediria aprovação roda direto."
              : "Pedidos de aprovação aparecem no canto inferior direito, em qualquer aba."}
        </p>
        {notes.length ? (
          days(notes).map((g) => (
            <section key={g.day} className="mt-8">
              <h3 className="mb-1 text-[11px] tracking-wider text-faint uppercase">{g.day}</h3>
              {g.notes.map((n, i) => (
                <Row key={`${n.at}-${i}`} n={n} />
              ))}
            </section>
          ))
        ) : (
          <p className="mt-16 text-center text-[13px] text-faint">Nenhuma chamada do agente ainda.</p>
        )}
      </div>
    </div>
  )
}
