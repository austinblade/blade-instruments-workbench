import type { ChangedFile } from "@workbench/host-api"
import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** What a person is about to discard: one file, or every unstaged one. */
export type Discarding =
  | { kind: "file"; file: ChangedFile }
  | { kind: "all"; files: readonly ChangedFile[] }

/**
 * Asks before discarding, which can't be undone. Nothing is discarded
 * until the person says so; Don't ask again turns Ask before discarding
 * off, in General in Settings, where it turns back on.
 */
export function DiscardDialog({
  discarding,
  onDiscard,
  onClose,
}: {
  discarding: Discarding | null
  /** Discard it; `dontAsk` if the person ticked Don't ask again. */
  onDiscard: (dontAsk: boolean) => void
  onClose: () => void
}) {
  const [dontAsk, setDontAsk] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const close = () => {
    setDontAsk(false)
    onClose()
  }
  const copy = discarding ? copyFor(discarding) : null
  return (
    <Dialog open={!!discarding} onOpenChange={(open) => !open && close()}>
      {copy && (
        <DialogContent
          data-discard={copy.kind}
          showCloseButton={false}
          // Cancel, not Don't ask again: the first thing a key reaches.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            cancel.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:items-center">
            <label className="flex items-center gap-2 text-small text-foreground sm:mr-auto">
              <Checkbox
                data-dont-ask
                checked={dontAsk}
                onCheckedChange={(on) => setDontAsk(on === true)}
              />
              Don’t ask again
            </label>
            <Button ref={cancel} variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              data-discard-confirm
              onClick={() => {
                onDiscard(dontAsk)
                close()
              }}
            >
              {copy.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}

const UNDONE = "This can’t be undone."

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1)
const isNew = (file: ChangedFile) => file.status === "untracked"
const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`

function copyFor(discarding: Discarding) {
  if (discarding.kind === "file") {
    const { path } = discarding.file
    return isNew(discarding.file)
      ? {
          kind: "new",
          title: `Delete ${baseName(path)}?`,
          body: `${path} is new, so discarding deletes it. ${UNDONE}`,
          confirm: "Delete",
        }
      : {
          kind: "file",
          title: `Discard changes to ${baseName(path)}?`,
          body: `${path} goes back to its last commit. ${UNDONE}`,
          confirm: "Discard",
        }
  }
  return {
    kind: "all",
    title: `Discard ${files(discarding.files.length)}?`,
    body: `${whatGoes(discarding.files)} ${UNDONE}`,
    confirm: "Discard all",
  }
}

/** What Discard all does to each kind of file: tracked go back, new go. */
function whatGoes(all: readonly ChangedFile[]) {
  const fresh = all.filter(isNew).length
  const tracked = all.length - fresh
  const back =
    tracked === 1
      ? "1 file goes back to its last commit"
      : `${tracked} files go back to their last commit`
  const gone = `${fresh} new ${fresh === 1 ? "file is" : "files are"} deleted`
  if (!fresh) return `${back}.`
  if (!tracked) return `${gone}.`
  return `${back}, and ${gone}.`
}
