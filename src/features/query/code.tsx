import { highlightCode } from "@lezer/highlight"
import { useMemo } from "react"

import type { Engine } from "@/lib/types"

import { classes, parser } from "./lang"

export default function Code({ text, engine }: { text: string; engine?: Engine }) {
  const parts = useMemo(() => {
    const out: [string, string][] = []
    highlightCode(
      text,
      parser(engine).parse(text),
      classes,
      (s, c) => out.push([s, c]),
      () => out.push(["\n", ""]),
    )
    return out
  }, [text, engine])

  return (
    <pre className="px-4 font-mono text-[13px] leading-[1.65] whitespace-pre-wrap text-foreground select-text">
      {parts.map(([s, c], i) =>
        c ? (
          <span key={i} className={c}>
            {s}
          </span>
        ) : (
          s
        ),
      )}
    </pre>
  )
}
