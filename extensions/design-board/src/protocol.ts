/*
 * What the board (the Web Part) and the Host Part say to each other over
 * the Extension API: each request's action, what it carries and what it
 * answers, and the events the Host Part pushes. Serialisable, both ways.
 *
 * Every request is about the asking Session's Project, in its Design
 * Folder. A Design is named by its id, which is its file's name there
 * (`<id>.json`). A refusal comes back as an error whose message says why.
 */

import type { DesignOp, DesignRecord, DesignSummary } from "./design.ts"

/** A Design as the board draws it, with what Undo and Redo would do. */
export type DesignSnapshot = {
  readonly record: DesignRecord
  /** Changes whenever the record does: a later one replaces an earlier. */
  readonly revision: number
  /** The summary of the step Undo would take back, if there is one. */
  readonly undo?: string
  /** The summary of the step Redo would bring back, if there is one. */
  readonly redo?: string
}

/** A step of a Design's History, as the History panel lists it. */
export type HistoryEntry = {
  readonly id: string
  readonly at: number
  readonly author: "user" | "agent"
  readonly summary: string
  /** Undone, and not redone: the record is as it was before it. */
  readonly undone: boolean
}

/** Why a restore didn't happen. */
export type RestoreRefusal = "gone"

/** Each action the board may ask, with what it carries and answers. */
export type DesignRequests = {
  /** The Session's Current Design, if it has one, and its Design Folder. */
  state: {
    payload: Record<string, never>
    result: { folder: string; current: string | null }
  }
  /** The Project's Designs, the newest first: its library. */
  library: {
    payload: Record<string, never>
    result: { folder: string; designs: DesignSummary[] }
  }
  /** Make `design` the Session's Current Design, or none (the library). */
  open: { payload: { design: string | null }; result: Record<string, never> }
  /** Start an empty Design, and make it the Session's Current Design. */
  create: { payload: { name?: string }; result: { design: string } }
  /** Copy `design` as `name`; `open` makes the copy current. */
  duplicate: {
    payload: { design: string; name?: string; open?: boolean }
    result: { design: string }
  }
  /** Delete `design`'s file and History; no Session has it open after. */
  delete: { payload: { design: string }; result: Record<string, never> }
  /** `design` as it is now. */
  read: { payload: { design: string }; result: DesignSnapshot }
  /**
   * The person's change to `design`, as one step of its History. The ops
   * apply to the record as it is on the Host, in order, or not at all.
   */
  ops: {
    payload: { design: string; ops: DesignOp[] }
    result: DesignSnapshot
  }
  undo: { payload: { design: string }; result: DesignSnapshot }
  redo: { payload: { design: string }; result: DesignSnapshot }
  /** `design`'s History, the newest step first. */
  history: { payload: { design: string }; result: { steps: HistoryEntry[] } }
  /** `design` as it was just after `step`: a past state, to look at. */
  at: {
    payload: { design: string; step: string }
    result: { record: DesignRecord }
  }
  /** Bring back `design` as it was just after `step`, as a new step. */
  restore: {
    payload: { design: string; step: string }
    result: DesignSnapshot | { refused: RestoreRefusal }
  }
  /** Hear `design_changed` for `design` until `unwatch`. */
  watch: { payload: { design: string }; result: Record<string, never> }
  unwatch: { payload: { design: string }; result: Record<string, never> }
}

export type DesignRequestAction = keyof DesignRequests

/** What the Host Part pushes to the Sessions that need to hear it. */
export type DesignEvents = {
  /** `design` changed, by anyone: read it again. */
  design_changed: { design: string; revision: number }
  /** This Session's Current Design changed, to `design` or to none. */
  current_changed: { design: string | null }
}

/** The payload of the View opening the Agent's Tool asks for. */
export type DesignViewOpen = { design: string }
