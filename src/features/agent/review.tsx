import { Undo2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Origin } from "@/components/origin"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Editor } from "@/features/query/editor"
import type { Ask, Fail } from "@/lib/types"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"

import { label, when, wish } from "./fmt"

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
      <div className="flex flex-col gap-1 px-6 pt-6 pr-12">
        <DialogTitle className="text-[17px] leading-snug font-semibold">
          {label(a.client)} quer {wish(a)}
        </DialogTitle>
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-faint">
          <Origin conn={c} name={a.name} db={a.db} />
          <span>{when(a.at)}</span>
        </p>
      </div>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
        {a.why && <p className="[overflow-wrap:anywhere] text-muted-foreground select-text">{a.why}</p>}
        <div className="shrink-0 overflow-hidden rounded-lg border border-strong" style={{ height: tall(sql) }}>
          <Editor key={rev} value={a.sql} engine={c?.engine ?? "mysql"} tables={none} cols={nocols} onChange={setSql} onRun={() => go(true)} />
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 px-6 pb-6">
        {edited && (
          <>
            <span className="flex items-center gap-2 text-[13px] text-pending">
              <span className="size-2 rounded-full bg-pending" />
              Editado por você
            </span>
            <Button variant="ghost" onClick={undo} disabled={busy}>
              <Undo2 />
              Desfazer
            </Button>
          </>
        )}
        <Button variant="ghost" onClick={() => go(false)} disabled={busy}>
          Recusar
        </Button>
        <Button onClick={() => go(true)} disabled={busy} title="Ctrl+Enter">
          {edited ? "Aprovar o editado" : read ? "Aprovar leitura" : "Aprovar e executar"}
        </Button>
      </div>
    </>
  )
}

export default function Review() {
  const a = useAgent((s) => s.asks.find((x) => x.id === s.open))
  const review = useAgent((s) => s.review)

  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && review(null)}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[680px] max-w-[calc(100vw-48px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[680px] max-md:max-w-[calc(100vw-24px)]">
        {a && <Body key={a.id} a={a} />}
      </DialogContent>
    </Dialog>
  )
}
