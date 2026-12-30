import { Copy, TriangleAlert } from "lucide-react"
import { lazy, Suspense, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { clip } from "@/lib/ipc"

const Code = lazy(() => import("@/features/query/code"))

const edge = (s: string) => (s.startsWith("UPDATE") ? "border-pending" : s.startsWith("INSERT") ? "border-added" : "border-removed")

interface Props {
  n: number
  rev: unknown
  where: string
  sql: string[] | null
  onPreview: () => void
  onDrop: () => void
  onSave: () => void
  busy: boolean
  tx: boolean
}

export function Changes({ n, rev, where, sql, onPreview, onDrop, onSave, busy, tx }: Props) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (open && n) onPreview()
    if (!n) setOpen(false)
  }, [open, rev])

  if (!n) return null

  return (
    <div className="pointer-events-none absolute inset-x-8 bottom-6 z-30 flex justify-center @max-md:inset-x-3">
      <section
        aria-label="Alterações não salvas"
        className="pointer-events-auto w-full max-w-[820px] overflow-hidden rounded-lg border border-pending bg-popover shadow-lg"
      >
        {open && (
          <div className="max-h-64 overflow-auto border-b bg-card py-3">
            <Suspense>
              <Code text="BEGIN;" />
              {sql?.map((s, i) => (
                <div key={i} className={`border-l-3 [&>pre]:pl-[13px] ${edge(s)}`}>
                  <Code text={`${s};`} />
                </div>
              ))}
              <Code text="COMMIT;" />
            </Suspense>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 py-2 pr-2 pl-4">
          <p className="mr-auto flex items-center gap-2 font-semibold">
            <span className="size-2 rounded-full bg-pending" />
            {n} {n === 1 ? "alteração não salva" : "alterações não salvas"}
          </p>
          {!tx && (
            <span
              title="Esta tabela não tem transação (MyISAM, por exemplo). As linhas são conferidas antes de gravar, mas se algo falhar no meio, o que veio antes fica gravado."
              className="flex items-center gap-1.5 text-[13px] text-pending"
            >
              <TriangleAlert className="size-3.5" />
              sem transação
            </span>
          )}
          {open && (
            <Button variant="ghost" size="icon" aria-label="Copiar SQL" title="Copiar SQL" onClick={() => sql && clip(`${sql.join(";\n")};`)}>
              <Copy />
            </Button>
          )}
          <Button variant="ghost" onClick={() => setOpen(!open)}>
            {open ? "Esconder SQL" : "Ver SQL"}
          </Button>
          <Button variant="ghost" onClick={onDrop}>
            Descartar
          </Button>
          <Button onClick={onSave} disabled={busy} title="Ctrl+S">
            Salvar em {where}
          </Button>
        </div>
      </section>
    </div>
  )
}
