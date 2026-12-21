import * as React from 'react'
import { useControllableState } from '@radix-ui/react-use-controllable-state'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import {
  ArrowRightLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  ChevronUpIcon,
  Columns2Icon,
  FileDiffIcon,
  FoldVerticalIcon,
  PencilIcon,
  Rows2Icon,
  SpaceIcon,
  Undo2Icon,
  UnfoldVerticalIcon,
  WrapTextIcon,
} from 'lucide-react'
import type { ThemedToken } from 'shiki'

import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Toggle } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

import {
  applyChange,
  applyEdit,
  computeDiff,
  splitLines,
  type Change,
  type ChangeRow,
  type FileDiff,
  type MoveBlock,
  type Range,
} from '@/lib/diff'
import { grammarStateAfter, languageFromPath, tokenize, useHighlighter } from '@/lib/highlight'
import { syntaxClass } from '@/lib/syntax-theme'

// ---------------------------------------------------------------------------
// Rows: the diff model flattened into what is on screen, after folding.

type Side = 'old' | 'new'
type Tone = 'context' | 'add' | 'del' | 'move' | 'empty'

type Row =
  | {
      type: 'line'
      key: string
      old?: number
      new?: number
      change?: number
      /** First row of its change: what navigation scrolls to. */
      start?: boolean
    }
  | {
      type: 'fold'
      key: string
      fold: string
      count: number
      scope?: string
      /** Which directions can reveal lines: toward the change below, above. */
      up: boolean
      down: boolean
    }
  | { type: 'bar'; key: string; change: Change }
  /** What `changeAnnotation` returned for a change, above its lines. */
  | {
      type: 'note'
      key: string
      change: Change
      content: React.ReactNode
      start?: boolean
    }
  /** A change being edited: its new lines, as a textarea. */
  | { type: 'edit'; key: string; change: Change; start?: boolean }

type Reveal = { top: number; bottom: number }

/** Texts that are whole files: each side starts at line 1. */
const START_LINE: Record<Side, number> = { old: 1, new: 1 }

/** Lines revealed per click on a fold's arrow. */
const REVEAL_STEP = 20
/** A fold row is taller than a line; hiding fewer than this costs space. */
const MIN_FOLD = 4
/**
 * Past this many rows, rendering waits to be asked. Folding keeps a reviewed
 * diff well under it; what crosses it is a generated file, a lockfile, or
 * "Show the whole file" on something long — and those are a choice.
 */
const LARGE_DIFF = 3000
/** The line height of `text-code`; what keeps the two halves of an edit level. */
const LINE_HEIGHT = 20

const indentOf = (line: string) => line.length - line.trimStart().length
const isBlank = (line: string | undefined) => !line?.trim()

/**
 * Line numbers are as wide as the longest one, in whole 4px steps: about
 * `digits` characters of `text-code`'s mono. Literal strings, so Tailwind
 * generates each.
 */
const DIGITS_WIDTH: Record<number, string> = { 2: 'w-5', 3: 'w-7', 4: 'w-9', 5: 'w-11', 6: 'w-13', 7: 'w-15' }

/**
 * Places an element measured at runtime (a ruler mark, the edit's height) by
 * writing its style through a ref, since the value is not a class.
 */
function place(style: Partial<Pick<CSSStyleDeclaration, 'top' | 'height' | 'width' | 'minHeight' | 'gridTemplateRows'>>) {
  return (element: HTMLElement | null) => {
    if (element) Object.assign(element.style, style)
  }
}

/**
 * The line that encloses `target`: the nearest one above it with less
 * indentation that is not a closing bracket or a comment. What GitHub prints
 * after `@@`, worked out from indentation so it needs no grammar.
 */
function scopeOf(lines: string[], target: number) {
  let ref = target
  while (ref < lines.length && isBlank(lines[ref])) ref++
  if (ref >= lines.length) return undefined
  const indent = indentOf(lines[ref])
  if (indent === 0) return undefined
  for (let k = target - 1; k >= 0 && k >= target - 2000; k--) {
    const line = lines[k]
    if (isBlank(line) || indentOf(line) >= indent) continue
    if (/^\s*([)}\]]|\/\/|\/?\*|#)/.test(line)) continue
    return line.trim()
  }
  return undefined
}

function buildRows(
  diff: FileDiff,
  view: 'split' | 'unified',
  context: number,
  reveal: { all: boolean; folds: Record<string, Reveal> },
  bars: boolean,
  editing: number | undefined,
  annotate?: (change: Change, diff: FileDiff) => React.ReactNode,
) {
  const rows: Row[] = []
  const { segments } = diff

  segments.forEach((segment, index) => {
    if (segment.type === 'change') {
      const { change } = segment
      if (bars) rows.push({ type: 'bar', key: `b${change.id}`, change })
      const content = annotate?.(change, diff)
      // A note is read before the lines it explains, so navigation lands on
      // it — unless a bar above it already took the start.
      const noted = content !== undefined && content !== null && content !== false
      if (noted)
        rows.push({
          type: 'note',
          key: `n${change.id}`,
          change,
          content,
          start: !bars,
        })
      const headed = bars || noted
      if (change.id === editing) {
        // Unified keeps what is being replaced above the editor; split puts
        // it beside, inside the edit row.
        if (view === 'unified')
          for (const old of range(change.oldStart, change.oldEnd))
            rows.push({
              type: 'line',
              key: `c${old}:`,
              old,
              change: change.id,
              start: !headed && old === change.oldStart,
            })
        rows.push({
          type: 'edit',
          key: `x${change.id}`,
          change,
          start: !headed && (view === 'split' || change.oldEnd === change.oldStart),
        })
        return
      }
      const lines: ChangeRow[] =
        view === 'split'
          ? change.rows
          : [
              ...range(change.oldStart, change.oldEnd).map((old) => ({ old })),
              ...range(change.newStart, change.newEnd).map((n) => ({ new: n })),
            ]
      lines.forEach((line, k) =>
        rows.push({
          type: 'line',
          key: `c${line.old ?? ''}:${line.new ?? ''}`,
          ...line,
          change: change.id,
          start: !headed && k === 0,
        }),
      )
      return
    }

    const { oldStart, newStart, length } = segment
    const first = index === 0
    const last = index === segments.length - 1
    const fold = String(oldStart)
    const revealed = reveal.folds[fold] ?? { top: 0, bottom: 0 }
    const top = (first ? 0 : context) + revealed.top
    const bottom = (last ? 0 : context) + revealed.bottom
    const line = (k: number): Row => ({
      type: 'line',
      key: `e${oldStart + k}`,
      old: oldStart + k,
      new: newStart + k,
    })

    if (reveal.all || length - top - bottom < MIN_FOLD) {
      for (let k = 0; k < length; k++) rows.push(line(k))
      return
    }
    for (let k = 0; k < top; k++) rows.push(line(k))
    rows.push({
      type: 'fold',
      key: `f${fold}`,
      fold,
      count: length - top - bottom,
      scope: last ? undefined : scopeOf(diff.new, newStart + length - bottom),
      up: !last,
      down: !first,
    })
    for (let k = length - bottom; k < length; k++) rows.push(line(k))
  })
  return rows
}

const range = (start: number, end: number) => Array.from({ length: end - start }, (_, k) => start + k)

function changeKind(diff: FileDiff, change: Change) {
  const lines = [
    ...range(change.oldStart, change.oldEnd).map((k) => diff.oldMeta[k]),
    ...range(change.newStart, change.newEnd).map((k) => diff.newMeta[k]),
  ]
  if (lines.every((meta) => meta.move !== undefined)) return 'move'
  if (change.oldEnd === change.oldStart) return 'add'
  if (change.newEnd === change.newStart) return 'del'
  return 'mod'
}

/**
 * A tab, or the number of spaces a file indents by: the most common step
 * between one indented line and the next. The smallest indent would be wrong
 * as often as right — a JSDoc ` * ` is one space in.
 */
function indentUnitOf(lines: string[]) {
  let tabs = 0
  const steps = new Map<number, number>()
  let previous = 0
  for (const line of lines.slice(0, 2000)) {
    if (isBlank(line)) continue
    if (line.startsWith('\t')) tabs++
    const indent = line.startsWith(' ') ? indentOf(line) : 0
    const step = indent - previous
    if (step >= 2 && step <= 8) steps.set(step, (steps.get(step) ?? 0) + 1)
    previous = indent
  }
  let best = 2
  for (const [step, count] of steps) if (count > (steps.get(best) ?? 0)) best = step
  const spaced = [...steps.values()].reduce((sum, count) => sum + count, 0)
  return tabs > spaced ? '\t' : ' '.repeat(best)
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

// ---------------------------------------------------------------------------
// Context

type DiffViewLayout = 'split' | 'unified'
type Flash = { side: Side; start: number; end: number }
/** Handed to `changeActions`, so a change's own bar can open it for editing. */
type DiffViewChangeControls = { edit: () => void; editing: boolean }

/**
 * Which change the pointer is over. A store rather than state, so moving the
 * mouse re-renders the few cells that show quick actions and not every row.
 */
function createHoverStore() {
  let value: number | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: number | null) {
      if (next === value) return
      value = next
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

type DiffViewContextValue = {
  diff: FileDiff
  rows: Row[]
  /** What is rendered, after a narrow width or a one-sided diff overrules. */
  view: DiffViewLayout
  requestedView: DiffViewLayout
  setView: (view: DiffViewLayout) => void
  /** Why split is unavailable, if it is. */
  splitBlocked?: string
  wrap: boolean
  setWrap: (wrap: boolean) => void
  ignoreWhitespace: boolean
  setIgnoreWhitespace: (value: boolean) => void
  whitespaceOnly: boolean
  active: number
  goTo: (direction: 1 | -1) => void
  expanded: boolean
  setExpanded: (expanded: boolean) => void
  expandFold: (fold: string, direction: 'up' | 'down' | 'all') => void
  jumpToMove: (move: MoveBlock, to: Side) => void
  flash: Flash | null
  tokens: Record<Side, ThemedToken[][] | null>
  oldPath?: string
  path?: string
  changeActions?: (change: Change, diff: FileDiff, controls: DiffViewChangeControls) => React.ReactNode
  scrollerRef: React.RefObject<HTMLDivElement | null>
  /** Revert and edit on hover, for a view with no `changeActions` bar. */
  quickActions: boolean
  editable: boolean
  editing: { change: number; draft: string } | null
  /** The draft highlighted as if it sat in the file, `null` until it can be. */
  draftTokens: ThemedToken[][] | null
  /** What Tab inserts: the file's own indentation. */
  indentUnit: string
  /** The width class for a line number column. */
  digitsWidth: string
  /** What each side's first line is numbered. */
  startLine: Record<Side, number>
  startEdit: (change: Change) => void
  setDraft: (draft: string) => void
  saveEdit: () => void
  cancelEdit: () => void
  saveEditLabel: string
  revert: (change: Change) => void
  hover: ReturnType<typeof createHoverStore>
  allowLarge: boolean
  setAllowLarge: (allow: boolean) => void
}

const DiffViewContext = React.createContext<DiffViewContextValue | null>(null)

function useDiffViewContext() {
  const context = React.useContext(DiffViewContext)
  if (!context) throw new Error('DiffView parts must be used within DiffView.')
  return context
}

/**
 * The diff a `DiffView` is showing and the state behind its header, for
 * controls of your own. Call it inside `DiffView`.
 */
function useDiffView() {
  const context = useDiffViewContext()
  return {
    diff: context.diff,
    /** What is rendered: split falls back to unified when it cannot fit. */
    view: context.view,
    setView: context.setView,
    /** Why split is unavailable, if it is. */
    splitBlocked: context.splitBlocked,
    wrap: context.wrap,
    setWrap: context.setWrap,
    ignoreWhitespace: context.ignoreWhitespace,
    setIgnoreWhitespace: context.setIgnoreWhitespace,
    expanded: context.expanded,
    setExpanded: context.setExpanded,
    /** The change navigation is on, `-1` before the first move. */
    active: context.active,
    goTo: context.goTo,
    editable: context.editable,
    editing: context.editing?.change ?? null,
    startEdit: context.startEdit,
  }
}

// `overflow-clip`, not `hidden`: both round the frame's corners, but `hidden`
// makes the root a scroll container, which pins a sticky header to a box that
// never scrolls — so over a page of files it scrolled away with its diff.
const diffViewVariants = cva('flex min-h-0 flex-col overflow-clip bg-background text-foreground', {
  variants: {
    variant: {
      default: '',
      outline: 'border',
    },
  },
  defaultVariants: { variant: 'default' },
})

/** Below this width side-by-side is unreadable, so unified takes over. */
const SPLIT_MIN_WIDTH = 720

function DiffView({
  oldText,
  newText,
  oldPath,
  path,
  language: languageProp,
  view: viewProp,
  defaultView = 'split',
  onViewChange,
  wrap: wrapProp,
  defaultWrap = false,
  onWrapChange,
  ignoreWhitespace: ignoreWhitespaceProp,
  defaultIgnoreWhitespace = false,
  onIgnoreWhitespaceChange,
  context = 3,
  startLine = START_LINE,
  changeActions,
  changeAnnotation,
  onNewTextChange,
  onEdit,
  saveEditLabel = 'Save',
  variant = 'default',
  className,
  onKeyDown,
  children,
  ...props
}: React.ComponentProps<'div'> &
  VariantProps<typeof diffViewVariants> & {
    oldText: string
    newText: string
    /** Shown in the header. A different `oldPath` reads as a rename. */
    oldPath?: string
    path?: string
    /** A shiki language id. Inferred from `path` when omitted. */
    language?: string
    view?: DiffViewLayout
    defaultView?: DiffViewLayout
    onViewChange?: (view: DiffViewLayout) => void
    wrap?: boolean
    defaultWrap?: boolean
    onWrapChange?: (wrap: boolean) => void
    ignoreWhitespace?: boolean
    defaultIgnoreWhitespace?: boolean
    onIgnoreWhitespaceChange?: (value: boolean) => void
    /** Unchanged lines kept around each change. */
    context?: number
    /**
     * What each side's first line is numbered, when the texts are part of a
     * file, such as one hunk of a patch. Line 1 when omitted.
     */
    startLine?: Record<Side, number>
    /**
     * Rendered above each change, for accept and reject. `controls.edit` opens
     * the change in the editor.
     */
    changeActions?: (change: Change, diff: FileDiff, controls: DiffViewChangeControls) => React.ReactNode
    /**
     * Rendered as a banner above a change, across the view's width: an
     * explanation, a review comment. Return nothing for a change with none.
     */
    changeAnnotation?: (change: Change, diff: FileDiff) => React.ReactNode
    /**
     * The new text after a revert or a saved edit. Providing it turns on
     * revert and edit on hover, and the `E` key.
     */
    onNewTextChange?: (newText: string) => void
    /**
     * A saved edit, in place of `onNewTextChange` — for a review where saving
     * an edit should also accept it. `applyEdit` does the splice.
     */
    onEdit?: (change: Change, lines: string[], diff: FileDiff) => void
    /** The editor's submit button. */
    saveEditLabel?: string
  }) {
  const [requestedView, setView] = useControllableState({
    prop: viewProp,
    defaultProp: defaultView,
    onChange: onViewChange,
  })
  const [wrap, setWrap] = useControllableState({
    prop: wrapProp,
    defaultProp: defaultWrap,
    onChange: onWrapChange,
  })
  const [ignoreWhitespace, setIgnoreWhitespace] = useControllableState({
    prop: ignoreWhitespaceProp,
    defaultProp: defaultIgnoreWhitespace,
    onChange: onIgnoreWhitespaceChange,
  })

  const diff = React.useMemo(
    () => computeDiff(oldText, newText, { ignoreWhitespace }),
    [oldText, newText, ignoreWhitespace],
  )

  const rootRef = React.useRef<HTMLDivElement>(null)
  const scrollerRef = React.useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = React.useState(false)
  React.useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < SPLIT_MIN_WIDTH))
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  const oneSided = diff.old.length === 0 || diff.new.length === 0
  const splitBlocked = oneSided
    ? diff.old.length === 0
      ? 'New file: nothing to put beside it'
      : 'Deleted file: nothing to put beside it'
    : narrow
      ? 'Too narrow for side by side'
      : undefined
  const view: DiffViewLayout = splitBlocked ? 'unified' : requestedView

  // Fold and navigation state belong to one diff. Keyed on it, so accepting a
  // change starts the next diff clean instead of re-applying stale reveals.
  const [reveal, setReveal] = React.useState({
    diff,
    all: false,
    folds: {} as Record<string, Reveal>,
  })
  const currentReveal = React.useMemo(
    () => (reveal.diff === diff ? reveal : { diff, all: false, folds: {} }),
    [reveal, diff],
  )

  // Kept across diffs on purpose: after a change is accepted, the same index
  // is the change that followed it — which is where review goes next.
  const [activeIndex, setActiveIndex] = React.useState(-1)
  const active = Math.min(activeIndex, diff.changes.length - 1)

  const [flash, setFlash] = React.useState<Flash | null>(null)
  React.useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(null), 1200)
    return () => clearTimeout(timer)
  }, [flash])

  // Keyed on the diff like the folds: saving an edit changes the diff, and
  // that is what closes the editor.
  const [edit, setEdit] = React.useState<{
    diff: FileDiff
    change: number
    draft: string
  } | null>(null)
  const editing = edit?.diff === diff ? edit : null
  const editable = Boolean(onEdit || onNewTextChange)

  const [hover] = React.useState(createHoverStore)
  const [allowLarge, setAllowLarge] = React.useState(false)

  const rows = React.useMemo(
    () => buildRows(diff, view, context, currentReveal, Boolean(changeActions), editing?.change, changeAnnotation),
    [diff, view, context, currentReveal, changeActions, editing?.change, changeAnnotation],
  )

  const language = languageProp ?? languageFromPath(path ?? oldPath)
  const highlighter = useHighlighter(language)
  const oldTokens = React.useMemo(
    () => (highlighter && language ? tokenize(highlighter, splitLines(oldText).lines, language) : null),
    [highlighter, oldText, language],
  )
  const newTokens = React.useMemo(
    () => (highlighter && language ? tokenize(highlighter, splitLines(newText).lines, language) : null),
    [highlighter, newText, language],
  )

  // The grammar state at the top of the change being edited is worked out
  // once, when the editor opens; each keystroke then highlights only the draft.
  const editStart = editing ? diff.changes[editing.change]?.newStart : undefined
  const editState = React.useMemo(
    () =>
      highlighter && language && editStart !== undefined
        ? grammarStateAfter(highlighter, diff.new.slice(0, editStart), language)
        : undefined,
    [highlighter, language, diff, editStart],
  )
  const draft = editing?.draft
  const draftTokens = React.useMemo(
    () =>
      highlighter && language && draft !== undefined
        ? tokenize(highlighter, draft.split('\n'), language, editState)
        : null,
    [highlighter, language, draft, editState],
  )
  const indentUnit = React.useMemo(() => indentUnitOf(diff.new), [diff])
  // Two digits at least: the quick actions sit over the numbers and need it.
  const digits = Math.min(
    7,
    Math.max(2, String(Math.max(diff.old.length + startLine.old, diff.new.length + startLine.new) - 1).length),
  )
  const digitsWidth = DIGITS_WIDTH[digits]

  const scrollTo = React.useCallback((selector: string) => {
    const scroller = scrollerRef.current
    const target = scroller?.querySelector(selector)
    if (!scroller || !target) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // A view given no height of its own — one file in a page of several —
    // grows to fit and never scrolls, so the page around it has to move.
    if (scroller.scrollHeight <= scroller.clientHeight) {
      target.scrollIntoView({
        block: 'center',
        behavior: reduce ? 'auto' : 'smooth',
      })
      return
    }
    const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    scroller.scrollTo({
      top: Math.max(0, top - scroller.clientHeight / 3),
      behavior: reduce ? 'auto' : 'smooth',
    })
  }, [])

  const value: DiffViewContextValue = {
    diff,
    rows,
    view,
    requestedView,
    setView,
    splitBlocked,
    wrap,
    setWrap,
    ignoreWhitespace,
    setIgnoreWhitespace,
    whitespaceOnly: ignoreWhitespace && diff.changes.length === 0 && oldText !== newText,
    active,
    goTo: (direction) => {
      const count = diff.changes.length
      if (!count) return
      const next = active < 0 ? (direction === 1 ? 0 : count - 1) : (active + direction + count) % count
      setActiveIndex(next)
      scrollTo(`[data-change-start="${next}"]`)
    },
    expanded: currentReveal.all,
    setExpanded: (all) => setReveal({ diff, all, folds: {} }),
    expandFold: (fold, direction) => {
      const current = currentReveal.folds[fold] ?? { top: 0, bottom: 0 }
      const next =
        direction === 'all'
          ? { top: Infinity, bottom: 0 }
          : direction === 'down'
            ? { ...current, top: current.top + REVEAL_STEP }
            : { ...current, bottom: current.bottom + REVEAL_STEP }
      setReveal({
        diff,
        all: currentReveal.all,
        folds: { ...currentReveal.folds, [fold]: next },
      })
    },
    jumpToMove: (move, to) => {
      const start = to === 'old' ? move.oldStart : move.newStart
      const end = to === 'old' ? move.oldEnd : move.newEnd
      setFlash({ side: to, start, end })
      scrollTo(`[data-line="${to}:${start}"]`)
    },
    flash,
    tokens: { old: oldTokens, new: newTokens },
    draftTokens,
    indentUnit,
    digitsWidth,
    startLine,
    oldPath,
    path,
    changeActions,
    scrollerRef,
    quickActions: Boolean(onNewTextChange) && !changeActions,
    editable,
    editing,
    startEdit: (change) => {
      if (!editable) return
      setActiveIndex(change.id)
      setEdit({
        diff,
        change: change.id,
        draft: diff.new.slice(change.newStart, change.newEnd).join('\n'),
      })
    },
    setDraft: (draft) => setEdit((current) => current && { ...current, draft }),
    saveEdit: () => {
      const change = editing && diff.changes[editing.change]
      if (!editing || !change) return
      // An emptied editor removes the lines rather than leaving one blank.
      const lines = editing.draft === '' ? [] : editing.draft.split('\n').map((line) => line.replace(/\r$/, ''))
      if (onEdit) onEdit(change, lines, diff)
      else onNewTextChange?.(applyEdit(diff, change, lines).newText)
      setEdit(null)
      // The textarea had focus and is gone; keep the keys working.
      scrollerRef.current?.focus({ preventScroll: true })
    },
    cancelEdit: () => {
      setEdit(null)
      scrollerRef.current?.focus({ preventScroll: true })
    },
    saveEditLabel,
    revert: (change) => {
      onNewTextChange?.(applyChange(diff, change, 'reject').newText)
      scrollerRef.current?.focus({ preventScroll: true })
    },
    hover,
    allowLarge,
    setAllowLarge,
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) return
    const target = event.target as HTMLElement
    if (target.closest("input, textarea, select, [contenteditable='true']")) return
    if (event.key === 'e' && !event.altKey && editable && active >= 0) {
      event.preventDefault()
      value.startEdit(diff.changes[active])
      return
    }
    const next = event.key === 'F7' ? !event.shiftKey : event.altKey ? null : undefined
    let direction: 1 | -1 | null = null
    if (next !== undefined && next !== null) direction = next ? 1 : -1
    else if (event.altKey && event.key === 'ArrowDown') direction = 1
    else if (event.altKey && event.key === 'ArrowUp') direction = -1
    else if (!event.altKey && (event.key === 'j' || event.key === ']')) direction = 1
    else if (!event.altKey && (event.key === 'k' || event.key === '[')) direction = -1
    if (direction === null) return
    event.preventDefault()
    value.goTo(direction)
  }

  return (
    <DiffViewContext.Provider value={value}>
      <div
        ref={rootRef}
        role="region"
        aria-label={path ? `Changes to ${path}` : 'Changes'}
        data-slot="diff-view"
        data-view={view}
        data-variant={variant}
        className={cn(diffViewVariants({ variant, className }))}
        onKeyDown={handleKeyDown}
        {...props}
      >
        {/* The controls' tooltips need a provider; the view brings its own. */}
        <TooltipProvider delayDuration={400}>{children}</TooltipProvider>
      </div>
    </DiffViewContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// Header

function DiffStat({
  additions,
  deletions,
  blocks = 5,
  className,
  ...props
}: React.ComponentProps<'span'> & {
  additions: number
  deletions: number
  /** Squares in the bar, as on GitHub. `0` hides it. */
  blocks?: number
}) {
  const total = additions + deletions
  const added = total ? Math.round((additions / total) * blocks) : 0
  const removed = total ? Math.min(blocks - added, Math.round((deletions / total) * blocks)) : 0
  return (
    <span
      data-slot="diff-stat"
      className={cn('inline-flex shrink-0 items-center gap-2 font-mono text-small tabular-nums', className)}
      {...props}
    >
      {/* Ink rather than celadon: celadon is too light to read as text on paper. */}
      <span className="text-foreground">+{additions}</span>
      <span className="text-destructive">−{deletions}</span>
      {blocks > 0 && (
        <span className="flex gap-px" aria-hidden>
          {Array.from({ length: blocks }, (_, k) => (
            <span
              key={k}
              className={cn(
                'size-2',
                k < added ? 'bg-celadon' : k < added + removed ? 'bg-destructive' : 'bg-rule',
              )}
            />
          ))}
        </span>
      )}
    </span>
  )
}

function HeaderButton({
  label,
  shortcut,
  children,
}: {
  label: string
  shortcut?: string
  children: React.ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

function DiffViewHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="diff-view-header"
      className={cn(
        // Its own background, though the root has one: a header made sticky
        // over a page of files would otherwise show the code beneath it. With
        // the content collapsed away, the frame's edge is the divider.
        'flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-background px-3 py-1 last:border-b-0',
        className,
      )}
      {...props}
    />
  )
}

/** The file's path, or `old → new` for a rename. */
function DiffViewTitle({ className, children, ...props }: React.ComponentProps<'div'>) {
  const { oldPath, path } = useDiffViewContext()
  const renamed = oldPath && path && oldPath !== path
  return (
    <div data-slot="diff-view-title" className={cn('flex min-w-0 items-center gap-2', className)} {...props}>
      <FileDiffIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate font-mono text-small">
        {children ??
          (renamed ? (
            <>
              <span className="text-muted-foreground">{oldPath}</span>
              {' → '}
              {path}
            </>
          ) : (
            (path ?? oldPath)
          ))}
      </span>
    </div>
  )
}

/** Lines added and removed, and how many blocks moved. */
function DiffViewStat({ className, ...props }: Omit<React.ComponentProps<'span'>, 'children'>) {
  const { diff } = useDiffViewContext()
  return (
    <span data-slot="diff-view-stat" className={cn('inline-flex shrink-0 items-center gap-2', className)} {...props}>
      <DiffStat additions={diff.additions} deletions={diff.deletions} />
      {diff.moves.length > 0 && (
        <span className="inline-flex items-center gap-1 text-small text-indigo">
          <ArrowRightLeftIcon className="size-3" />
          {diff.moves.length} moved
        </span>
      )}
    </span>
  )
}

/** The header's controls, pushed to its end. */
function DiffViewToolbar({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="diff-view-toolbar" className={cn('ml-auto flex items-center gap-1', className)} {...props} />
}

/** Previous and next change, and where review stands between them. */
function DiffViewNavigation({ className, ...props }: Omit<React.ComponentProps<'div'>, 'children'>) {
  const { diff, active, goTo } = useDiffViewContext()
  const count = diff.changes.length
  return (
    <div data-slot="diff-view-navigation" className={cn('flex items-center gap-1', className)} {...props}>
      <HeaderButton label="Previous change" shortcut="K">
        <Button variant="ghost" size="icon-sm" aria-label="Previous change" disabled={!count} onClick={() => goTo(-1)}>
          <ChevronUpIcon />
        </Button>
      </HeaderButton>
      <span className="w-24 text-center text-small text-muted-foreground tabular-nums" aria-live="polite">
        {count === 0 ? 'No changes' : active < 0 ? plural(count, 'change') : `${active + 1} of ${count}`}
      </span>
      <HeaderButton label="Next change" shortcut="J">
        <Button variant="ghost" size="icon-sm" aria-label="Next change" disabled={!count} onClick={() => goTo(1)}>
          <ChevronDownIcon />
        </Button>
      </HeaderButton>
    </div>
  )
}

/** Side by side or unified. Split is disabled, with the reason, when it cannot fit. */
function DiffViewLayoutToggle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof ToggleGroup>, 'type' | 'value' | 'defaultValue' | 'onValueChange' | 'children'>) {
  const { view, setView, splitBlocked } = useDiffViewContext()
  return (
    <ToggleGroup
      data-slot="diff-view-layout-toggle"
      type="single"
      size="sm"
      spacing={0}
      variant="outline"
      aria-label="Layout"
      className={className}
      {...props}
      value={view}
      onValueChange={(next) => next && setView(next as DiffViewLayout)}
    >
      <HeaderButton label={splitBlocked ?? 'Side by side'}>
        <ToggleGroupItem value="split" aria-label="Side by side" disabled={Boolean(splitBlocked)}>
          <Columns2Icon />
        </ToggleGroupItem>
      </HeaderButton>
      <HeaderButton label="Unified">
        <ToggleGroupItem value="unified" aria-label="Unified">
          <Rows2Icon />
        </ToggleGroupItem>
      </HeaderButton>
    </ToggleGroup>
  )
}

type HeaderToggleProps = Omit<
  React.ComponentProps<typeof Toggle>,
  'pressed' | 'defaultPressed' | 'onPressedChange' | 'children'
>

function DiffViewWrapToggle(props: HeaderToggleProps) {
  const { wrap, setWrap } = useDiffViewContext()
  return (
    <HeaderButton label="Wrap long lines">
      <Toggle
        data-slot="diff-view-wrap-toggle"
        size="sm"
        aria-label="Wrap long lines"
        {...props}
        pressed={wrap}
        onPressedChange={setWrap}
      >
        <WrapTextIcon />
      </Toggle>
    </HeaderButton>
  )
}

function DiffViewWhitespaceToggle(props: HeaderToggleProps) {
  const { ignoreWhitespace, setIgnoreWhitespace } = useDiffViewContext()
  return (
    <HeaderButton label="Ignore whitespace">
      <Toggle
        data-slot="diff-view-whitespace-toggle"
        size="sm"
        aria-label="Ignore whitespace"
        {...props}
        pressed={ignoreWhitespace}
        onPressedChange={setIgnoreWhitespace}
      >
        <SpaceIcon />
      </Toggle>
    </HeaderButton>
  )
}

/** The whole file, or only the changes and their context. */
function DiffViewExpandToggle(props: HeaderToggleProps) {
  const { expanded, setExpanded } = useDiffViewContext()
  return (
    <HeaderButton label={expanded ? 'Collapse unchanged' : 'Show the whole file'}>
      <Toggle
        data-slot="diff-view-expand-toggle"
        size="sm"
        aria-label="Show the whole file"
        {...props}
        pressed={expanded}
        onPressedChange={setExpanded}
      >
        {expanded ? <FoldVerticalIcon /> : <UnfoldVerticalIcon />}
      </Toggle>
    </HeaderButton>
  )
}

/** Everything a header usually holds, for when the defaults will do. */
function DiffViewControls() {
  return (
    <>
      <DiffViewNavigation />
      <DiffViewLayoutToggle className="ml-2" />
      <DiffViewWrapToggle />
      <DiffViewWhitespaceToggle />
      <DiffViewExpandToggle />
    </>
  )
}

// ---------------------------------------------------------------------------
// Cells

// Added is celadon, removed vermilion, moved indigo, each as a tint of the
// paper; the side with no line is the well.
const CODE_TONE: Record<Tone, string> = {
  context: '',
  add: 'bg-celadon/15',
  del: 'bg-vermilion/10',
  move: 'bg-indigo/10',
  empty: 'bg-paper-well',
}

// The gutter is sticky, and code scrolled under a translucent one would show
// through. So its tint is a flat gradient laid over a solid paper fill, which
// comes out opaque.
const GUTTER_TONE: Record<Tone, string> = {
  context: 'bg-background text-muted-foreground',
  add: 'bg-background bg-linear-to-r from-celadon/25 to-celadon/25 text-foreground',
  del: 'bg-background bg-linear-to-r from-vermilion/20 to-vermilion/20 text-destructive',
  move: 'bg-background bg-linear-to-r from-indigo/20 to-indigo/20 text-indigo',
  empty: 'bg-paper-well',
}

const MARK_TONE: Record<Tone, string> = {
  context: '',
  add: 'bg-celadon/40',
  del: 'bg-vermilion/25',
  move: '',
  empty: '',
}

const SIGN: Record<Tone, string> = {
  context: '',
  add: '+',
  del: '-',
  move: '',
  empty: '',
}

function paint(text: string, tokens: ThemedToken[] | undefined, ranges: Range[] | undefined, mark: string) {
  if (!tokens && !ranges) return text
  const pieces: React.ReactNode[] = []
  const list = tokens ?? [{ content: text, offset: 0 } as ThemedToken]
  let position = 0
  let r = 0
  for (const token of list) {
    const end = position + token.content.length
    let start = position
    while (start < end) {
      while (ranges && r < ranges.length && ranges[r][1] <= start) r++
      const current = ranges?.[r]
      const inside = current !== undefined && current[0] <= start
      const stop = current ? Math.min(end, inside ? current[1] : current[0]) : end
      pieces.push(
        <span key={start} className={cn(syntaxClass(token.color, token.fontStyle), inside && mark)}>
          {text.slice(start, stop)}
        </span>,
      )
      start = stop
    }
    position = end
  }
  if (position < text.length) pieces.push(text.slice(position))
  return pieces
}

function toneOf(diff: FileDiff, side: Side, index: number | undefined, changed: boolean): Tone {
  if (index === undefined) return 'empty'
  if (!changed) return 'context'
  const meta = side === 'old' ? diff.oldMeta[index] : diff.newMeta[index]
  if (meta.move !== undefined) return 'move'
  return side === 'old' ? 'del' : 'add'
}

function MoveButton({ side, move }: { side: Side; move: MoveBlock }) {
  const { jumpToMove } = useDiffViewContext()
  const to: Side = side === 'old' ? 'new' : 'old'
  const start = (to === 'old' ? move.oldStart : move.newStart) + 1
  const end = to === 'old' ? move.oldEnd : move.newEnd
  const label = `${side === 'old' ? 'Moved to' : 'Moved from'} lines ${start}–${end}`
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={() => jumpToMove(move, to)}
          className="flex h-5 items-center text-indigo hover:text-foreground focus-visible:-outline-offset-1"
        >
          <ArrowRightLeftIcon className="size-3" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * Revert and edit for one change, over the line numbers of its first row.
 * Shown while the pointer is on the change, or while it is the current one so
 * that `J` then a click (or `E`) reaches them without the mouse.
 */
function QuickActions({ change, tone }: { change: number; tone: Tone }) {
  const { diff, active, hover, revert, startEdit, editing } = useDiffViewContext()
  const hovered = React.useSyncExternalStore(hover.subscribe, hover.get, hover.get)
  const target = diff.changes[change]
  if (!target || editing?.change === change) return null
  if (hovered !== change && active !== change) return null
  return (
    <span className={cn('absolute inset-y-0 right-0 z-10 flex items-start gap-px pr-1', GUTTER_TONE[tone])}>
      <HeaderButton label="Revert change">
        <button
          type="button"
          aria-label="Revert change"
          onClick={() => revert(target)}
          className="flex size-5 items-center justify-center text-muted-foreground hover:bg-paper-well hover:text-foreground focus-visible:-outline-offset-1"
        >
          <Undo2Icon className="size-4" />
        </button>
      </HeaderButton>
      <HeaderButton label="Edit change" shortcut="E">
        <button
          type="button"
          aria-label="Edit change"
          onClick={() => startEdit(target)}
          className="flex size-5 items-center justify-center text-muted-foreground hover:bg-paper-well hover:text-foreground focus-visible:-outline-offset-1"
        >
          <PencilIcon className="size-4" />
        </button>
      </HeaderButton>
    </span>
  )
}

function Gutter({
  numbers,
  tone,
  side,
  index,
  active,
  sticky,
  actions,
  className,
}: {
  numbers: Array<number | undefined>
  tone: Tone
  side: Side
  index?: number
  active?: boolean
  sticky?: boolean
  /** The change whose quick actions sit over these numbers. */
  actions?: number
  className?: string
}) {
  const { diff, digitsWidth, startLine } = useDiffViewContext()
  // Two numbers are the old line's and the new one's; one is `side`'s.
  const sides: Side[] = numbers.length === 2 ? ['old', 'new'] : [side]
  const meta = index === undefined ? undefined : side === 'old' ? diff.oldMeta[index] : diff.newMeta[index]
  const move = meta?.move === undefined ? undefined : diff.moves[meta.move]
  const firstOfMove = move && index === (side === 'old' ? move.oldStart : move.newStart)

  return (
    <div
      data-active={active || undefined}
      className={cn(
        // The current change is marked by a 4px ink bar down the gutter's edge.
        'flex shrink-0 items-start justify-end gap-2 pr-2 pl-2 tabular-nums select-none data-active:before:absolute data-active:before:inset-y-0 data-active:before:left-0 data-active:before:w-1 data-active:before:bg-primary',
        sticky ? 'sticky left-0 z-10' : 'relative',
        GUTTER_TONE[tone],
        className,
      )}
    >
      {actions !== undefined && <QuickActions change={actions} tone={tone} />}
      {numbers.map((number, k) => (
        <span key={k} className={cn('text-right opacity-70', digitsWidth)}>
          {number === undefined ? '' : number + startLine[sides[k]]}
        </span>
      ))}
      <span className="flex w-3 justify-center">
        {firstOfMove ? (
          <MoveButton side={side} move={move} />
        ) : move ? (
          <ArrowRightLeftIcon className="mt-1 size-3 opacity-50" />
        ) : (
          SIGN[tone]
        )}
      </span>
    </div>
  )
}

function Code({ side, index, tone, className }: { side: Side; index?: number; tone: Tone; className?: string }) {
  const { diff, tokens, wrap, flash } = useDiffViewContext()
  const flashing =
    flash !== null && index !== undefined && flash.side === side && index >= flash.start && index < flash.end
  let content: React.ReactNode = null
  let noNewline = false
  if (index !== undefined) {
    const lines = side === 'old' ? diff.old : diff.new
    const meta = side === 'old' ? diff.oldMeta[index] : diff.newMeta[index]
    content = paint(lines[index], tokens[side]?.[index], tone === 'context' ? undefined : meta.ranges, MARK_TONE[tone])
    noNewline =
      index === lines.length - 1 && diff.oldEol !== diff.newEol && !(side === 'old' ? diff.oldEol : diff.newEol)
  }
  return (
    <div
      data-line={index === undefined ? undefined : `${side}:${index}`}
      data-flash={flashing || undefined}
      className={cn(
        'min-w-0 flex-1 px-3 data-flash:outline data-flash:-outline-offset-1 data-flash:outline-indigo',
        wrap ? 'wrap-anywhere whitespace-pre-wrap' : 'whitespace-pre',
        CODE_TONE[tone],
        className,
      )}
    >
      {content}
      {noNewline && (
        <span className="ml-2 bg-paper-well px-1 font-sans text-small text-muted-foreground">
          No newline at end of file
        </span>
      )}
    </div>
  )
}

function FoldCell({
  row,
  part,
}: {
  row: Extract<Row, { type: 'fold' }>
  /** In split without wrapping each side draws its own half. */
  part: 'whole' | 'start' | 'end'
}) {
  const { expandFold } = useDiffViewContext()
  const small = row.count <= REVEAL_STEP
  const label = (
    <button
      type="button"
      onClick={() => expandFold(row.fold, 'all')}
      className="flex min-w-0 items-center gap-3 truncate px-2 hover:text-foreground focus-visible:-outline-offset-1"
    >
      {part !== 'end' && <span className="shrink-0 font-sans">{plural(row.count, 'unchanged line')}</span>}
      {row.scope && part !== 'start' && <span className="truncate opacity-80">{row.scope}</span>}
    </button>
  )
  return (
    <div className="flex h-8 items-center bg-paper-well text-small text-muted-foreground">
      {part !== 'end' && (
        <div className="sticky left-0 flex h-full shrink-0 items-center gap-px px-1">
          {small ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Show hidden lines"
              onClick={() => expandFold(row.fold, 'all')}
            >
              <ChevronsUpDownIcon />
            </Button>
          ) : (
            <>
              {row.down && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Show ${REVEAL_STEP} more lines below`}
                  onClick={() => expandFold(row.fold, 'down')}
                >
                  <ChevronDownIcon />
                </Button>
              )}
              {row.up && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Show ${REVEAL_STEP} more lines above`}
                  onClick={() => expandFold(row.fold, 'up')}
                >
                  <ChevronUpIcon />
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <div className="sticky left-0 flex min-w-0">{label}</div>
    </div>
  )
}

function BarCell({ change, part }: { change: Change; part: 'whole' | 'start' | 'end' }) {
  const { diff, changeActions, active, editing, startEdit } = useDiffViewContext()
  const removed = change.oldEnd - change.oldStart
  const added = change.newEnd - change.newStart
  return (
    <div
      data-change-start={part === 'end' ? undefined : change.id}
      data-active={active === change.id || undefined}
      className="flex h-10 items-center justify-between gap-3 border-y bg-background px-3 font-sans text-small text-muted-foreground data-active:bg-paper-well"
    >
      {part !== 'end' ? (
        <span className="sticky left-3 flex items-center gap-2">
          <span className="font-medium text-foreground">
            Change {change.id + 1} of {diff.changes.length}
          </span>
          <DiffStat additions={added} deletions={removed} blocks={0} />
        </span>
      ) : (
        <span />
      )}
      {part !== 'start' && (
        <span className="sticky right-3 flex items-center gap-1">
          {changeActions?.(change, diff, {
            edit: () => startEdit(change),
            editing: editing?.change === change.id,
          })}
        </span>
      )}
    </div>
  )
}

/**
 * An annotation, as wide as the view rather than the code: as wide as the
 * scroller it sits in (`data-note-box`), measured, so prose wraps at what is
 * visible and stays in place while long lines scroll sideways.
 *
 * In split without wrapping the halves are separate scrollers kept level by
 * row height, and prose has no fixed height. The note sits beside the new
 * code; the old half draws the same note invisibly, at the same width, so it
 * takes the same height without anything being measured.
 */
function NoteCell({ row, part }: { row: Extract<Row, { type: 'note' }>; part: 'whole' | 'start' | 'end' }) {
  const { active } = useDiffViewContext()
  const twin = part === 'start'
  const boxRef = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const element = boxRef.current
    const box = element?.closest<HTMLElement>('[data-note-box]')
    if (!element || !box) return
    const observer = new ResizeObserver(() => {
      element.style.width = `${box.clientWidth}px`
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      data-slot={twin ? undefined : 'diff-view-annotation'}
      data-change-start={row.start && part !== 'end' ? row.change.id : undefined}
      data-active={active === row.change.id || undefined}
      aria-hidden={twin || undefined}
      inert={twin || undefined}
      className="border-y bg-background font-sans text-small whitespace-normal data-active:bg-paper-well"
    >
      <div ref={boxRef} className={cn('sticky left-0 px-3 py-2', twin && 'invisible')}>
        {row.content}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Editing

/**
 * Both halves of an edit are this tall, so in split the old lines and the
 * textarea stay level — in the two-column layout they live in different
 * scrollers and nothing else would line them up.
 */
function useEditHeight(change: Change) {
  const { editing, view } = useDiffViewContext()
  const lines = Math.max(
    1,
    (editing?.draft ?? '').split('\n').length,
    view === 'split' ? change.oldEnd - change.oldStart : 0,
  )
  return lines * LINE_HEIGHT
}

/** What the edit replaces, beside it in split. */
function EditOld({ change }: { change: Change }) {
  const { diff, wrap } = useDiffViewContext()
  const height = useEditHeight(change)
  return (
    <div className="flex flex-col" ref={place({ minHeight: `${height}px` })}>
      {range(change.oldStart, change.oldEnd).map((index) => {
        const tone = toneOf(diff, 'old', index, true)
        return (
          <div key={index} className={cn('flex', !wrap && 'h-5')}>
            <Gutter numbers={[index]} tone={tone} side="old" index={index} sticky={!wrap} />
            <Code side="old" index={index} tone={tone} />
          </div>
        )
      })}
      <div className={cn('flex-1', CODE_TONE.empty)} />
    </div>
  )
}

/**
 * Replace `start`..`end` of a textarea through the browser's own editing, so
 * the change lands on its undo stack — setting the value would wipe it.
 * `execCommand` is deprecated and still the only way to do that.
 */
function replaceText(textarea: HTMLTextAreaElement, start: number, end: number, text: string) {
  textarea.setSelectionRange(start, end)
  if (document.execCommand('insertText', false, text)) return
  textarea.setRangeText(text, start, end, 'end')
  textarea.dispatchEvent(new Event('input', { bubbles: true }))
}

/** Tab, Shift+Tab and Enter as a code editor has them. True if handled. */
function editorKey(event: React.KeyboardEvent<HTMLTextAreaElement>, unit: string) {
  const textarea = event.currentTarget
  const { selectionStart: start, selectionEnd: end, value } = textarea
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const width = unit === '\t' ? 4 : unit.length

  if (event.key === 'Enter' && !event.shiftKey) {
    // Keep the line's indent, and step in after an opening bracket. Between a
    // pair, as in `{|}`, the closer drops to its own line.
    const before = value.slice(lineStart, start)
    const indent = /^\s*/.exec(before)?.[0] ?? ''
    const opens = /[{([]\s*$/.test(before)
    const closes = opens && /^\s*[})\]]/.test(value.slice(end))
    const inner = '\n' + indent + (opens ? unit : '')
    replaceText(textarea, start, end, inner + (closes ? '\n' + indent : ''))
    textarea.setSelectionRange(start + inner.length, start + inner.length)
    return true
  }
  if (event.key !== 'Tab') return false

  const selected = value.slice(start, end)
  if (!event.shiftKey && !selected.includes('\n')) {
    replaceText(textarea, start, end, unit)
    return true
  }
  // A selection that ends at the start of a line does not take that line in.
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end
  const found = value.indexOf('\n', last)
  const blockEnd = found === -1 ? value.length : found
  const block = value.slice(lineStart, blockEnd)
  const lines = block.split('\n').map((line) => {
    if (!event.shiftKey) return line ? unit + line : line
    if (line.startsWith('\t')) return line.slice(1)
    return line.slice(Math.min(width, indentOf(line)))
  })
  const next = lines.join('\n')
  if (next === block) return true
  replaceText(textarea, lineStart, blockEnd, next)
  if (selected.includes('\n')) textarea.setSelectionRange(lineStart, lineStart + next.length)
  else {
    const shift = block.split('\n')[0].length - lines[0].length
    const caret = Math.max(lineStart, start - shift)
    textarea.setSelectionRange(caret, caret)
  }
  return true
}

/**
 * The editor: a textarea with transparent text over the same lines drawn
 * highlighted. The textarea keeps everything a browser does well — caret,
 * selection, undo, IME, spellcheck off — and the drawing underneath is what
 * is seen. Every line is a grid row with its number beside it, so a wrapped
 * line's number stays level with where the line starts.
 *
 * Both layers must break lines identically or the caret drifts from the
 * text: same font (preflight makes a textarea inherit it), padding, tab size
 * and wrapping, set on both below.
 */
function EditNew({ change, unified = false }: { change: Change; unified?: boolean }) {
  const { editing, setDraft, saveEdit, cancelEdit, wrap, draftTokens, indentUnit, digitsWidth } = useDiffViewContext()
  const height = useEditHeight(change)
  const ref = React.useRef<HTMLTextAreaElement>(null)
  const draft = editing?.draft ?? ''
  const lines = draft.split('\n')

  React.useEffect(() => {
    const textarea = ref.current
    if (!textarea) return
    textarea.focus({ preventScroll: true })
    textarea.setSelectionRange(textarea.value.length, textarea.value.length)
  }, [])

  const text = wrap ? 'wrap-anywhere whitespace-pre-wrap' : 'whitespace-pre'
  return (
    <div
      className={cn('relative grid flex-1 grid-cols-[auto_minmax(0,1fr)]', CODE_TONE.add)}
      // Explicit rows: one per line, then the rest of the height for the
      // gutter's filler. Each gutter and its line auto-place into one row.
      ref={place({ minHeight: `${height}px`, gridTemplateRows: `repeat(${lines.length}, auto) 1fr` })}
    >
      {lines.map((line, k) => (
        <React.Fragment key={k}>
          <div
            className={cn(
              'col-start-1 flex justify-end gap-2 pr-2 pl-2 tabular-nums select-none',
              GUTTER_TONE.add,
              !wrap && 'sticky left-0 z-10',
            )}
          >
            {unified && <span className={digitsWidth} />}
            <span className={cn('text-right opacity-70', digitsWidth)}>{change.newStart + k + 1}</span>
            <span className="flex w-3 justify-center">+</span>
          </div>
          {/* A zero-width space keeps an empty line a line tall. */}
          <div aria-hidden className={cn('col-start-2 pr-4 pl-3', text)}>
            {line === '' ? '\u200b' : paint(line, draftTokens?.[k], undefined, '')}
          </div>
        </React.Fragment>
      ))}
      <div className={cn('col-start-1', GUTTER_TONE.add, !wrap && 'sticky left-0 z-10')} />
      {/* Out of the flow, so it takes no row: a positioned grid child with no
          row of its own spans the grid's full height, in the code column. */}
      <div className="absolute inset-y-0 col-start-2 w-full">
        <textarea
          ref={ref}
          aria-label={`Edit change ${change.id + 1}`}
          placeholder="Empty removes these lines"
          value={draft}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap={wrap ? 'soft' : 'off'}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Escape') {
              event.preventDefault()
              cancelEdit()
            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              saveEdit()
            } else if (!event.metaKey && !event.ctrlKey && !event.altKey && editorKey(event, indentUnit)) {
              // Tab indents rather than leaving; Esc and ⌘↵ are the way
              // out, and the footer says so.
              event.preventDefault()
            }
          }}
          className={cn(
            'absolute inset-0 block size-full resize-none overflow-hidden bg-transparent pr-4 pl-3 text-code text-transparent caret-foreground outline-none selection:bg-highlight placeholder:font-sans placeholder:text-muted-foreground',
            text,
          )}
        />
      </div>
    </div>
  )
}

function EditFooter({ filler = false }: { filler?: boolean }) {
  const { saveEdit, cancelEdit, saveEditLabel } = useDiffViewContext()
  return (
    <div className="flex h-12 items-center border-b bg-paper-well px-3 font-sans text-small text-muted-foreground">
      {!filler && (
        <div className="sticky left-3 flex items-center gap-2">
          <Button size="sm" onClick={saveEdit}>
            <CheckIcon />
            {saveEditLabel}
          </Button>
          <Button variant="ghost" size="sm" onClick={cancelEdit}>
            Cancel
          </Button>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <Kbd>⌘↵</Kbd> to save, <Kbd>Esc</Kbd> to cancel, <Kbd>Tab</Kbd> indents
          </span>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Layouts

/** Split with wrapping: one grid row per line, so both halves stay level. */
function SplitWrapped() {
  const { rows, diff, active, quickActions } = useDiffViewContext()
  return (
    <div className="min-w-0">
      {rows.map((row) => {
        if (row.type === 'fold') return <FoldCell key={row.key} row={row} part="whole" />
        if (row.type === 'bar') return <BarCell key={row.key} change={row.change} part="whole" />
        if (row.type === 'note') return <NoteCell key={row.key} row={row} part="whole" />
        if (row.type === 'edit')
          return (
            <div key={row.key} data-change={row.change.id} data-change-start={row.start ? row.change.id : undefined}>
              <div className="flex">
                <div className="min-w-0 flex-1">
                  <EditOld change={row.change} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col border-l">
                  <EditNew change={row.change} />
                </div>
              </div>
              <EditFooter />
            </div>
          )
        const changed = row.change !== undefined
        const oldTone = toneOf(diff, 'old', row.old, changed)
        const newTone = toneOf(diff, 'new', row.new, changed)
        const isActive = changed && row.change === active
        return (
          <div
            key={row.key}
            data-change={row.change}
            data-change-start={row.start ? row.change : undefined}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]"
          >
            <Gutter numbers={[row.old]} tone={oldTone} side="old" index={row.old} active={isActive} />
            <Code side="old" index={row.old} tone={oldTone} />
            <Gutter
              numbers={[row.new]}
              tone={newTone}
              side="new"
              index={row.new}
              actions={quickActions && row.start ? row.change : undefined}
              className="border-l"
            />
            <Code side="new" index={row.new} tone={newTone} />
          </div>
        )
      })}
    </div>
  )
}

/**
 * Split without wrapping: two columns, each scrolling sideways on its own
 * the way VS Code's two editors do. Every row is a fixed height, which is
 * what keeps the halves level without measuring anything.
 */
function SplitColumns() {
  const { rows, diff, active, quickActions } = useDiffViewContext()
  const side = (which: Side) => (
    <div data-note-box className={cn('min-w-0 flex-1 overflow-x-auto overflow-y-hidden', which === 'new' && 'border-l')}>
      <div className="w-max min-w-full">
        {rows.map((row) => {
          if (row.type === 'fold') return <FoldCell key={row.key} row={row} part={which === 'old' ? 'start' : 'end'} />
          if (row.type === 'bar')
            return <BarCell key={row.key} change={row.change} part={which === 'old' ? 'start' : 'end'} />
          if (row.type === 'note') return <NoteCell key={row.key} row={row} part={which === 'old' ? 'start' : 'end'} />
          if (row.type === 'edit')
            return (
              <div key={row.key} data-change={row.change.id} data-change-start={row.start ? row.change.id : undefined}>
                {which === 'old' ? <EditOld change={row.change} /> : <EditNew change={row.change} />}
                <EditFooter filler={which === 'old'} />
              </div>
            )
          const index = which === 'old' ? row.old : row.new
          const tone = toneOf(diff, which, index, row.change !== undefined)
          return (
            <div
              key={row.key}
              data-change={row.change}
              data-change-start={row.start ? row.change : undefined}
              className="flex h-5"
            >
              <Gutter
                numbers={[index]}
                tone={tone}
                side={which}
                index={index}
                active={which === 'old' && row.change !== undefined && row.change === active}
                actions={which === 'new' && quickActions && row.start ? row.change : undefined}
                sticky
              />
              <Code side={which} index={index} tone={tone} />
            </div>
          )
        })}
      </div>
    </div>
  )
  return (
    <div className="flex">
      {side('old')}
      {side('new')}
    </div>
  )
}

function Unified() {
  const { rows, diff, active, wrap, quickActions } = useDiffViewContext()
  return (
    <div className={cn(wrap ? 'min-w-0' : 'w-max min-w-full')}>
      {rows.map((row) => {
        if (row.type === 'fold') return <FoldCell key={row.key} row={row} part="whole" />
        if (row.type === 'bar') return <BarCell key={row.key} change={row.change} part="whole" />
        if (row.type === 'note') return <NoteCell key={row.key} row={row} part="whole" />
        if (row.type === 'edit')
          return (
            <div key={row.key} data-change={row.change.id} data-change-start={row.start ? row.change.id : undefined}>
              <EditNew change={row.change} unified />
              <EditFooter />
            </div>
          )
        const changed = row.change !== undefined
        const side: Side = row.new !== undefined && changed ? 'new' : 'old'
        const index = side === 'old' ? row.old : row.new
        const tone = toneOf(diff, side, index, changed)
        return (
          <div
            key={row.key}
            data-change={row.change}
            data-change-start={row.start ? row.change : undefined}
            className="flex"
          >
            <Gutter
              numbers={[
                changed && side === 'new' ? undefined : row.old,
                changed && side === 'old' ? undefined : row.new,
              ]}
              tone={tone}
              side={side}
              index={index}
              active={changed && row.change === active}
              actions={quickActions && row.start ? row.change : undefined}
              sticky={!wrap}
            />
            <Code side={side} index={index} tone={tone} />
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Overview ruler

type Mark = { id: number; top: number; height: number; kind: string }

const RULER_TONE: Record<string, string> = {
  add: 'bg-celadon',
  del: 'bg-destructive',
  move: 'bg-indigo',
}

/**
 * A map of the whole diff beside the scrollbar: every change at its true
 * position, measured from the DOM so folds and wrapped lines do not skew it.
 * Click or drag to scroll there.
 */
function DiffRuler() {
  const { diff, rows, active, view, wrap, scrollerRef } = useDiffViewContext()
  const [marks, setMarks] = React.useState<Mark[]>([])
  const [thumb, setThumb] = React.useState({ top: 0, height: 1 })
  const dragging = React.useRef(false)

  React.useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const kinds = new Map(diff.changes.map((change) => [change.id, changeKind(diff, change)]))
    const updateThumb = () => {
      const total = scroller.scrollHeight || 1
      setThumb({
        top: scroller.scrollTop / total,
        height: scroller.clientHeight / total,
      })
    }
    const measure = () => {
      const total = scroller.scrollHeight || 1
      const base = scroller.getBoundingClientRect().top - scroller.scrollTop
      const spans = new Map<number, { top: number; bottom: number }>()
      for (const element of scroller.querySelectorAll<HTMLElement>('[data-change]')) {
        const id = Number(element.dataset.change)
        const rect = element.getBoundingClientRect()
        const span = spans.get(id)
        const top = rect.top - base
        const bottom = rect.bottom - base
        if (span) {
          span.top = Math.min(span.top, top)
          span.bottom = Math.max(span.bottom, bottom)
        } else spans.set(id, { top, bottom })
      }
      setMarks(
        [...spans].map(([id, span]) => ({
          id,
          top: span.top / total,
          height: (span.bottom - span.top) / total,
          kind: kinds.get(id) ?? 'mod',
        })),
      )
      updateThumb()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    for (const child of scroller.children) observer.observe(child)
    scroller.addEventListener('scroll', updateThumb, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', updateThumb)
    }
  }, [scrollerRef, diff, rows, view, wrap])

  const scrollToPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const rect = event.currentTarget.getBoundingClientRect()
    const fraction = (event.clientY - rect.top) / rect.height
    scroller.scrollTop = fraction * scroller.scrollHeight - scroller.clientHeight / 2
  }

  return (
    <div
      aria-hidden
      data-slot="diff-ruler"
      className="relative w-4 shrink-0 cursor-pointer border-l bg-background"
      onPointerDown={(event) => {
        dragging.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
        scrollToPointer(event)
      }}
      onPointerMove={(event) => dragging.current && scrollToPointer(event)}
      onPointerUp={() => {
        dragging.current = false
      }}
    >
      {thumb.height < 1 && (
        <div
          className="pointer-events-none absolute inset-x-0 bg-rule"
          ref={place({ top: `${thumb.top * 100}%`, height: `${thumb.height * 100}%` })}
        />
      )}
      {marks.map((mark) => (
        <div
          key={mark.id}
          data-active={mark.id === active || undefined}
          className="pointer-events-none absolute inset-x-1 flex overflow-hidden data-active:inset-x-0 data-active:outline data-active:outline-foreground"
          // At least 2px, so a one-line change in a long file still shows.
          ref={place({ top: `${mark.top * 100}%`, height: `max(2px, ${mark.height * 100}%)` })}
        >
          {mark.kind === 'mod' ? (
            <>
              <span className="flex-1 bg-destructive" />
              <span className="flex-1 bg-celadon" />
            </>
          ) : (
            <span className={cn('flex-1', RULER_TONE[mark.kind])} />
          )}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Content

function DiffViewContent({ className, ...props }: React.ComponentProps<'div'>) {
  const {
    diff,
    rows,
    view,
    wrap,
    whitespaceOnly,
    setIgnoreWhitespace,
    scrollerRef,
    hover,
    allowLarge,
    setAllowLarge,
    expanded,
    setExpanded,
  } = useDiffViewContext()
  const columns = view === 'split' && !wrap
  const lines = rows.filter((row) => row.type === 'line').length
  const large = lines > LARGE_DIFF && !allowLarge

  return (
    <div data-slot="diff-view-content" className={cn('flex min-h-0 flex-1', className)} {...props}>
      <div
        ref={scrollerRef}
        tabIndex={0}
        aria-label="Diff"
        data-note-box
        className={cn(
          'min-h-0 min-w-0 flex-1 font-mono text-code focus-visible:-outline-offset-1',
          columns ? 'overflow-x-hidden overflow-y-auto' : 'overflow-auto',
        )}
        onPointerOver={(event) => {
          const row = (event.target as Element).closest<HTMLElement>('[data-change]')
          hover.set(row ? Number(row.dataset.change) : null)
        }}
        onPointerLeave={() => hover.set(null)}
      >
        {diff.changes.length === 0 && (
          <div className="sticky left-0 flex h-10 items-center gap-2 border-b px-4 font-sans text-small text-muted-foreground">
            {whitespaceOnly ? (
              <>
                Only whitespace changed.
                <Button variant="link" size="sm" onClick={() => setIgnoreWhitespace(false)}>
                  Show whitespace
                </Button>
              </>
            ) : (
              'No changes.'
            )}
          </div>
        )}
        {large ? (
          <div className="sticky left-0 flex flex-col items-center gap-3 px-6 py-16 text-center font-sans text-small">
            <p className="font-medium">{lines.toLocaleString()} lines to show</p>
            <p className="max-w-lede text-muted-foreground">
              Rendering this many at once is slow, and the page can stall while it happens.
            </p>
            <div className="flex gap-2">
              {expanded && (
                <Button variant="outline" size="sm" onClick={() => setExpanded(false)}>
                  <FoldVerticalIcon />
                  Collapse unchanged
                </Button>
              )}
              <Button variant={expanded ? 'ghost' : 'outline'} size="sm" onClick={() => setAllowLarge(true)}>
                Show anyway
              </Button>
            </div>
          </div>
        ) : view === 'unified' ? (
          <Unified />
        ) : wrap ? (
          <SplitWrapped />
        ) : (
          <SplitColumns />
        )}
      </div>
      <DiffRuler />
    </div>
  )
}

export {
  DiffStat,
  DiffView,
  DiffViewContent,
  DiffViewControls,
  DiffViewExpandToggle,
  DiffViewHeader,
  DiffViewLayoutToggle,
  DiffViewNavigation,
  DiffViewStat,
  DiffViewTitle,
  DiffViewToolbar,
  DiffViewWhitespaceToggle,
  DiffViewWrapToggle,
  useDiffView,
  type DiffViewChangeControls,
  type DiffViewLayout,
}

// The engine, for callers that act on a change: a review that accepts one
// needs the texts `applyChange` returns.
export { applyChange, applyEdit, computeDiff, type Change, type FileDiff, type MoveBlock } from '@/lib/diff'
