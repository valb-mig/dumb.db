import { useCallback, useEffect, useState } from "react"

import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Asks } from "@/features/agent/asks"
import { Side } from "@/features/conn/side"
import { Migrate } from "@/features/migrate/dialog"
import { Prefs } from "@/features/prefs/dialog"
import { onBus } from "@/lib/ipc"
import { cn } from "@/lib/utils"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"
import { nextQuery, useTabs } from "@/stores/tabs"
import { slim, useUi } from "@/stores/ui"

import { Pane } from "./pane"
import { Rail } from "./rail"
import { Status } from "./status"
import { Tabs } from "./tabs"

const last = () => {
  try {
    return localStorage.getItem("conn")
  } catch {
    return null
  }
}

export function App() {
  const [dirty, setDirty] = useState<Record<string, boolean>>({})
  const side = useUi((s) => s.side)
  const fold = useUi((s) => s.fold)
  const onDirty = useCallback((tab: string, d: boolean) => setDirty((s) => (s[tab] === d ? s : { ...s, [tab]: d })), [])

  useEffect(() => {
    const { load, connect } = useConns.getState()
    load().then(() => {
      const list = useConns.getState().list
      const id = list.find((c) => c.id === last())?.id ?? list[0]?.id
      if (id) connect(id).catch(() => {})
    })
    useAgent
      .getState()
      .load()
      .catch(() => {})
    const off = onBus((e) => {
      if (e.type === "conns") useConns.getState().load()
      if (e.type === "queue" || e.type === "agent") useAgent.getState().load()
    })
    return () => {
      off.then((f) => f())
    }
  }, [])

  useEffect(
    () =>
      useConns.subscribe((s) => {
        try {
          if (s.active) localStorage.setItem("conn", s.active)
        } catch {}
      }),
    [],
  )

  useEffect(() => {
    const q = matchMedia(slim)
    const fit = () => useUi.getState().fit()
    q.addEventListener("change", fit)
    const off = useTabs.subscribe(() => useUi.getState().fold())
    return () => {
      q.removeEventListener("change", fit)
      off()
    }
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const { tabs, active, open, close } = useTabs.getState()
      const { active: conn, db } = useConns.getState()
      if (e.key === "t" && conn) {
        e.preventDefault()
        open({ kind: "query", conn, db: db[conn] ?? null, title: nextQuery(tabs), sql: "" })
      }
      if (e.key === "b") {
        e.preventDefault()
        useUi.getState().toggle()
      }
      if (e.key === "w" && active) {
        e.preventDefault()
        close(active)
      }
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [])

  return (
    <TooltipProvider delay={500}>
      <div
        className={cn(
          "relative grid h-screen grid-cols-[48px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]",
          side && "md:grid-cols-[48px_264px_minmax(0,1fr)]",
        )}
      >
        <Rail />
        {side && <Side />}
        <main className="@container flex min-h-0 min-w-0 flex-col">
          <Tabs dirty={dirty} />
          <Pane onDirty={onDirty} />
        </main>
        <Status />
        {side && <div onClick={fold} className="absolute top-0 right-0 bottom-7 left-12 z-30 bg-black/50 md:hidden" />}
      </div>
      <Migrate />
      <Prefs />
      <Toaster position="bottom-right" theme="dark" visibleToasts={4} />
      <Asks />
    </TooltipProvider>
  )
}
