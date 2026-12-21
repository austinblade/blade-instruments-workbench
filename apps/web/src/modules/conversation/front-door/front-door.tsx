import { useNavigate } from "@tanstack/react-router"
import type { ModelChoice } from "@workbench/host-api"
import { ArrowUpIcon } from "lucide-react"
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { useHost, useModels, useSessions } from "@/modules/connection"

import { AttachmentChip } from "../attachment-chip"
import { AddMenu } from "../composer/add-menu"
import { sent } from "../composer/attaching"
import { Completions, useCompletions } from "../composer/completions"
import { useDropZone } from "../composer/drop-zone"
import { useDrafts } from "../composer/use-drafts"
import { ModelControls } from "../model-controls"
import { ProjectMenu } from "./project-menu"
import { recentProjects } from "./recent"
import { TreePicker, type TreeMode } from "./tree-picker"

/**
 * The New Session front door (Option C): a Composer with where it runs in a
 * tray underneath — Project, read-only branch, Model and Thinking Level.
 * Nothing opens on the Host until the person sends the first Prompt.
 */
export function FrontDoor({
  requestedProject,
  requestedCount = 0,
  browseSignal = 0,
}: {
  requestedProject?: string
  requestedCount?: number
  browseSignal?: number
}) {
  const host = useHost()
  const navigate = useNavigate()
  const sessions = useSessions()
  const recent = useMemo(() => recentProjects(sessions), [sessions])

  const [picked, setPicked] = useState<string | undefined>(requestedProject)
  useEffect(() => {
    if (requestedCount > 0) setPicked(requestedProject)
  }, [requestedCount, requestedProject])

  const project = picked ?? recent[0]?.path

  const [chosenModel, setChosenModel] = useState<ModelChoice | null>(null)
  const { model, runsOn } = useFrontDoorModel(chosenModel)

  const { current: currentBranch, branches } = useProjectBranches(project)
  const [treeMode, setTreeMode] = useState<TreeMode>("worktree")
  const [chosenBranch, setChosenBranch] = useState<string | null>(null)
  useEffect(() => {
    setTreeMode("worktree")
    setChosenBranch(null)
  }, [project])
  const selectedBranch = chosenBranch ?? currentBranch
  const field = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState("")
  const [caret, setCaret] = useState(0)
  const moveCaret = useRef<number>(undefined)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const drafts = useDrafts(runsOn)
  const drop = useDropZone((files) => void drafts.add(files))

  const hasContent = text.trim() !== "" || drafts.drafts.length > 0
  const canStart = !busy && !!project && hasContent

  const write = (next: string, at: number) => {
    setText(next)
    setCaret(at)
    moveCaret.current = at
    field.current?.focus()
  }
  useLayoutEffect(() => {
    if (moveCaret.current === undefined) return
    field.current?.setSelectionRange(moveCaret.current, moveCaret.current)
    moveCaret.current = undefined
  }, [text])

  const completions = useCompletions({
    project,
    text,
    caret,
    write,
  })

  const start = async () => {
    if (!canStart || !project) return
    setBusy(true)
    setError(undefined)
    try {
      let target = project
      if (selectedBranch && treeMode === "worktree") {
        const created = await host.createWorktree(
          project,
          undefined,
          selectedBranch
        )
        target = created.path
      } else if (
        selectedBranch &&
        treeMode === "here" &&
        selectedBranch !== currentBranch
      ) {
        await host.checkoutBranch(project, selectedBranch)
      }
      const id = await host.open(target, model ?? undefined, {
        text: text.trim(),
        attachments: drafts.drafts.length ? drafts.drafts.map(sent) : undefined,
      })
      setText("")
      drafts.clear()
      await navigate({ to: "/sessions/$id", params: { id } })
    } catch (failed) {
      setError((failed as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void start()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (completions.keyDown(event)) return
    if (isPlainEnter(event)) {
      event.preventDefault()
      void start()
    }
  }

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...event.clipboardData.files]
    if (!files.length) return
    event.preventDefault()
    void drafts.add(files)
  }

  const startMention = () => {
    const prefix = text.slice(0, caret)
    const lead = prefix && !/\s$/.test(prefix) ? " @" : "@"
    write(`${prefix}${lead}${text.slice(caret)}`, caret + lead.length)
  }

  const startSkill = () => write(text.startsWith("/") ? text : `/${text}`, 1)

  return (
    <div
      data-document="front-door"
      className="flex h-full flex-col overflow-y-auto px-3 pt-12 pb-8 sm:px-6 sm:pt-24"
    >
      <div className="mx-auto flex w-full max-w-column flex-col gap-2">
        <WorkbenchMark />
        <form aria-label="Composer" onSubmit={onSubmit} className="grid gap-2">
          <div className="relative">
            <Completions completions={completions} project={project} />
            <InputGroup
              {...drop.handlers}
              data-dropping={drop.over || undefined}
              className="flex-col items-stretch data-[dropping]:border-dashed data-[dropping]:border-indigo data-[dropping]:bg-paper-well"
            >
              <DraftChips drafts={drafts} />
              <InputGroupTextarea
                ref={field}
                aria-label="Prompt"
                {...completions.field}
                placeholder="Ask the Agent…  @ for files, / for skills"
                rows={2}
                value={text}
                disabled={busy}
                onChange={(event) => {
                  setText(event.target.value)
                  setCaret(event.target.selectionStart)
                  if (error) setError(undefined)
                }}
                onSelect={(event) =>
                  setCaret(event.currentTarget.selectionStart)
                }
                onKeyDown={onKeyDown}
                onPaste={onPaste}
              />
              <InputGroupAddon
                align="block-end"
                className="justify-between px-2 pb-2"
              >
                <AddMenu
                  images={runsOn?.images ?? true}
                  attach={(files) => void drafts.add(files)}
                  mention={startMention}
                  skill={startSkill}
                />
                <Button
                  type="submit"
                  size="icon-sm"
                  aria-label="Start"
                  disabled={!canStart}
                >
                  <ArrowUpIcon className="size-4" />
                </Button>
              </InputGroupAddon>
            </InputGroup>
          </div>
          <div
            data-front-door-tray
            className="relative flex flex-wrap items-center gap-1"
          >
            <ProjectMenu
              project={project}
              recent={recent}
              onChoose={(next) => {
                setPicked(next)
                setError(undefined)
              }}
              openBrowseSignal={browseSignal}
            />
            {selectedBranch && (
              <TreePicker
                branch={selectedBranch}
                branches={branches}
                mode={treeMode}
                disabled={busy}
                onModeChange={setTreeMode}
                onBranchChange={setChosenBranch}
              />
            )}
            <span className="flex-1" />
            <ModelControls
              current={model}
              choose={setChosenModel}
              failed={setError}
              compact
            />
          </div>
          <FrontDoorNotice
            notice={error ?? drafts.refused}
            hasProject={!!project}
          />
        </form>
      </div>
    </div>
  )
}

function DraftChips({ drafts }: { drafts: ReturnType<typeof useDrafts> }) {
  if (!drafts.drafts.length) return null
  return (
    <InputGroupAddon
      align="block-start"
      aria-label="Attached"
      className="flex-wrap px-2"
    >
      {drafts.drafts.map((draft, i) => (
        <AttachmentChip
          key={`${draft.name}-${i}`}
          attachment={draft}
          picture={
            draft.kind === "image"
              ? `data:${draft.mimeType};base64,${draft.data}`
              : undefined
          }
          remove={() => drafts.remove(i)}
        />
      ))}
    </InputGroupAddon>
  )
}

function FrontDoorNotice({
  notice,
  hasProject,
}: {
  notice: string | undefined
  hasProject: boolean
}) {
  if (notice)
    return (
      <p role="alert" className="text-small text-destructive">
        {notice}
      </p>
    )
  if (!hasProject)
    return (
      <p className="text-small text-muted-foreground">
        Choose a Project to start in.
      </p>
    )
  return null
}

function isPlainEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  return (
    event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing
  )
}

function useFrontDoorModel(chosen: ModelChoice | null) {
  const { catalog } = useModels()
  const model = chosen ?? catalog?.default ?? firstModel(catalog?.models)
  const runsOn = catalog?.models.find(
    (m) => model && m.providerId === model.providerId && m.id === model.modelId
  )
  return { model, runsOn }
}

function WorkbenchMark() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 48"
      className="mx-auto mb-6 size-12 text-muted-foreground"
    >
      <rect
        x="6"
        y="6"
        width="36"
        height="36"
        fill="none"
        stroke="currentColor"
      />
      <path d="M6 18h36M18 18v24" fill="none" stroke="currentColor" />
      <rect x="10" y="10" width="4" height="4" fill="currentColor" />
    </svg>
  )
}

function firstModel(
  models:
    | readonly {
        providerId: string
        id: string
        thinking: readonly ModelChoice["thinking"][]
      }[]
    | undefined
): ModelChoice | null {
  const first = models?.[0]
  if (!first) return null
  return {
    providerId: first.providerId,
    modelId: first.id,
    thinking: first.thinking.includes("medium")
      ? "medium"
      : (first.thinking[0] ?? "off"),
  }
}

function useProjectBranches(project: string | undefined) {
  const host = useHost()
  const [state, setState] = useState<{
    current: string | null
    branches: string[]
  }>({ current: null, branches: [] })
  useEffect(() => {
    if (!project) {
      setState({ current: null, branches: [] })
      return
    }
    let active = true
    Promise.all([
      host.projectBranch(project).catch(() => null),
      host.listBranches(project).catch(() => ({ current: null, branches: [] })),
    ]).then(([head, list]) => {
      if (!active) return
      const current = list.current ?? head
      const branches = list.branches.length
        ? list.branches
        : current
          ? [current]
          : []
      setState({ current, branches })
    })
    return () => {
      active = false
    }
  }, [host, project])
  return state
}
