import type { ReactNode } from "react"

export function Strip({ title, note, actions, children }: { title: string; note: ReactNode; actions: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex shrink-0 flex-col gap-3 px-8 py-3 @max-md:px-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
          <h1 className="truncate text-[22px] leading-tight font-bold tracking-[-0.01em] select-text">{title}</h1>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-faint">{note}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      {children}
    </header>
  )
}
