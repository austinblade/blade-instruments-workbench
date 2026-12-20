import { useNavigate } from "@tanstack/react-router"
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useHost, useSessions } from "@/modules/connection"

const NewSessionContext = createContext<(project?: string) => void>(() => {})

/**
 * Opens the New Session dialog, from anywhere in the Workbench: with
 * `project` filled in, if it is given.
 */
export const useNewSession = () => useContext(NewSessionContext)

/** The New Session dialog, and ⌘N to open it. */
export function NewSessionProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  // Each opening starts afresh, with the Project it was opened for.
  const [opening, setOpening] = useState({ count: 0, project: "" })
  const start = (project = "") => {
    setOpening(({ count }) => ({ count: count + 1, project }))
    setOpen(true)
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "n") {
        event.preventDefault()
        setOpening(({ count }) => ({ count: count + 1, project: "" }))
        setOpen(true)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  return (
    <NewSessionContext.Provider value={start}>
      {children}
      <NewSessionDialog
        key={opening.count}
        prefill={opening.project}
        open={open}
        onOpenChange={setOpen}
      />
    </NewSessionContext.Provider>
  )
}

function NewSessionDialog({
  prefill,
  open,
  onOpenChange,
}: {
  prefill: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const host = useHost()
  const navigate = useNavigate()
  const recent = [...new Set(useSessions().map((s) => s.project))].reverse()
  const [project, setProject] = useState(prefill)
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError(undefined)
    try {
      const id = await host.open(project)
      onOpenChange(false)
      setProject("")
      await navigate({ to: "/sessions/$id", params: { id } })
    } catch (failed) {
      setError((failed as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New Session</DialogTitle>
            <DialogDescription className="sr-only">
              Open a Session in a Project on this Host.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="new-session-project">Project</Label>
            <Input
              id="new-session-project"
              className="font-mono text-code"
              placeholder="~/dev/project"
              autoComplete="off"
              spellCheck={false}
              value={project}
              aria-invalid={error ? true : undefined}
              aria-describedby="new-session-help"
              onChange={(event) => setProject(event.target.value)}
            />
            <p
              id="new-session-help"
              className="text-small text-muted-foreground"
            >
              {error ??
                "The folder the Agent works in, on this Host. A folder picker comes later."}
            </p>
          </div>
          {recent.length > 0 && (
            <div className="grid gap-1">
              <p className="font-pixel text-pixel-label text-muted-foreground uppercase">
                Recent Projects
              </p>
              {recent.slice(0, 5).map((path) => (
                <Button
                  key={path}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="justify-start font-mono text-code"
                  onClick={() => setProject(path)}
                >
                  <span className="truncate">{path}</span>
                </Button>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!project.trim()} pending={pending}>
              Open Session
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
