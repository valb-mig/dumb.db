import { lazy, memo, Suspense } from "react"

import { Button } from "@/components/ui/button"
import { Start } from "@/features/conn/start"
import { TableView } from "@/features/table/view"
import { cn } from "@/lib/utils"
import { useConns } from "@/stores/conns"
import { type Tab, useTabs } from "@/stores/tabs"

const QueryView = lazy(() => import("@/features/query/view"))
const ConnView = lazy(() => import("@/features/conn/view"))
const HistoryView = lazy(() => import("@/features/conn/history"))
const MigrateView = lazy(() => import("@/features/migrate/view"))
const AgentView = lazy(() => import("@/features/agent/view"))

const View = memo(function View({ t, on }: { t: Tab; on: boolean }) {
  if (t.kind === "table") return <TableView tab={t} on={on} />
  if (t.kind === "query") return <QueryView tab={t} on={on} />
  if (t.kind === "conn") return <ConnView tab={t} />
  if (t.kind === "history") return <HistoryView tab={t} on={on} />
  if (t.kind === "migrate") return <MigrateView tab={t} />
  return <AgentView />
})

function Empty() {
  const ready = useConns((s) => s.ready)
  const none = useConns((s) => !s.list.length)
  const cur = useConns((s) => s.active)
  const db = useConns((s) => (s.active ? s.db[s.active] : undefined))
  const ask = useTabs((s) => s.ask)

  if (!ready) return null
  if (none) return <Start />
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-faint">
      <p>Abra uma tabela ou comece uma consulta.</p>
      {cur && (
        <Button variant="outline" className="text-foreground" onClick={() => ask(cur, db ?? null)}>
          Nova consulta
        </Button>
      )}
    </div>
  )
}

export function Pane() {
  const tabs = useTabs((s) => s.tabs)
  const active = useTabs((s) => s.active)
  if (!tabs.length) return <Empty />

  return (
    <div className="relative min-h-0 flex-1">
      {tabs.map((t) => (
        <div key={t.id} className={cn("absolute inset-0 flex flex-col [contain:strict]", t.id !== active && "invisible [content-visibility:hidden]")}>
          <Suspense>
            <View t={t} on={t.id === active} />
          </Suspense>
        </div>
      ))}
    </div>
  )
}
