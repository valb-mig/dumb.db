import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export function Page({ title, note, actions, children }: { title: ReactNode; note?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="flex max-w-[1168px] flex-col gap-8 px-8 pt-6 pb-12 @max-md:px-4 @max-md:pt-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
            <h1 className="text-[30px] leading-[1.15] font-bold tracking-[-0.02em]">{title}</h1>
            {note && <div className="text-faint">{note}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}

export function Split({ children, side }: { children: ReactNode; side: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_288px] items-start gap-x-12 gap-y-8 @max-4xl:grid-cols-1">
      <div className="flex min-w-0 flex-col gap-8">{children}</div>
      <aside className="flex min-w-0 flex-col gap-8">{side}</aside>
    </div>
  )
}

export function Section({ title, right, children, className }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3", className)}>
      {title && (
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] leading-[1.3] font-semibold">{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

export function Fact({ name, children, mono }: { name: ReactNode; children?: ReactNode; mono?: boolean }) {
  return (
    <div className="flex min-h-9 min-w-0 items-center justify-between gap-3 border-t py-1">
      <span className={cn("min-w-0 break-words", mono ? "font-mono text-[13px] select-text" : "text-muted-foreground")}>{name}</span>
      <span className="flex min-w-0 shrink-0 items-center gap-1 text-[13px] text-faint">{children}</span>
    </div>
  )
}
