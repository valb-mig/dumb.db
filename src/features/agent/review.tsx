import { useState } from "react"
import { toast } from "sonner"

import { Dot } from "@/app/dot"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Editor } from "@/features/query/editor"
import { color } from "@/lib/conn"
import type { Ask, Fail } from "@/lib/types"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"

import { label, when } from "./fmt"
import { Ops } from "./ops"

const none: string[] = []

const nocols = async () => []

const tall = (sql: string) => Math.min(Math.max(sql.split("\n").length, 3), 16) * 22 + 24

function Body({ a }: { a: Ask }) {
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
    <>
      <div className="border-b px-5 py-4 max-md:px-4">
        <div className="flex items-center gap-3">
          <DialogTitle className="truncate text-[15px] font-medium">
            {label(a.client)} quer {read ? "consultar" : "executar"}
          </DialogTitle>
          <Ops a={a} />
        </div>
        <p className="mt-1 flex min-w-0 items-center gap-2 text-[12.5px] text-muted-foreground">
          <Dot color={color(c)} />
          <span className="truncate">{a.name}</span>
          {a.db && (
            <>
              <span className="text-faint">/</span>
              <span className="truncate">{a.db}</span>
            </>
          )}
          <span className="shrink-0 text-faint">· {when(a.at)}</span>
        </p>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-5 py-4 max-md:px-4">
        {a.why && <p className="text-[13px]">{a.why}</p>}
        <div className="shrink-0 overflow-hidden rounded-md border" style={{ height: tall(sql) }}>
          <Editor key={rev} value={a.sql} engine={c?.engine ?? "mysql"} tables={none} cols={nocols} onChange={setSql} onRun={() => go(true)} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11.5px] text-muted-foreground">
          {a.rows != null && <span>≈ {a.rows.toLocaleString("pt-BR")} linhas</span>}
          {read && <span>até {a.limit} linhas</span>}
          {edited && (
            <span className="flex items-center gap-2 font-sans text-[12px] text-pending">
              editado
              <button onClick={undo} disabled={busy} className="text-faint hover:text-foreground">
                desfazer
              </button>
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t px-5 py-3 max-md:px-4">
        <span className="text-[11.5px] text-faint max-sm:hidden">Ctrl+Enter aprova</span>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={() => go(false)} disabled={busy} className="text-muted-foreground">
            Recusar
          </Button>
          <Button onClick={() => go(true)} disabled={busy}>
            {edited ? "Aprovar editado" : read ? "Aprovar e consultar" : "Aprovar e executar"}
          </Button>
        </div>
      </div>
    </>
  )
}

export function Review() {
  const a = useAgent((s) => s.asks.find((x) => x.id === s.open))
  const review = useAgent((s) => s.review)

  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && review(null)}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[720px] max-w-[calc(100vw-48px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[720px] max-md:max-w-[calc(100vw-24px)]">
        {a && <Body key={a.id} a={a} />}
      </DialogContent>
    </Dialog>
  )
}
