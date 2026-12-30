import { lazy, Suspense, useEffect } from "react"

import { Toaster } from "@/components/ui/sonner"
import { Asks } from "@/features/agent/asks"
import { Side } from "@/features/conn/side"
import { onBus } from "@/lib/ipc"
import { cn } from "@/lib/utils"
import { useAgent } from "@/stores/agent"
import { useConns } from "@/stores/conns"
import { useSure } from "@/stores/sure"
import { useTabs } from "@/stores/tabs"
import { slim, useUi } from "@/stores/ui"

import { Pane } from "./pane"
import { Tabs } from "./tabs"

const Sure = lazy(() => import("./sure"))

const last = () => {
  try {
    return localStorage.getItem("conn")
  } catch {
    return null
  }
}

export function App() {
  const side = useUi((s) => s.side)
  const held = useTabs((s) => !!s.active && !!s.held[s.active])
  const fold = useUi((s) => s.fold)
  const asking = useSure((s) => !!s.ask)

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
      const { active, ask, shut } = useTabs.getState()
      const { active: conn, db } = useConns.getState()
      if (e.key === "t" && conn) {
        e.preventDefault()
        ask(conn, db[conn] ?? null)
      }
      if (e.key === "b") {
        e.preventDefault()
        useUi.getState().toggle()
      }
      if (e.key === "w" && active) {
        e.preventDefault()
        shut(active)
      }
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [])

  return (
    <>
      <div className={cn("relative grid h-screen grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]", side && "md:grid-cols-[272px_minmax(0,1fr)]")}>
        {side && <Side />}
        <main className="@container flex min-h-0 min-w-0 flex-col">
          <Tabs />
          <Pane />
        </main>
        {side && <div onClick={fold} className="absolute inset-0 z-30 bg-veil md:hidden" />}
      </div>
      <Toaster position="bottom-right" offset={{ bottom: held ? 84 : 24, right: 24 }} visibleToasts={4} />
      <Asks />
      <Suspense>{asking && <Sure />}</Suspense>
    </>
  )
}
