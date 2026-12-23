import { createContext, useContext, useState, type ReactNode } from "react"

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
  | {
      kind: "project"
      name: string
      /** Every Session it holds on the Host. */
      count: number
      /** How many of `count` are archived, which the Rail doesn't list. */
      archived: number
    }

type Asking = { deleting: Deleting; onDelete: () => Promise<unknown> }

const AskDeleteContext = createContext<(asking: Asking) => void>(() => {})

/** Ask before deleting: the question outlives the row that asked it. */
export const useAskDelete = () => useContext(AskDeleteContext)

/**
 * Holds the delete question above the Rail, so it stays while the Rail
 * folds into a sheet as the window narrows, or the row goes from another
 * Client.
 */
export function DeleteProvider({ children }: { children: ReactNode }) {
  const [asking, setAsking] = useState<Asking | null>(null)
  return (
    <AskDeleteContext.Provider value={setAsking}>
      {children}
      <DeleteDialog
        deleting={asking?.deleting ?? null}
        onDelete={() => asking?.onDelete() ?? Promise.resolve()}
        onClose={() => setAsking(null)}
      />
    </AskDeleteContext.Provider>
  )
}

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
  const [error, setError] = useState<string>()
  const close = () => {
    setError(undefined)
    onClose()
  }
  const remove = async () => {
    setPending(true)
    setError(undefined)
    try {
      await onDelete()
      close()
    } catch (failed) {
      setError((failed instanceof Error && failed.message) || "")
    } finally {
      setPending(false)
    }
  }
  return (
    <Dialog open={!!deleting} onOpenChange={(open) => !open && close()}>
      {deleting && (
        <DialogContent data-delete={deleting.kind} showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{title(deleting)}</DialogTitle>
            <DialogDescription>{what(deleting)}</DialogDescription>
          </DialogHeader>
          <p className="text-small text-muted-foreground">
            {instead(deleting)}
          </p>
          {error !== undefined && (
            <p role="alert" className="text-small text-destructive">
              {error || "Couldn’t delete it. Try again."}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={close}>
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

/** Which Sessions go: a Project's archived ones are named, as the Rail hides them. */
function which(deleting: Extract<Deleting, { kind: "project" }>) {
  const { count, archived, name } = deleting
  if (count === 1)
    return `Its Session in ${name}${archived ? ", which is archived," : ""} and its conversation`
  const some = archived ? `, ${archived} of them archived,` : ""
  return `All ${sessionsCount(count)} in ${name}${some} and their conversations`
}

const what = (deleting: Deleting) =>
  `${deleting.kind === "session" ? `“${deleting.name}” and its conversation` : which(deleting)} are deleted from this Host. This can't be undone.`

const instead = (deleting: Deleting) =>
  deleting.kind === "session"
    ? `${deleting.working ? "Its Agent is stopped first. " : ""}Archive it instead to keep it out of the Rail.`
    : "The folder and its files are not touched. Archive its Sessions instead to keep them."
