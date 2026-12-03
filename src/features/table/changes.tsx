import { Copy, TriangleAlert, X } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Code } from "@/features/query/code"
import { clip } from "@/lib/ipc"

const edge = (s: string) => (s.startsWith("UPDATE") ? "var(--pending)" : s.startsWith("INSERT") ? "var(--added)" : "var(--removed)")

export function Changes({
  n,
  sql,
  onPreview,
  onDrop,
  onSave,
  busy,
  tx,
}: {
  n: number
  sql: string[] | null
  onPreview: () => void
  onDrop: () => void
  onSave: () => void
  busy: boolean
  tx: boolean
}) {
  const [open, setOpen] = useState(false)
  if (!n) return null

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-5 z-30 flex justify-center">
      <div className="pointer-events-auto flex max-w-full items-center gap-1 rounded-lg border border-strong bg-popover p-1 pl-3 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,.45)]">
        <span className="mr-2 flex items-center gap-2 text-[13px] @max-sm:mr-1">
          <span className="size-1.5 rounded-full bg-pending" />
          {n}
          <span className="@max-sm:hidden">{n === 1 ? "alteração" : "alterações"}</span>
        </span>
        {!tx && (
          <Tooltip>
            <TooltipTrigger render={<span className="mr-2 flex items-center gap-1 text-[12px] text-pending" />}>
              <TriangleAlert className="size-3.5" />
              <span className="@max-xl:hidden">sem transação</span>
            </TooltipTrigger>
            <TooltipContent className="max-w-72">
              Tabela sem transação (MyISAM, por exemplo). As linhas são conferidas antes de gravar, mas se algo falhar no meio, o que veio antes fica gravado.
            </TooltipContent>
          </Tooltip>
        )}
        <Popover
          open={open}
          onOpenChange={(o) => {
            setOpen(o)
            if (o) onPreview()
          }}
        >
          <PopoverTrigger render={<Button variant="ghost" size="sm" />}>Ver SQL</PopoverTrigger>
          <PopoverContent side="top" sideOffset={10} className="w-[720px] max-w-[calc(100vw-120px)] gap-0 p-0">
            <div className="flex h-9 items-center border-b px-3 text-[12px] text-muted-foreground">
              SQL
              <button onClick={() => sql && clip(sql.join(";\n") + ";")} className="ml-auto text-faint hover:text-foreground">
                <Copy className="size-3.5" />
              </button>
              <button onClick={() => setOpen(false)} className="ml-3 text-faint hover:text-foreground">
                <X className="size-3.5" />
              </button>
            </div>
            <div className="max-h-72 overflow-auto py-2">
              <Code text="BEGIN;" />
              {sql?.map((s, i) => (
                <div key={i} style={{ boxShadow: `inset 2px 0 0 ${edge(s)}` }}>
                  <Code text={`${s};`} />
                </div>
              ))}
              <Code text="COMMIT;" />
            </div>
          </PopoverContent>
        </Popover>
        <Button variant="ghost" size="sm" onClick={onDrop} className="text-muted-foreground">
          Descartar
        </Button>
        <Button size="sm" onClick={onSave} disabled={busy}>
          Salvar
        </Button>
      </div>
    </div>
  )
}
