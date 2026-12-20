import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** What a person is about to delete: one Session, or a Project's. */
export type Deleting =
  | { kind: "session"; name: string; working: boolean }
  | { kind: "project"; name: string; count: number }

/**
 * Asks before a deletion, which can't be undone, and offers archiving
 * instead. Nothing is deleted until the person says Delete.
 */
export function DeleteDialog({
  deleting,
  onDelete,
  onClose,
}: {
  deleting: Deleting | null
  onDelete: () => Promise<unknown>
  onClose: () => void
}) {
  const [pending, setPending] = useState(false)
  const remove = async () => {
    setPending(true)
    try {
      await onDelete()
      onClose()
    } finally {
      setPending(false)
    }
  }
  return (
    <Dialog open={!!deleting} onOpenChange={(open) => !open && onClose()}>
      {deleting && (
        <DialogContent data-delete={deleting.kind} showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{title(deleting)}</DialogTitle>
            <DialogDescription>{what(deleting)}</DialogDescription>
          </DialogHeader>
          <p className="text-small text-muted-foreground">
            {instead(deleting)}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="destructive" pending={pending} onClick={remove}>
              {deleting.kind === "project"
                ? `Delete ${sessionsCount(deleting.count)}`
                : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}

const sessionsCount = (count: number) =>
  `${count} Session${count === 1 ? "" : "s"}`

const title = (deleting: Deleting) =>
  deleting.kind === "session"
    ? "Delete this Session?"
    : `Delete the Sessions in ${deleting.name}?`

const what = (deleting: Deleting) =>
  deleting.kind === "session"
    ? `“${deleting.name}” and its conversation are deleted from this Host. This can't be undone.`
    : `${deleting.count === 1 ? "Its Session" : `All ${sessionsCount(deleting.count)}`} in ${deleting.name} and their conversations are deleted from this Host. This can't be undone.`

const instead = (deleting: Deleting) =>
  deleting.kind === "session"
    ? `${deleting.working ? "Its Agent is stopped first. " : ""}Archive it instead to keep it out of the Rail.`
    : "The folder and its files are not touched. Archive its Sessions instead to keep them."
