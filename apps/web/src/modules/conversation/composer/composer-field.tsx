import { ArrowUpIcon, SquareIcon } from "lucide-react"
import {
  useLayoutEffect,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

import { AttachmentChip } from "../attachment-chip"
import { AddMenu } from "./add-menu"
import { Completions, type useCompletions } from "./completions"
import type { Drafts } from "./use-drafts"

/**
 * The field every Composer writes in, the front door's and a Session's
 * alike: what it will attach above, + on its left, and one button on its
 * right that sends, or stops the Run when `stop` is given. The Composer
 * around it takes dropped files. It starts one
 * line high and grows with what I write, a few lines at most, then scrolls.
 */
export function ComposerField({
  field,
  project,
  drafts,
  dropping,
  completions,
  add,
  send,
  stop,
  trailing,
  value,
  ...textarea
}: {
  field: RefObject<HTMLTextAreaElement | null>
  project: string | undefined
  drafts: Drafts
  /** Whether files are being dragged over the Composer. */
  dropping: boolean
  completions: ReturnType<typeof useCompletions>
  add: Omit<ComponentProps<typeof AddMenu>, "attach">
  /**
   * What sending is called here, and whether it can yet; `hint`, its
   * tooltip, when ↵ does something other than send.
   */
  send: {
    label: "Send" | "Start"
    disabled: boolean
    pending: boolean
    hint?: string
  }
  /** Given while the button stops the Run rather than sends. */
  stop?: () => void
  /** What goes on the right of the field, before its button: a key's hint. */
  trailing?: ReactNode
  value: string
} & Omit<ComponentProps<typeof InputGroupTextarea>, "value">) {
  useGrowing(field, value)
  return (
    <div className="relative">
      <Completions completions={completions} project={project} />
      <InputGroup
        data-dropping={dropping || undefined}
        className={cn(
          "h-auto flex-col items-stretch",
          // Told apart by its fill, not an edge; focus draws the edge, and
          // only that: no second outline around it.
          "border-transparent bg-paper-well hover:border-transparent",
          "has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:outline-none",
          // A button that can't send yet doesn't make the field look off.
          "has-disabled:border-transparent has-disabled:text-foreground",
          "data-dropping:border-dashed data-dropping:border-ring"
        )}
      >
        <Attached drafts={drafts} />
        <div className="flex w-full items-end">
          <InputGroupAddon
            align="inline-start"
            className="py-1 pl-1 has-[>button]:ml-0"
          >
            <AddMenu {...add} attach={(files) => void drafts.add(files)} />
          </InputGroupAddon>
          <InputGroupTextarea
            ref={field}
            {...completions.field}
            {...textarea}
            value={value}
            rows={1}
            className="field-sizing-content max-h-40 min-h-10 px-1"
          />
          <InputGroupAddon
            align="inline-end"
            className="py-1 pr-1 has-[>button]:mr-0"
          >
            {trailing}
            {stop ? (
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Stop"
                title="Stop (esc)"
                className="text-destructive hover:bg-background"
                onClick={stop}
              >
                <SquareIcon className="fill-current" />
              </Button>
            ) : (
              <Button
                type="submit"
                size="icon-sm"
                aria-label={send.label}
                title={send.hint ?? `${send.label} (↵)`}
                disabled={send.disabled}
                pending={send.pending}
              >
                <ArrowUpIcon />
              </Button>
            )}
          </InputGroupAddon>
        </div>
      </InputGroup>
    </div>
  )
}

/**
 * Where `field-sizing` isn't supported, size the field to what it holds by
 * hand; its max height caps it, as it caps the CSS.
 */
function useGrowing(
  field: RefObject<HTMLTextAreaElement | null>,
  value: string
) {
  useLayoutEffect(() => {
    const element = field.current
    if (!element || CSS.supports("field-sizing", "content")) return
    element.style.height = "auto"
    element.style.height = `${element.scrollHeight}px`
  }, [field, value])
}

/** What the Composer will attach, each with its Remove. */
function Attached({ drafts }: { drafts: Drafts }) {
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
