import { create } from "zustand"

export interface Question {
  title: string
  text?: string
  yes: string
}

export const discard: Question = { title: "Descartar as alterações não salvas?", yes: "Descartar" }

interface State {
  ask: Question | null
  answer: (ok: boolean) => void
}

let reply: ((ok: boolean) => void) | null = null

export const useSure = create<State>((set) => ({
  ask: null,
  answer: (ok) => {
    const done = reply
    reply = null
    set({ ask: null })
    done?.(ok)
  },
}))

export function sure(ask: Question) {
  if (reply) return Promise.resolve(false)
  return new Promise<boolean>((done) => {
    reply = done
    useSure.setState({ ask })
  })
}
