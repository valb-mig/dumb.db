import { KeyRound } from "lucide-react"

import { Code } from "@/features/query/code"
import type { Shape } from "@/lib/types"

function Head({ children }: { children: string }) {
  return <h3 className="mb-2 text-[11px] tracking-wider text-faint uppercase">{children}</h3>
}

export function ShapeView({ s }: { s: Shape }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto px-6 py-5 @max-md:px-4">
      <Head>Colunas</Head>
      <div className="mb-8 overflow-x-auto">
        <table className="w-full min-w-xl text-[12.5px]">
          <thead>
            <tr className="h-8 border-b text-left text-[11px] text-faint">
              <th className="w-8 font-normal">#</th>
              <th className="font-normal">Nome</th>
              <th className="font-normal">Tipo</th>
              <th className="font-normal">Nulo</th>
              <th className="font-normal">Padrão</th>
              <th className="font-normal">Comentário</th>
            </tr>
          </thead>
          <tbody>
            {s.columns.map((c, i) => (
              <tr key={c.name} className="h-8 border-b border-line">
                <td className="font-mono text-[11px] text-faint">{i + 1}</td>
                <td>
                  <span className="flex items-center gap-1.5">
                    {c.name}
                    {c.pk && <KeyRound className="size-3 text-faint" />}
                  </span>
                </td>
                <td className="font-mono text-[12px] text-kw">
                  {c.ty}
                  {c.auto && <span className="ml-2 text-faint">auto</span>}
                </td>
                <td className="text-muted-foreground">{c.null ? "sim" : ""}</td>
                <td className="font-mono text-[12px] text-muted-foreground">{c.default ?? ""}</td>
                <td className="max-w-80 truncate text-muted-foreground" title={c.comment ?? undefined}>
                  {c.comment}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mb-8 grid grid-cols-2 gap-10 @max-3xl:grid-cols-1">
        <div>
          <Head>Índices</Head>
          {s.indexes.map((x) => (
            <div key={x.name} className="flex h-8 min-w-0 items-center gap-3 border-b border-line text-[12.5px]">
              <span className="w-40 shrink-0 truncate @max-sm:w-28">{x.name}</span>
              <span className="truncate font-mono text-[12px] text-muted-foreground">{x.cols.join(", ")}</span>
              <span className="ml-auto shrink-0 text-[11px] text-faint">{x.primary ? "primária" : x.unique ? "única" : ""}</span>
            </div>
          ))}
        </div>
        <div>
          <Head>Chaves estrangeiras</Head>
          {!s.fks.length && <p className="text-[12.5px] text-faint">Nenhuma.</p>}
          {s.fks.map((f) => (
            <div key={f.name} className="flex h-8 min-w-0 items-center gap-3 border-b border-line font-mono text-[12px] whitespace-nowrap">
              <span className="truncate">{f.cols.join(", ")}</span>
              <span className="text-faint">→</span>
              <span className="truncate text-muted-foreground">
                {f.table}({f.refs.join(", ")})
              </span>
            </div>
          ))}
        </div>
      </div>
      <Head>Código</Head>
      <div className="rounded-md border bg-card py-2">
        <Code text={s.ddl} />
      </div>
    </div>
  )
}
