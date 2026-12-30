import { useVirtualizer } from "@tanstack/react-virtual"
import { ChevronRight, Pin, PinOff, Table2, TableProperties } from "lucide-react"
import { memo, type MouseEvent, type ReactNode, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu"
import { color } from "@/lib/conn"
import { size } from "@/lib/format"
import { clip } from "@/lib/ipc"
import type { Table } from "@/lib/types"
import { cn } from "@/lib/utils"
import { key, useConns } from "@/stores/conns"
import { useTabs } from "@/stores/tabs"
import { pinKey, useUi } from "@/stores/ui"

import { type Away, away, heights, items } from "./items"

function Head({ label, n, open, onClick }: { label: string; n: number; open?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} disabled={!onClick} className="flex h-9 w-full items-end gap-1.5 px-5 pb-1.5 text-[13px] font-medium text-faint">
      {label}
      <span className="font-normal">{n}</span>
      {onClick && <ChevronRight className={cn("mb-0.5 ml-auto size-3.5", open && "rotate-90")} />}
    </button>
  )
}

function Line({
  on,
  name,
  note,
  icon,
  pinned,
  id,
  onClick,
}: {
  on?: boolean
  name: string
  note: string
  icon: ReactNode
  pinned: boolean
  id: string
  onClick: () => void
}) {
  const pin = useUi((s) => s.pin)
  const flip = (e: MouseEvent) => {
    e.stopPropagation()
    pin(id)
  }
  return (
    <div
      onClick={onClick}
      className={cn(
        "group mx-3 flex h-[29px] cursor-pointer items-center gap-2 rounded-md px-2 text-muted-foreground hover:bg-hover [&>svg]:size-3.5 [&>svg]:shrink-0",
        on ? "bg-raised font-semibold text-foreground [&>svg]:text-pencil" : "[&>svg]:text-faint",
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="max-w-[45%] shrink-0 truncate text-xs font-normal text-faint group-hover:hidden">{note}</span>
      <button onClick={flip} aria-label={pinned ? "Desafixar" : "Fixar"} className="hidden shrink-0 text-faint group-hover:block hover:text-foreground">
        {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
      </button>
    </div>
  )
}

const Row = memo(function Row({ conn, db, t, on, pinned }: { conn: string; db: string; t: Table; on: boolean; pinned: boolean }) {
  const open = useTabs((s) => s.open)
  return (
    <Line
      on={on}
      name={t.name}
      note={t.view ? "view" : size(t.size)}
      icon={t.view ? <TableProperties /> : <Table2 />}
      pinned={pinned}
      id={pinKey(conn, db, t.name)}
      onClick={() => open({ kind: "table", conn, db, table: t.name })}
    />
  )
})

const Far = memo(function Far({ p, here }: { p: Away; here: boolean }) {
  const open = useTabs((s) => s.open)
  const c = useConns((s) => s.list.find((x) => x.id === p.conn))
  return (
    <Line
      name={p.table}
      note={here ? p.db : (c?.name ?? "")}
      icon={<Table2 style={{ color: color(c) }} />}
      pinned
      id={pinKey(p.conn, p.db, p.table)}
      onClick={() => open({ kind: "table", ...p })}
    />
  )
})

export function Tree({ filter }: { filter: string }) {
  const active = useConns((s) => s.active)
  const cur = useConns((s) => (s.active ? s.db[s.active] : undefined))
  const all = useConns((s) => (s.active && cur ? s.tables[key(s.active, cur)] : undefined))
  const busy = useConns((s) => (s.active ? s.busy[s.active] : false))
  const fail = useConns((s) => (s.active ? s.fail[s.active] : undefined))
  const connect = useConns((s) => s.connect)
  const pins = useUi((s) => s.pins)
  const pin = useUi((s) => s.pin)
  const open = useTabs((s) => s.open)
  const ask = useTabs((s) => s.ask)
  const on = useTabs((s) => {
    const t = s.tabs.find((x) => x.id === s.active)
    return t?.kind === "table" && t.conn === active && t.db === cur ? t.table : null
  })
  const [views, setViews] = useState(false)
  const [menu, setMenu] = useState<Table | null>(null)
  const f = useDeferredValue(filter)
  const box = useRef<HTMLDivElement>(null)

  const fixed = useMemo(() => new Set(pins), [pins])
  const list = useMemo(
    () => items(all ?? [], f, (t) => fixed.has(pinKey(active ?? "", cur ?? "", t.name)), views, away(pins, active ?? "", cur ?? "")),
    [all, f, fixed, pins, active, cur, views],
  )
  const id = useCallback((i: number) => list[i].key, [list])
  const v = useVirtualizer({
    count: list.length,
    getScrollElement: () => box.current,
    estimateSize: (i) => heights[list[i].kind],
    getItemKey: id,
    overscan: 8,
    paddingEnd: 12,
  })

  useEffect(() => {
    box.current?.scrollTo({ top: 0 })
  }, [f])

  if (!active) return null
  if (fail)
    return (
      <div className="flex min-h-0 flex-1 flex-col items-start gap-3 overflow-y-auto px-5 py-4">
        <p className="font-mono text-xs break-words text-removed select-text">{fail}</p>
        <button onClick={() => connect(active)} className="font-medium hover:text-pencil">
          Tentar de novo
        </button>
      </div>
    )
  if (busy || !all || !cur) return <p className="flex-1 px-5 py-4 text-faint">Conectando…</p>

  const at = (el: EventTarget | null) => {
    const x = el instanceof Element ? el.closest<HTMLElement>("[data-i]") : null
    const it = x ? list[Number(x.dataset.i)] : undefined
    return it?.kind === "row" ? it.t : null
  }
  const k = menu ? pinKey(active, cur, menu.name) : ""

  return (
    <ContextMenu
      onOpenChange={(o, d) => {
        if (!o) return
        const t = at(d.event.target)
        if (t) setMenu(t)
        else d.cancel()
      }}
    >
      <ContextMenuTrigger render={<div ref={box} className="min-h-0 flex-1 overflow-y-auto [contain:strict]" />}>
        <div className="relative" style={{ height: v.getTotalSize() }}>
          {v.getVirtualItems().map((it) => {
            const x = list[it.index]
            return (
              <div key={it.key} data-i={it.index} className="absolute inset-x-0 top-0" style={{ height: it.size, transform: `translateY(${it.start}px)` }}>
                {x.kind === "head" && <Head label={x.label} n={x.n} open={x.open} onClick={x.open === undefined ? undefined : () => setViews(!views)} />}
                {x.kind === "row" && <Row conn={active} db={cur} t={x.t} on={x.t.name === on} pinned={fixed.has(pinKey(active, cur, x.t.name))} />}
                {x.kind === "away" && <Far p={x.p} here={x.p.conn === active} />}
              </div>
            )
          })}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        {menu && (
          <>
            <ContextMenuItem onClick={() => ask(active, cur, `SELECT * FROM ${menu.name} LIMIT 100`)}>Nova consulta</ContextMenuItem>
            <ContextMenuItem onClick={() => clip(menu.name)}>Copiar nome</ContextMenuItem>
            <ContextMenuItem onClick={() => pin(k)}>{fixed.has(k) ? "Desafixar" : "Fixar"}</ContextMenuItem>
            {!menu.view && (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem onClick={() => open({ kind: "migrate", conn: active, db: cur, tables: [menu.name] })}>Migrar…</ContextMenuItem>
              </>
            )}
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
