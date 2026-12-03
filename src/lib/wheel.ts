import type { WheelEvent } from "react"

export const sideways = (e: WheelEvent<HTMLElement>) => {
  if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY
}
