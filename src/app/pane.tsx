import { AgentView } from "@/features/agent/view"
import { ConnView } from "@/features/conn/view"
import { QueryView } from "@/features/query/view"
import { TableView } from "@/features/table/view"
import { cn } from "@/lib/utils"
import { nextQuery, useTabs } from "@/stores/tabs"
import { useConns } from "@/stores/conns"

export function Pane({ onDirty }: { onDirty: (tab: string, d: boolean) => void }) {
  const { tabs, active, open } = useTabs()
  const cur = useConns((s) => s.active)
  const db = useConns((s) => s.db)

  if (!tabs.length)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-faint">
        <p className="text-[13px]">Abra uma tabela ou comece uma consulta.</p>
        {cur && (
          <button
            onClick={() => open({ kind: "query", conn: cur, db: db[cur] ?? null, title: nextQuery(tabs), sql: "" })}
            className="rounded-md border px-3 py-1.5 text-[13px] text-muted-foreground hover:bg-hover hover:text-foreground"
          >
            Nova consulta
          </button>
        )}
      </div>
    )

  return (
    <div className="relative min-h-0 flex-1">
      {tabs.map((t) => (
        <div key={t.id} className={cn("absolute inset-0 flex flex-col", t.id !== active && "invisible")}>
          {t.kind === "table" && <TableView tab={t} on={t.id === active} onDirty={(d) => onDirty(t.id, d)} />}
          {t.kind === "query" && <QueryView tab={t} on={t.id === active} onDirty={(d) => onDirty(t.id, d)} />}
          {t.kind === "conn" && <ConnView tab={t} />}
          {t.kind === "agent" && <AgentView />}
        </div>
      ))}
    </div>
  )
}
