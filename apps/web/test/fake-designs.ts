import type { HostMessage } from "@workbench/host-api"

import {
  addOp,
  applyOps,
  clone,
  type FakeArtboard,
  type FakeRecord,
  type Op,
} from "./fake-design-records"

/*
 * The fake Host's Design Board Host Part (fake-extensions.ts): each
 * Project's Designs in memory, which Design each Session has open, and a
 * History of whole records, answering the board's requests as
 * extensions/design-board/src/protocol.ts says. Tests may not import an
 * Extension (adr/0009), so the records are plain data and the reducer is
 * in fake-design-records.ts, not the Extension's.
 */

type Step = {
  id: string
  at: number
  author: "user" | "agent"
  summary: string
  after: FakeRecord
}
type Kept = {
  project: string
  base: FakeRecord
  steps: Step[]
  applied: number
  revision: number
}

export class FakeDesigns {
  private readonly designs = new Map<string, Kept>()
  private readonly current = new Map<string, string | null>()
  private readonly watchers = new Map<string, Set<string>>()
  private ids = 0
  private clock = 1_000
  private readonly send: (message: HostMessage) => void
  private readonly projectOf: (sessionId: string) => string
  private readonly folderOf: (project: string) => string

  constructor(
    send: (message: HostMessage) => void,
    projectOf: (sessionId: string) => string,
    folderOf: (project: string) => string
  ) {
    this.send = send
    this.projectOf = projectOf
    this.folderOf = folderOf
  }

  // ---- What a Scenario does as the Agent or the Project -------------------

  /** A Design of `project` named `name`, with an Artboard per name; its id. */
  seed(project: string, name: string, artboards: Partial<FakeArtboard>[] = []) {
    const id = `d${++this.ids}`
    const at = ++this.clock
    const base: FakeRecord = {
      version: 2,
      id,
      name,
      createdAt: at,
      updatedAt: at,
      artboards: [],
      comments: [],
    }
    this.designs.set(id, { project, base, steps: [], applied: 0, revision: 1 })
    if (artboards.length)
      this.change(
        id,
        "agent",
        `Added ${artboards.map((a) => a.name).join(", ")}`,
        artboards.map(addOp)
      )
    return id
  }

  /** The Agent's `create`: a Design named for the first Artboard when the Session has none, opened in the Canvas. */
  agentCreate(sessionId: string, artboards: Partial<FakeArtboard>[]) {
    let id = this.current.get(sessionId)
    if (!id) {
      id = this.seed(
        this.projectOf(sessionId),
        artboards[0]?.name ?? "Untitled design"
      )
      this.setCurrent(sessionId, id)
    }
    if (artboards.length)
      this.change(
        id,
        "agent",
        `Added ${artboards.map((a) => a.name).join(", ")}`,
        artboards.map(addOp)
      )
    this.send({
      type: "view_opened",
      sessionId,
      extensionId: "design-board",
      viewId: "board",
      payload: { design: id },
    })
    return id
  }

  /** One step by the Agent on `sessionId`'s Current Design. */
  agentChange(sessionId: string, summary: string, ops: Op[]) {
    this.change(this.currentOf(sessionId), "agent", summary, ops)
  }

  setCurrent(sessionId: string, design: string | null) {
    this.current.set(sessionId, design)
    this.send({
      type: "extension_event",
      sessionId,
      extensionId: "design-board",
      event: "current_changed",
      payload: { design },
    })
  }

  currentOf(sessionId: string) {
    const id = this.current.get(sessionId)
    if (!id) throw new Error("This Session has no Current Design")
    return id
  }

  /** The record of a Design as the Host has it now. */
  record(design: string) {
    return this.recordOf(this.find(design))
  }

  /** The Designs of a Project, by name. */
  named(project: string, name: string) {
    return [...this.designs.values()].find(
      (k) => k.project === project && this.recordOf(k).name === name
    )
  }

  // ---- The board's requests ------------------------------------------------

  request(
    sessionId: string,
    action: string,
    payload: Record<string, unknown> = {}
  ): unknown {
    const project = this.projectOf(sessionId)
    const design = payload.design as string
    switch (action) {
      case "state":
        return {
          folder: this.folderOf(project),
          current: this.current.get(sessionId) ?? null,
        }
      case "library":
        return {
          folder: this.folderOf(project),
          designs: this.library(project),
        }
      case "open":
        this.setCurrent(sessionId, (payload.design as string | null) ?? null)
        return {}
      case "create": {
        const id = this.seed(
          project,
          (payload.name as string) ?? "Untitled design"
        )
        this.setCurrent(sessionId, id)
        return { design: id }
      }
      case "duplicate": {
        const from = this.record(design)
        const id = this.seed(
          project,
          (payload.name as string) ?? `${from.name} copy`,
          clone(from.artboards)
        )
        if (payload.open) this.setCurrent(sessionId, id)
        return { design: id }
      }
      case "delete":
        this.designs.delete(design)
        for (const [session, open] of this.current)
          if (open === design) this.setCurrent(session, null)
        return {}
      default:
        return this.requestDesign(sessionId, action, design, payload)
    }
  }

  private requestDesign(
    sessionId: string,
    action: string,
    design: string,
    payload: Record<string, unknown>
  ) {
    const kept = this.find(design)
    switch (action) {
      case "read":
        return this.snapshot(kept)
      case "ops":
        this.change(
          design,
          "user",
          (payload.ops as Op[]).map((o) => o.op).join(", "),
          payload.ops as Op[]
        )
        return this.snapshot(kept)
      case "undo":
      case "redo":
        kept.applied = Math.max(
          0,
          Math.min(
            kept.steps.length,
            kept.applied + (action === "undo" ? -1 : 1)
          )
        )
        this.changed(design, kept)
        return this.snapshot(kept)
      case "history":
        return {
          steps: kept.steps
            .map((s, i) => ({
              id: s.id,
              at: s.at,
              author: s.author,
              summary: s.summary,
              undone: i >= kept.applied,
            }))
            .reverse(),
        }
      case "at":
        return {
          record: clone(this.stepOf(kept, payload.step as string).after),
        }
      case "restore": {
        const step = kept.steps.find((s) => s.id === payload.step)
        if (!step) return { refused: "gone" }
        this.push(
          design,
          kept,
          "user",
          `Restored ${step.summary}`,
          clone(step.after)
        )
        return this.snapshot(kept)
      }
      case "watch":
        this.watchers.set(
          design,
          (this.watchers.get(design) ?? new Set()).add(sessionId)
        )
        return {}
      case "unwatch":
        this.watchers.get(design)?.delete(sessionId)
        return {}
    }
    throw new Error(`The Design Board has no action ${action}`)
  }

  // ---- The History ---------------------------------------------------------

  private change(
    design: string,
    author: Step["author"],
    summary: string,
    ops: Op[]
  ) {
    const kept = this.find(design)
    this.push(design, kept, author, summary, applyOps(this.recordOf(kept), ops))
  }

  private push(
    design: string,
    kept: Kept,
    author: Step["author"],
    summary: string,
    after: FakeRecord
  ) {
    kept.steps = kept.steps.slice(0, kept.applied)
    kept.steps.push({
      id: `s${++this.ids}`,
      at: Date.now(),
      author,
      summary,
      after: { ...after, updatedAt: ++this.clock },
    })
    kept.applied = kept.steps.length
    this.changed(design, kept)
  }

  private changed(design: string, kept: Kept) {
    kept.revision++
    for (const sessionId of this.watchers.get(design) ?? [])
      this.send({
        type: "extension_event",
        sessionId,
        extensionId: "design-board",
        event: "design_changed",
        payload: { design, revision: kept.revision },
      })
  }

  private snapshot(kept: Kept) {
    return {
      record: clone(this.recordOf(kept)),
      revision: kept.revision,
      ...(kept.applied > 0 && { undo: kept.steps[kept.applied - 1]!.summary }),
      ...(kept.applied < kept.steps.length && {
        redo: kept.steps[kept.applied]!.summary,
      }),
    }
  }

  private library(project: string) {
    return [...this.designs.values()]
      .filter((k) => k.project === project)
      .map((k) => this.recordOf(k))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((r) => ({
        id: r.id,
        name: r.name,
        artboards: r.artboards.length,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        cover: r.artboards[0],
      }))
  }

  private recordOf(kept: Kept) {
    return kept.applied ? kept.steps[kept.applied - 1]!.after : kept.base
  }

  private stepOf(kept: Kept, id: string) {
    const step = kept.steps.find((s) => s.id === id)
    if (!step) throw new Error("That step is no longer in the History")
    return step
  }

  private find(design: string) {
    const kept = this.designs.get(design)
    if (!kept) throw new Error(`There is no Design ${design}`)
    return kept
  }
}
