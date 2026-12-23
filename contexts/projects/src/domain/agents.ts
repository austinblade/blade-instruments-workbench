import {
  AgentOffer,
  ThinkingLevel,
  ToolKind,
  type AgentProblem,
  type AgentSource,
  type FolderAgent,
  type NamedAgent,
} from "@workbench/host-api"

import { frontmatter, type SkillFile } from "./skills.ts"

/** An agents folder's AGENT.md, as read: the folder it's in, and its text. */
export type AgentFile = SkillFile

/** A Named Agent as its AGENT.md says it, where that file is, and its instructions. */
export type FoundAgent = FolderAgent & {
  readonly path: string
  readonly instructions: string
}

/** A Named Agent a Session offers, and where it comes from. */
export type OfferedAgent = NamedAgent & {
  readonly path: string
  readonly instructions: string
}

/** The keys an AGENT.md's frontmatter may have; any other is a problem. */
const KEYS = [
  "name",
  "description",
  "model",
  "thinking",
  "tools",
  "offered",
  "time-limit",
] as const

/** The Default Agent's name, which no Named Agent may take. */
const DEFAULT = "default"

const BODY = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/
const base = (folder: string) => folder.split(/[\\/]/).filter(Boolean).pop()!
const UNITS: Record<string, number> = { s: 1, m: 60, h: 3600 }

type Running = Pick<
  FolderAgent,
  "model" | "thinking" | "tools" | "timeLimit" | "offered"
>
type Read<T> = { value: T } | { bad: true }
const bad = { bad: true } as const

/** A Model by provider and id, written `provider/model`. */
function model(text: string): Read<Running["model"]> {
  const at = text.indexOf("/")
  if (at <= 0 || at === text.length - 1) return bad
  return {
    value: { providerId: text.slice(0, at), modelId: text.slice(at + 1) },
  }
}

/** Tool Kinds, as a list split by commas or spaces, brackets allowed. */
function tools(text: string): Read<Running["tools"]> {
  const kinds = text
    .replace(/^\[|\]$/g, "")
    .split(/[\s,]+/)
    .filter(Boolean)
  const read = kinds.map((kind) => ToolKind.safeParse(kind))
  if (!kinds.length || read.some((kind) => !kind.success)) return bad
  return { value: read.map((kind) => kind.data!) }
}

/** A time limit such as `90s`, `10m` or `1h`, in seconds. */
function timeLimit(text: string): Read<number> {
  const limit = /^(\d+)\s*([smh])$/.exec(text)
  const seconds = limit ? Number(limit[1]) * UNITS[limit[2]!]! : 0
  return seconds > 0 ? { value: seconds } : bad
}

const parsed =
  <T>(schema: { safeParse(v: unknown): { success: boolean; data?: T } }) =>
  (text: string): Read<T> => {
    const read = schema.safeParse(text)
    return read.success ? { value: read.data! } : bad
  }

const READERS: Record<string, (text: string) => Read<unknown>> = {
  model,
  thinking: parsed(ThinkingLevel),
  tools,
  offered: parsed(AgentOffer),
  "time-limit": timeLimit,
}
const FIELDS: Record<string, keyof Running> = {
  model: "model",
  thinking: "thinking",
  tools: "tools",
  offered: "offered",
  "time-limit": "timeLimit",
}

/** How it runs, or the first key it can't read. */
function running(fields: Record<string, string>) {
  const run: Record<string, unknown> = { offered: "both" }
  for (const [key, text] of Object.entries(fields)) {
    if (!(KEYS as readonly string[]).includes(key))
      return { problem: { kind: "unknown_key", key } as AgentProblem }
    const reader = READERS[key]
    if (!reader) continue
    const read = reader(text.trim())
    if ("bad" in read)
      return { problem: { kind: "bad_value", key } as AgentProblem }
    run[FIELDS[key]!] = read.value
  }
  return { run: run as Running }
}

/**
 * The Named Agent an AGENT.md says: named for its folder unless it names
 * itself, offered to start and to delegate to unless it says otherwise.
 */
export function readAgent(file: AgentFile): FoundAgent {
  const fields = frontmatter(file.text)
  const name = fields["name"]?.trim() || base(file.folder)
  const description = fields["description"]?.trim() ?? ""
  const read = running(fields)
  const problem: AgentProblem | undefined =
    read.problem ??
    (name === DEFAULT ? { kind: "bad_value", key: "name" } : undefined) ??
    (description ? undefined : { kind: "no_description" })
  return {
    name,
    description,
    ...(read.run ?? { offered: "both" }),
    path: file.path,
    instructions: file.text.replace(BODY, "").trim(),
    ...(problem ? { problem } : {}),
  }
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0

/** The Named Agents in an agents folder, by name. */
export function folderAgents(files: readonly AgentFile[]): FoundAgent[] {
  return files.map(readAgent).sort(byName)
}

/**
 * The Named Agents a Session in a Project offers: the Host's and the
 * Project's, by name, each once. The Project's wins a name both have, and
 * one with a problem isn't offered.
 */
export function offeredAgents(
  host: readonly AgentFile[],
  project: readonly AgentFile[]
): OfferedAgent[] {
  const offered = new Map<string, OfferedAgent>()
  const offer = (files: readonly AgentFile[], from: AgentSource) => {
    for (const { problem, ...agent } of files.map(readAgent))
      if (!problem) offered.set(agent.name, { ...agent, from })
  }
  offer(host, "host")
  offer(project, "project")
  return [...offered.values()].sort(byName)
}
