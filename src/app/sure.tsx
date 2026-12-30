import { AlertDialog } from "@base-ui/react/alert-dialog"

import { Button } from "@/components/ui/button"
import { useSure } from "@/stores/sure"

export default function Sure() {
  const ask = useSure((s) => s.ask)
  const answer = useSure((s) => s.answer)
  if (!ask) return null

  return (
    <AlertDialog.Root open onOpenChange={(o) => !o && answer(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-veil" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 flex w-[420px] max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-2 rounded-lg border bg-popover p-6 text-popover-foreground shadow-lg outline-none">
          <AlertDialog.Title className="text-[17px] leading-snug font-semibold [overflow-wrap:anywhere]">{ask.title}</AlertDialog.Title>
          {ask.text && <AlertDialog.Description className="[overflow-wrap:anywhere] text-muted-foreground">{ask.text}</AlertDialog.Description>}
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialog.Close render={<Button variant="ghost" />}>Cancelar</AlertDialog.Close>
            <Button variant="danger" className="border-removed" onClick={() => answer(true)}>
              {ask.yes}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
