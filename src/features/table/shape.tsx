import { Copy, KeyRound, Link2 } from "lucide-react"

import { Fact, Section, Split } from "@/components/page"
import { Button } from "@/components/ui/button"
import Code from "@/features/query/code"
import { clip } from "@/lib/ipc"
import type { Engine, Shape } from "@/lib/types"

const heads = ["Nome", "Tipo", "Aceita NULL", "Padrão", "Comentário"]

export default function ShapeView({ s, engine }: { s: Shape; engine: Engine }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="max-w-[1168px] px-8 pt-2 pb-12 @max-md:px-4">
        <Split
          side={
            <>
              <Section title="Índices">
                <div>
                  {s.indexes.map((x) => (
                    <Fact key={x.name} mono name={x.cols.join(", ")}>
                      {x.primary ? "chave primária" : x.unique ? `${x.name}, único` : x.name}
                    </Fact>
                  ))}
                </div>
              </Section>
              {!!s.fks.length && (
                <Section title="Aponta para">
                  <div>
                    {s.fks.map((f) => (
                      <Fact key={f.name} mono name={f.cols.join(", ")}>
                        <Link2 className="size-3.5" />
                        <span title={f.refs.join(", ")}>{f.table}</span>
                      </Fact>
                    ))}
                  </div>
                </Section>
              )}
            </>
          }
        >
          <Section title="Colunas">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="h-9 border-y text-left text-[13px]">
                    {heads.map((h) => (
                      <th key={h} className="pr-4 font-semibold whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="select-text">
                  {s.columns.map((c) => (
                    <tr key={c.name} className="h-9 border-b border-line">
                      <td className="pr-4">
                        <span className="flex items-center gap-1.5">
                          {c.name}
                          {c.pk && <KeyRound className="size-3 text-faint" />}
                        </span>
                      </td>
                      <td className="pr-4 font-mono text-[13px] text-num">{c.ty}</td>
                      <td className="pr-4 text-faint">{c.null ? "sim" : ""}</td>
                      <td className="pr-4 font-mono text-[13px]">{c.auto ? "automático" : c.default}</td>
                      <td className="max-w-80 truncate text-faint" title={c.comment ?? undefined}>
                        {c.comment}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
          <Section
            title="Código"
            right={
              <Button variant="ghost" onClick={() => clip(s.ddl)}>
                <Copy />
                Copiar
              </Button>
            }
          >
            <div className="overflow-hidden rounded-lg bg-card py-3">
              <Code text={s.ddl} engine={engine} />
            </div>
          </Section>
        </Split>
      </div>
    </div>
  )
}
