import { useVirtualizer } from "@tanstack/react-virtual"
import { ChevronRight, Eye, Pin, PinOff, Table2 } from "lucide-react"
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu"

import { size } from "@/lib/format"
import { clip } from "@/lib/ipc"
import type { Table } from "@/lib/types"
import { cn } from "@/lib/utils"
import { key, useConns } from "@/stores/conns"
import { useMigrate } from "@/stores/migrate"
import { nextQuery, useTabs } from "@/stores/tabs"
import { pinKey, useUi } from "@/stores/ui"

import { heights, items } from "./items"

function Head({ label, n, open, onClick }: { label: string; n: number; open?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} disabled={!onClick} className="flex h-8 w-full items-center gap-2 px-4 text-[11px] tracking-wider text-faint uppercase">
      {label}
      <span className="tabular-nums">{n}</span>
      {onClick && <ChevronRight className={cn("ml-auto size-3.5 transition-transform", open && "rotate-90")} />}
    </button>
  )
}

const Row = memo(function Row({ conn, db, t, on, pinned }: { conn: string; db: string; t: Table; on: boolean; pinned: boolean }) {
  const open = useTabs((s) => s.open)
  const pin = useUi((s) => s.pin)
  const Icon = t.view ? Eye : Table2

  return (
    <div
      onClick={() => open({ kind: "table", conn, db, table: t.name })}
      className={cn(
        "group mx-2 flex h-[26px] cursor-default items-center gap-2 rounded-md px-2 text-[13px] text-muted-foreground hover:bg-hover hover:text-foreground",
        on && "bg-hover text-foreground",
      )}
    >
      <Icon className="size-3.5 shrink-0 text-faint" />
      <span className="truncate">{t.name}</span>
      <span className="ml-auto shrink-0 font-mono text-[10.5px] text-faint group-hover:hidden">{size(t.size)}</span>
      <button
        onClick={(e) => {
          e.stopPropagation()
          pin(pinKey(conn, db, t.name))
        }}
        className="ml-auto hidden shrink-0 text-faint group-hover:block hover:text-foreground"
      >
        {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
      </button>
    </div>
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
  const on = useTabs((s) => {
    const t = s.tabs.find((x) => x.id === s.active)
    return t?.kind === "table" && t.conn === active && t.db === cur ? t.table : null
  })
  const migrate = useMigrate((s) => s.show)
  const [views, setViews] = useState(false)
  const [menu, setMenu] = useState<Table | null>(null)
  const f = useDeferredValue(filter)
  const box = useRef<HTMLDivElement>(null)

  const fixed = useMemo(() => new Set(pins), [pins])
  const list = useMemo(() => items(all ?? [], f, (t) => fixed.has(pinKey(active ?? "", cur ?? "", t.name)), views), [all, f, fixed, active, cur, views])
  const id = useCallback((i: number) => list[i].key, [list])
  const v = useVirtualizer({
    count: list.length,
    getScrollElement: () => box.current,
    estimateSize: (i) => heights[list[i].kind],
    getItemKey: id,
    overscan: 12,
    paddingEnd: 12,
  })

  useEffect(() => {
    box.current?.scrollTo({ top: 0 })
  }, [f])

  if (!active) return <p className="px-4 py-6 text-xs text-faint">Nenhuma conexão aberta.</p>
  if (fail)
    return (
      <div className="flex flex-col items-start gap-3 px-4 py-6">
        <p className="font-mono text-[11.5px] break-all text-removed select-text">{fail}</p>
        <button onClick={() => connect(active)} className="text-xs text-muted-foreground hover:text-foreground">
          Tentar de novo
        </button>
      </div>
    )
  if (busy || !all || !cur) return <p className="px-4 py-6 text-xs text-faint">Conectando…</p>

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
      <ContextMenuTrigger render={<div ref={box} className="min-h-0 flex-1 overflow-y-auto" />}>
        <div className="relative" style={{ height: v.getTotalSize() }}>
          {v.getVirtualItems().map((it) => {
            const x = list[it.index]
            return (
              <div key={it.key} data-i={it.index} className="absolute inset-x-0 top-0" style={{ height: it.size, transform: `translateY(${it.start}px)` }}>
                {x.kind === "head" && <Head label={x.label} n={x.n} open={x.open} onClick={x.open === undefined ? undefined : () => setViews(!views)} />}
                {x.kind === "row" && <Row conn={active} db={cur} t={x.t} on={x.t.name === on} pinned={fixed.has(pinKey(active, cur, x.t.name))} />}
              </div>
            )
          })}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        {menu && (
          <>
            <ContextMenuItem
              onClick={() =>
                open({ kind: "query", conn: active, db: cur, title: nextQuery(useTabs.getState().tabs), sql: `SELECT * FROM ${menu.name} LIMIT 100` })
              }
            >
              Nova consulta
            </ContextMenuItem>
            <ContextMenuItem onClick={() => clip(menu.name)}>Copiar nome</ContextMenuItem>
            <ContextMenuItem onClick={() => pin(k)}>{fixed.has(k) ? "Desafixar" : "Fixar"}</ContextMenuItem>
            {!menu.view && (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem onClick={() => migrate(active, cur, [menu.name])}>Migrar…</ContextMenuItem>
              </>
            )}
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function Pins() {
  const pins = useUi((s) => s.pins)
  const list = useConns((s) => s.list)
  const open = useTabs((s) => s.open)
  if (!pins.length) return <p className="px-4 py-6 text-xs text-faint">Fixe tabelas pelo alfinete na lista.</p>

  return (
    <div className="py-2">
      {pins.map((p) => {
        const [conn, db, table] = p.split("/")
        const c = list.find((x) => x.id === conn)
        return (
          <button
            key={p}
            onClick={() => open({ kind: "table", conn, db, table })}
            className="mx-2 flex h-[26px] w-[calc(100%-16px)] items-center gap-2 rounded-md px-2 text-left text-[13px] text-muted-foreground hover:bg-hover hover:text-foreground"
          >
            <Table2 className="size-3.5 shrink-0 text-faint" />
            <span className="truncate">{table}</span>
            <span className="ml-auto shrink-0 truncate text-[11px] text-faint">{c?.name}</span>
          </button>
        )
      })}
    </div>
  )
}
