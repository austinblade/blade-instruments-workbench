import type { Attachment, Event, SessionSummary } from "@workbench/host-api"

import { exportSessionHtml } from "../domain/export-html.ts"
import type { Session } from "../domain/index.ts"
import type { Agents, AttachmentStore, Clock } from "./ports/index.ts"
import { agentForRuntime, type NamedAgents } from "./named-agents.ts"
import type { SessionToolCatalog } from "./opening.ts"
import { forRuntime, type Offering } from "./offering.ts"

/** Metadata or transient Events that aren't copied into a Fork or Clone. */
const SKIPPED = new Set<Event["type"]>([
  "opened",
  "titled",
  "renamed",
  "pinned",
  "archived",
  "read",
  "prompt_waiting",
  "prompt_removed",
])

/**
 * The transcript Events to carry into a Fork (everything before the
 * `promptIndex`-th Prompt) or a Clone (`promptIndex === undefined`, all of it).
 */
function sliceHistory(
  history: readonly Event[],
  promptIndex?: number
): Event[] {
  const kept: Event[] = []
  let prompts = 0
  for (const event of history) {
    if (SKIPPED.has(event.type)) continue
    if (event.type === "prompted") {
      if (promptIndex !== undefined && prompts >= promptIndex) break
      prompts++
    }
    kept.push(event)
  }
  return kept
}

export type ReworkDeps = {
  agents: Agents
  clock: Clock
  attachments: AttachmentStore
  offering: Offering
  named: NamedAgents
  tools: SessionToolCatalog
  find(id: string): Session
  add(id: string, project: string): Session
  listen(session: Session): void
  record(session: Session, event: Event): void
  notify(): void
}

/**
 * Reworking a conversation: forking before a Prompt, cloning at the end,
 * and exporting a Session as self-contained HTML.
 */
export function createRework({
  agents,
  clock,
  attachments,
  offering,
  named,
  tools,
  find,
  add,
  listen,
  record,
  notify,
}: ReworkDeps) {
  const copyAttachments = (
    fromId: string,
    toId: string,
    list: readonly Attachment[] | undefined
  ) =>
    list?.map((a) =>
      attachments.keep(toId, {
        name: a.name,
        kind: a.kind,
        mimeType: a.mimeType,
        data: attachments.read(fromId, a.id),
      })
    )

  const replayCopied = (
    sourceId: string,
    target: Session,
    events: readonly Event[]
  ) => {
    for (const event of events) {
      if (event.type === "prompted" && event.attachments?.length) {
        record(target, {
          ...event,
          attachments: copyAttachments(sourceId, target.id, event.attachments),
        })
      } else {
        record(target, event)
      }
    }
  }

  const branch = async (
    sessionId: string,
    promptIndex?: number
  ): Promise<SessionSummary> => {
    const source = find(sessionId)
    if (source.status !== "idle") throw new Error("Wait for the Run to finish")
    const offered = await offering.forProject(source.project)
    const agent = agentForRuntime(await named.of(source.project, source.agent))
    const opening = {
      model: source.model ?? undefined,
      skills: forRuntime(offered),
      tools: await tools.forProject(source.project),
      ...(agent && { agent }),
    }
    const opened =
      promptIndex === undefined
        ? await agents.clone(source.id, source.project, opening)
        : await agents.fork(source.id, source.project, promptIndex, opening)
    const target = add(opened.id, source.project)
    offering.keep(target, offered)
    record(target, {
      type: "opened",
      project: source.project,
      forkedFrom: source.id,
      ...(source.name && { name: source.name }),
      ...(source.agent && { agent: source.agent }),
      enabledExtensions: opening.tools?.enabledIds,
      at: clock.now(),
    })
    replayCopied(source.id, target, sliceHistory(source.history, promptIndex))
    if (opened.model && !target.model)
      record(target, { type: "model_chosen", model: opened.model })
    listen(target)
    notify()
    return target.summary()
  }

  return {
    fork(sessionId: string, promptIndex: number) {
      return branch(sessionId, promptIndex)
    },
    clone(sessionId: string) {
      return branch(sessionId)
    },
    exportHtml(sessionId: string) {
      const session = find(sessionId)
      return exportSessionHtml({
        name: session.name,
        project: session.project,
        conversation: session.conversation,
      })
    },
  }
}
