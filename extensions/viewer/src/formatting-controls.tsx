import {
  Bold,
  Code,
  Ellipsis,
  Heading,
  Italic,
  Link,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  ListTodo,
  Quote,
  SquareCode,
  Table,
} from "lucide-react"
import type { Command } from "prosemirror-state"
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"

import {
  formats,
  headingLevel,
  linkTo,
  setHeading,
  type Format,
} from "./markdown-commands.ts"
import type { Editing } from "./markdown-editor.tsx"
import { Popup, PopupMenu } from "./popup.tsx"

type Control = Format & {
  readonly label: string
  readonly icon: ReactNode
  /** Whether a rule sets it apart from the one before. */
  readonly apart?: boolean
}

/** Every control but Heading, which is always first and never put away. */
const CONTROLS: readonly Control[] = [
  { label: "Bold", icon: <Bold />, ...formats.bold },
  { label: "Italic", icon: <Italic />, ...formats.italic },
  { label: "Quote", icon: <Quote />, ...formats.quote },
  { label: "Inline code", icon: <Code />, ...formats.inlineCode },
  { label: "Code block", icon: <SquareCode />, ...formats.codeBlock },
  { label: "Link", icon: <Link />, ...formats.link },
  {
    label: "Bulleted list",
    icon: <List />,
    ...formats.bulletedList,
    apart: true,
  },
  { label: "Numbered list", icon: <ListOrdered />, ...formats.numberedList },
  { label: "Task list", icon: <ListTodo />, ...formats.taskList },
  { label: "Outdent", icon: <ListIndentDecrease />, ...formats.outdent },
  { label: "Indent", icon: <ListIndentIncrease />, ...formats.indent },
  { label: "Table", icon: <Table />, ...formats.table, apart: true },
]
const LEVELS = ["Text", "Heading 1", "Heading 2", "Heading 3"]

const BUTTON = 24
const RULE = 9

/** How many of the controls fit beside Heading, leaving room for More. */
function fitting(width: number) {
  const size = (control: Control) => BUTTON + (control.apart ? RULE : 0)
  let room = width - BUTTON
  if (CONTROLS.reduce((sum, control) => sum + size(control), 0) <= room)
    return CONTROLS.length
  room -= BUTTON
  const first = CONTROLS.findIndex((control) => (room -= size(control)) < 0)
  return Math.max(first, 0)
}

function useFitting(row: RefObject<HTMLElement | null>) {
  const [count, setCount] = useState(CONTROLS.length)
  useLayoutEffect(() => {
    const element = row.current
    if (!element) return
    const measure = () => setCount(fitting(element.clientWidth))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [row])
  return count
}

function ControlButton({
  label,
  active,
  disabled,
  popup,
  onClick,
  children,
}: {
  readonly label: string
  readonly active: boolean
  readonly disabled?: boolean
  readonly popup?: { readonly open: boolean }
  readonly onClick: () => void
  readonly children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      aria-haspopup={popup && "menu"}
      aria-expanded={popup?.open}
      disabled={disabled}
      // The document keeps the focus, and with it the selection.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="flex size-6 shrink-0 items-center justify-center text-graphite hover:bg-paper-well hover:text-ink disabled:text-faint disabled:hover:bg-transparent aria-expanded:bg-paper-well aria-pressed:bg-paper-well aria-pressed:text-ink [&_svg]:size-4"
    >
      {children}
    </button>
  )
}

function LinkForm({ onLink }: { readonly onLink: (href: string) => void }) {
  const [href, setHref] = useState("")
  return (
    <form
      className="flex w-64 items-center gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault()
        onLink(href)
      }}
    >
      <input
        aria-label="Link to"
        placeholder="https:// or ./file.md"
        value={href}
        onChange={(event) => setHref(event.target.value)}
        className="h-7 min-w-0 flex-1 border border-graphite bg-paper px-2 text-xs text-ink placeholder:text-faint"
      />
      <button
        type="submit"
        disabled={!href.trim()}
        className="h-7 border border-rule px-2 text-xs text-ink hover:bg-paper-well disabled:text-faint"
      >
        Link
      </button>
    </form>
  )
}

/** What formats the selection of an open Markdown Preview. */
export function FormattingControls({
  editing: { view, state },
}: {
  readonly editing: Editing
}) {
  const row = useRef<HTMLDivElement>(null)
  const count = useFitting(row)
  const [opened, setOpened] = useState<"heading" | "link" | "more">()
  const toggle = (popup: "heading" | "more") =>
    setOpened(opened === popup ? undefined : popup)
  const close = () => {
    setOpened(undefined)
    view.focus()
  }
  const run = (command: Command) => {
    command(view.state, view.dispatch, view)
    close()
  }
  const use = (control: Control) =>
    control.label === "Link" && !control.active(state)
      ? setOpened("link")
      : run(control.run)

  const level = headingLevel(state)
  const more = CONTROLS.slice(count)
  return (
    <div
      ref={row}
      role="toolbar"
      aria-label="Formatting"
      className="relative flex min-w-0 flex-1 items-center justify-end"
    >
      <div className="relative">
        <ControlButton
          label="Heading"
          active={level > 0}
          disabled={!LEVELS.some((_, i) => setHeading(i)(state))}
          popup={{ open: opened === "heading" }}
          onClick={() => toggle("heading")}
        >
          <Heading />
        </ControlButton>
        {opened === "heading" && (
          <Popup align="left" onClose={close}>
            <PopupMenu
              label="Heading"
              choices={LEVELS.map((label, i) => ({
                label,
                chosen: i === level,
                disabled: false,
                // Its own level again is back to text.
                choose: () => run(setHeading(i === level ? 0 : i)),
              }))}
            />
          </Popup>
        )}
      </div>
      {CONTROLS.slice(0, count).map((control) => (
        <div key={control.label} className="flex items-center">
          {control.apart && <span className="mx-1 h-4 w-px bg-rule" />}
          <ControlButton
            label={control.label}
            active={control.active(state)}
            disabled={!control.run(state)}
            onClick={() => use(control)}
          >
            {control.icon}
          </ControlButton>
        </div>
      ))}
      {more.length > 0 && (
        <ControlButton
          label="More"
          active={more.some((control) => control.active(state))}
          popup={{ open: opened === "more" }}
          onClick={() => toggle("more")}
        >
          <Ellipsis />
        </ControlButton>
      )}
      {opened === "more" && more.length > 0 && (
        <Popup align="right" onClose={close}>
          <PopupMenu
            label="More"
            choices={more.map((control) => ({
              label: control.label,
              icon: control.icon,
              chosen: control.active(state),
              disabled: !control.run(state),
              choose: () => use(control),
            }))}
          />
        </Popup>
      )}
      {opened === "link" && (
        <Popup align="right" onClose={close}>
          <LinkForm onLink={(href) => run(linkTo(href))} />
        </Popup>
      )}
    </div>
  )
}
