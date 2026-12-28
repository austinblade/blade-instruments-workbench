/*
 * A Design (contexts/extensions/CONTEXT.md): its Artboards, the Tweaks each
 * offers, and the Design Comments pinned on them. One copy of the format
 * and of the reducer, so the Agent's edit and the person's drag, Tweak or
 * Design Comment are the same operation applied by the same code, on the
 * Host and in the board.
 *
 * An Artboard is a whole HTML document the Agent wrote. The board renders
 * it in a sandboxed frame; nothing here runs or parses it. Pure: reading
 * and writing a Design's file is the Host Part's.
 *
 * Ported from driver's `_shared/design.ts`.
 */

/** A control the board draws for an Artboard, whose value reaches the page without a turn. */
export type Tweak =
  | {
      key: string
      label?: string
      kind: "color"
      default: string
      options?: string[]
    }
  | {
      key: string
      label?: string
      kind: "choice"
      default: string
      options: string[]
    }
  | { key: string; label?: string; kind: "toggle"; default: boolean }
  | {
      key: string
      label?: string
      kind: "number"
      default: number
      min?: number
      max?: number
      step?: number
      unit?: string
    }
  | { key: string; label?: string; kind: "text"; default: string }

export type TweakKind = Tweak["kind"]
export type TweakValue = string | number | boolean

export interface Artboard {
  id: string
  name: string
  /** A whole HTML document. */
  html: string
  x: number
  y: number
  /** The page's viewport, in CSS pixels: 1440 a desktop, 390 a phone. */
  width: number
  height: number
  tweaks?: Tweak[]
  /** What the user set, by tweak key; a key not here is at its default. */
  values?: Record<string, TweakValue>
}

/** The element a comment was pinned on, as the page described it. */
export interface ElementRef {
  /** A CSS path from `body`, good enough for the model to find it in the source. */
  selector: string
  tag: string
  /** Its text, cut short. */
  text?: string
  /** The nearest `data-screen-label`, which names a screen inside an artboard. */
  label?: string
}

export interface CommentReply {
  author: "user" | "agent"
  text: string
  at: number
}

export interface DesignComment {
  id: string
  artboard: string
  /** Where the pin is, in the page's document coordinates, so it scrolls with what it is on. */
  x: number
  y: number
  element?: ElementRef
  text: string
  at: number
  /** Whether it went to the session as a request, not only onto the page. */
  sent?: boolean
  resolved?: boolean
  replies: CommentReply[]
}

export interface DesignRecord {
  version: 2
  id: string
  /** What the library and the view's header call it. */
  name: string
  createdAt: number
  updatedAt: number
  artboards: Artboard[]
  comments: DesignComment[]
}

/** An artboard to add: its body and id, the frame optional — the reducer places what is missing. */
export type NewArtboard = Pick<Artboard, "id" | "name" | "html"> &
  Partial<Pick<Artboard, "x" | "y" | "width" | "height" | "tweaks">>

export type ArtboardPatch = Partial<Pick<Artboard, "name" | "html" | "tweaks">>

/** A find-and-replace in an artboard's html; `oldText` must occur exactly once. */
export interface HtmlEdit {
  oldText: string
  newText: string
}

export type DesignOp =
  | { op: "add"; artboard: NewArtboard }
  | { op: "update"; id: string; patch: ArtboardPatch }
  | { op: "edit"; id: string; edits: HtmlEdit[] }
  | { op: "move"; id: string; x?: number; y?: number }
  | { op: "resize"; id: string; width?: number; height?: number }
  | { op: "remove"; id: string }
  | { op: "tweak"; id: string; values: Record<string, TweakValue | null> }
  | {
      op: "comment"
      comment: Omit<DesignComment, "replies"> & { replies?: CommentReply[] }
    }
  | { op: "reply"; id: string; reply: CommentReply }
  | { op: "resolve"; id: string; resolved: boolean }
  | { op: "uncomment"; id: string }
  | { op: "rename"; name: string }

/** A design as the library lists it: enough to recognise and open it, and its first artboard to draw small. */
export interface DesignSummary {
  id: string
  name: string
  artboards: number
  createdAt: number
  updatedAt: number
  cover?: Artboard
}

/**
 * One side of a step: the artboards and comments it changed, by id, as they
 * were (`before`) or became (`after`) — null where there was none — and the
 * top-level fields it changed. The order of artboards or comments is kept
 * only when the step changed which there are or their order.
 */
export interface StepSide {
  artboards?: Record<string, Artboard | null>
  comments?: Record<string, DesignComment | null>
  artboardOrder?: string[]
  commentOrder?: string[]
  fields?: Partial<Pick<DesignRecord, "name" | "createdAt">>
}

/** One change to a design: a `design` tool call (or an agent's run of them), or one edit from the view. */
export interface DesignStep {
  id: string
  at: number
  author: "user" | "agent"
  /** One line: "Moved Home", "Set Highlight to orange", "Added Home, Pricing". */
  summary: string
  before: StepSide
  after: StepSide
  /** The agent's run it was made in: the steps of one run are one step. */
  run?: string
}

/** An operation the record cannot take. Its message is written for whoever sent it — often the model. */
export class DesignRefusal extends Error {
  override name = "DesignRefusal"
}

/** A new artboard's viewport, when it was given none: a laptop screen. */
export const DEFAULT_ARTBOARD = { width: 1280, height: 800 } as const

/** What a design is called until someone names it. */
export const UNTITLED = "Untitled design"

export const emptyDesign = (
  id = "",
  name = UNTITLED,
  at = 0
): DesignRecord => ({
  version: 2,
  id,
  name,
  createdAt: at,
  updatedAt: at,
  artboards: [],
  comments: [],
})

/** Each tweak's value as the page gets it: what the user set, else its default. */
export function tweakValues(artboard: Artboard): Record<string, TweakValue> {
  const values: Record<string, TweakValue> = {}
  for (const tweak of artboard.tweaks ?? [])
    values[tweak.key] = artboard.values?.[tweak.key] ?? tweak.default
  return values
}
