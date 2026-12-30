import { lazy, Suspense, useEffect, useRef } from "react"
import { toast } from "sonner"

import { useAgent } from "@/stores/agent"
import { useSure } from "@/stores/sure"
import { useTabs } from "@/stores/tabs"

import { Card } from "./card"

const Review = lazy(() => import("./review"))

export function Asks() {
  const asks = useAgent((s) => s.asks)
  const open = useAgent((s) => s.asks.some((a) => a.id === s.open))
  const home = useTabs((s) => s.tabs.find((t) => t.id === s.active)?.kind === "agent")
  const asking = useSure((s) => !!s.ask)
  const quiet = home || open || asking
  const shown = useRef(new Set<string>())
  const later = useRef(new Set<string>())

  useEffect(() => {
    const live = new Set(quiet ? [] : asks.filter((a) => !later.current.has(a.id)).map((a) => a.id))
    for (const a of asks) {
      if (!live.has(a.id) || shown.current.has(a.id)) continue
      shown.current.add(a.id)
      const put = () => {
        later.current.add(a.id)
        shown.current.delete(a.id)
        toast.dismiss(a.id)
      }
      toast.custom(() => <Card a={a} onLater={put} />, { id: a.id, duration: Infinity, dismissible: false })
    }
    for (const id of shown.current) {
      if (live.has(id)) continue
      shown.current.delete(id)
      toast.dismiss(id)
    }
  }, [asks, quiet])

  return <Suspense>{open && <Review />}</Suspense>
}
