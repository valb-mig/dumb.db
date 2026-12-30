import { useDeferredValue, useEffect, useMemo, useState } from "react"

import { Page, Section } from "@/components/page"
import { Search } from "@/components/search"
import { Button } from "@/components/ui/button"
import { days } from "@/lib/days"
import { ipc } from "@/lib/ipc"
import type { Entry } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useConns } from "@/stores/conns"
import { type Tab, useTabs } from "@/stores/tabs"

const STEP = 50

const when = (e: Entry) => new Date(e.at.replace(" ", "T")).getTime()

export default function HistoryView({ tab, on }: { tab: Extract<Tab, { kind: "history" }>; on: boolean }) {
  const name = useConns((s) => s.list.find((c) => c.id === tab.conn)?.name)
  const ask = useTabs((s) => s.ask)
  const [list, setList] = useState<Entry[] | null>(null)
  const [filter, setFilter] = useState("")
  const [n, setN] = useState(STEP)
  const f = useDeferredValue(filter.trim().toLowerCase())

  useEffect(() => {
    if (on) ipc.history(tab.conn).then(setList)
  }, [on, tab.conn])

  const hit = useMemo(() => (f ? (list ?? []).filter((e) => e.sql.toLowerCase().includes(f)) : (list ?? [])), [list, f])
  const groups = useMemo(() => days(hit.slice(0, n), when), [hit, n])

  return (
    <Page title="Histórico" note={`O que você executou em ${name}. Clicar abre numa consulta nova.`}>
      <Search value={filter} onChange={setFilter} hint="Procurar no SQL" className="max-w-[560px]" />
      {list && !hit.length && <p className="text-faint">{f ? "Nenhuma consulta com esse texto." : "Nada foi executado ainda."}</p>}
      {groups.map((g) => (
        <Section key={g.day} title={g.day}>
          <div>
            {g.items.map((e) => (
              <button
                key={e.id}
                onClick={() => ask(tab.conn, e.db, e.sql)}
                title={e.sql.slice(0, 600)}
                className="grid w-full grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-3 border-t py-3 text-left hover:bg-hover"
              >
                <span className="text-[13px] text-faint">{e.at.slice(11, 16)}</span>
                <span className="truncate font-mono text-[13px]">{e.sql.slice(0, 300)}</span>
                <span className={cn("text-[13px] text-faint", !e.ok && "text-removed")}>{e.ok ? e.db : "deu erro"}</span>
              </button>
            ))}
          </div>
        </Section>
      ))}
      {hit.length > n && (
        <Button variant="outline" className="w-fit" onClick={() => setN(n + STEP)}>
          Mostrar mais
        </Button>
      )}
    </Page>
  )
}
