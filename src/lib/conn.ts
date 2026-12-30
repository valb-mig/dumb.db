import type { Conn, Rules } from "./types"

export const gray = "#6e6e6e"

export const tones: Record<string, { name: string; tone: string }> = {
  "#e5484d": { name: "vermelho", tone: "var(--removed)" },
  "#e2a336": { name: "âmbar", tone: "var(--pending)" },
  "#46a758": { name: "verde", tone: "var(--added)" },
  "#3e7bd6": { name: "azul", tone: "var(--pencil)" },
  "#8e7cc3": { name: "violeta", tone: "var(--sensitive)" },
  [gray]: { name: "cinza", tone: "var(--faint)" },
}

export const color = (c: Conn | undefined) => tones[c?.color ?? gray]?.tone ?? c!.color!

export const rules = (c: Conn, db: string | null): Rules => (db && c.policy.dbs[db]) || c.policy.base
