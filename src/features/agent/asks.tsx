import { useEffect, useRef } from "react"
import { toast } from "sonner"

import { useAgent } from "@/stores/agent"

import { Card } from "./card"
import { Review } from "./review"

export function Asks() {
  const asks = useAgent((s) => s.asks)
  const shown = useRef(new Set<string>())

  useEffect(() => {
    const live = new Set(asks.map((a) => a.id))
    for (const a of asks) {
      if (shown.current.has(a.id)) continue
      shown.current.add(a.id)
      toast.custom(() => <Card a={a} />, { id: a.id, duration: Infinity, dismissible: false })
    }
    for (const id of shown.current) {
      if (live.has(id)) continue
      shown.current.delete(id)
      toast.dismiss(id)
    }
  }, [asks])

  return <Review />
}
