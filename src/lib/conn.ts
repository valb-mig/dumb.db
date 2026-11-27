import type { Conn, Rules } from "./types"

export const gray = "#6e6e6e"

export const color = (c: Conn | undefined) => c?.color ?? gray

export const loud = (c: Conn | undefined) => !!c?.color && c.color !== gray

export const rules = (c: Conn, db: string | null): Rules => (db && c.policy.dbs[db]) || c.policy.base
