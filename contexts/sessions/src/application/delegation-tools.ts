import type { RuntimeTool } from "@workbench/agent-runtime"
import type { DelegatedSubagent, Partial } from "@workbench/host-api"

import type { SessionAgent } from "./ports/index.ts"

/*
 * What a Session's Agent is told of Delegation, in the words it reads: the
 * Delegation tool, with the Agents it can delegate to; the tool that
 * merges a Subagent's Worktree back; and the Prompt its Reports come in.
 */

export const DELEGATE = "delegate"
export const MERGE = "merge_subagent"

/** The most Subagents one Delegation starts. */
export const MOST_SUBAGENTS = 6

/** Tokens, as the Agent reads them: "160k". */
const k = (tokens: number) => `${Math.round(tokens / 1000)}k`

/**
 * The Agents `offered` to delegate to, a line each; with where each
 * compacts, if `compactsAt` says (null if it doesn't).
 */
export const agentList = (
  offered: readonly SessionAgent[],
  compactsAt: readonly (number | null)[] = []
) =>
  offered
    .map((agent, i) => {
      const at = compactsAt[i]
      const where =
        at === undefined
          ? ""
          : at === null
            ? " (doesn't compact)"
            : ` (compacts at ${k(at)} tokens of context)`
      return `- ${agent.name}: ${agent.description}${where}`
    })
    .join("\n")

/**
 * The Delegation tool, offering `agents`, each compacting where
 * `compactsAt` says (adr/0016).
 */
export function delegationTool(
  agents: readonly SessionAgent[],
  compactsAt: readonly (number | null)[] = []
): RuntimeTool {
  return {
    name: DELEGATE,
    label: "Delegate",
    description: [
      "Hand work to Subagents: each a Named Agent working in a Session of its own, on the Brief you give it, while you go on with your work.",
      "This returns at once. When the last of them settles, their Reports come back to you together, as one Prompt. Don't wait or check for them.",
      "A Subagent doesn't see this conversation, so give each a Brief that stands on its own: what to do, where, and what to report.",
      "Size each Brief so its Subagent finishes before its context reaches where it compacts: one that compacts forgets detail. Split work across more Subagents rather than give one a long task.",
      `At most ${MOST_SUBAGENTS} at once. You can delegate to:`,
      agentList(agents, compactsAt),
    ].join("\n"),
    parameters: {
      type: "object",
      properties: {
        subagents: {
          type: "array",
          minItems: 1,
          maxItems: MOST_SUBAGENTS,
          items: {
            type: "object",
            properties: {
              agent: {
                type: "string",
                enum: agents.map((agent) => agent.name),
                description: "The Named Agent to delegate to.",
              },
              brief: {
                type: "string",
                description: "What it is to do, standing on its own.",
              },
            },
            required: ["agent", "brief"],
          },
        },
      },
      required: ["subagents"],
    },
  }
}

/** The tool that merges a Subagent's Worktree into the Session's folder. */
export const mergeTool: RuntimeTool = {
  name: MERGE,
  label: "Merge a Subagent's changes",
  description:
    "Merge the changes a Subagent made on its own Worktree into this Session's folder, committing them first, and remove its Worktree. Give the Subagent's Session id, as its Report says it.",
  parameters: {
    type: "object",
    properties: {
      subagent: { type: "string", description: "The Subagent's Session id." },
    },
    required: ["subagent"],
  },
}

/** The Subagents and Briefs asked for, if `input` is a Delegation's. */
export function briefsIn(input: Readonly<Record<string, unknown>>) {
  const asked = input.subagents
  if (!Array.isArray(asked) || !asked.length) return undefined
  if (asked.length > MOST_SUBAGENTS) return undefined
  const briefs = asked.map((one: unknown) => {
    const { agent, brief } = (one ?? {}) as Record<string, unknown>
    return typeof agent === "string" &&
      typeof brief === "string" &&
      brief.trim()
      ? { agent, brief: brief.trim() }
      : undefined
  })
  return briefs.every((b) => b !== undefined) ? briefs : undefined
}

/** What the Agent is told once its Subagents have started. */
export const startedText = (started: readonly DelegatedSubagent[]) =>
  [
    `Started ${started.length === 1 ? "1 Subagent" : `${started.length} Subagents`}:`,
    ...started.map((s) => `- ${s.agent} (Session ${s.sessionId})`),
    "Their Reports come back to you together, as one Prompt, when the last settles. Go on meanwhile; don't wait or check for them.",
  ].join("\n")

const PARTIALLY: Record<Partial, string> = {
  stopped: "partial: a person stopped it",
  out_of_time: "partial: it ran out of time",
  interrupted: "partial: the Host restarted while it worked",
}

/** One Subagent's Report, as the Agent reads it. */
export type ReportText = {
  agent: string
  sessionId: string
  text: string
  partial?: Partial
  /** Where its changes wait, if it worked on a Worktree of its own. */
  worktree?: { path: string; branch: string }
  /** How many times its Agent compacted, if it did. */
  compactions?: number
}

/** What the Agent is told of a Report: why it's partial, and compactions. */
function noted({ partial, compactions: n }: ReportText) {
  const notes = [
    partial && PARTIALLY[partial],
    n &&
      `compacted ${n === 1 ? "once" : `${n} times`}, so it may have forgotten detail`,
  ].filter(Boolean)
  return notes.length ? ` (${notes.join("; ")})` : ""
}

/** The Prompt a Delegation's Reports come back in, each under its name. */
export function reportsPrompt(reports: readonly ReportText[]) {
  const sections = reports.map((report) => {
    const said = noted(report)
    const where = report.worktree
      ? `\n\nIts changes are on its own Worktree, ${report.worktree.path}, branch ${report.worktree.branch}. Merge them into your folder with ${MERGE}, giving it ${report.sessionId}, only if you want them.`
      : ""
    const text = report.text || "(It wrote nothing.)"
    return `## ${report.agent} · Session ${report.sessionId}${said}\n\n${text}${where}`
  })
  return [
    "Your Subagents have reported. A partial Report is as far as one got.",
    ...sections,
  ].join("\n\n")
}
