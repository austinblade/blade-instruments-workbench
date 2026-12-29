import { localModelSite, type SandboxSite } from "@workbench/agent-runtime"

import { CLAUDE_CODE } from "./claude-code.ts"
import type { LocalModel } from "./launch.ts"

/*
 * The Sites a pi child reaches (adr/0017): each signed-in provider's, where
 * pi asks it for models and keeps its sign-in fresh, and the local model's.
 * A provider whose hosts this doesn't know is reached nowhere, so its
 * Agent fails where it would have leaked.
 */

/** Each provider's hosts, by pi's id: its models' first, then its sign-in's. */
const HOSTS: Record<string, readonly string[]> = {
  anthropic: ["api.anthropic.com", "platform.claude.com"],
  // `claude` reaches what Anthropic's API key and sign-in do.
  [CLAUDE_CODE.id]: ["api.anthropic.com", "platform.claude.com"],
  openai: ["api.openai.com"],
  "openai-codex": ["chatgpt.com", "auth.openai.com"],
  "github-copilot": [
    "api.individual.githubcopilot.com",
    "github.com",
    "api.github.com",
  ],
  google: ["generativelanguage.googleapis.com", "oauth2.googleapis.com"],
  openrouter: ["openrouter.ai"],
  xai: ["api.x.ai", "auth.x.ai"],
  "kimi-coding": ["api.kimi.com", "auth.kimi.com"],
  meta: ["api.meta.ai", "auth.meta.com"],
  radius: ["radius.pi.dev"],
}

export function sitesFor({
  providers,
  localModel,
}: {
  /** The providers signed in to, by pi's id and their names. */
  providers: readonly { id: string; name: string }[]
  localModel?: LocalModel
}): SandboxSite[] {
  const sites = providers.flatMap(({ id, name }) =>
    [...new Set(HOSTS[id] ?? [])].map((host) => ({ host, for: name }))
  )
  const local = localModel && localModelSite(localModel.baseUrl)
  return local ? [...sites, local] : sites
}

/** Whether two starts reach the same Sites. */
export const sameSites = (
  a: readonly SandboxSite[],
  b: readonly SandboxSite[]
) => JSON.stringify(a) === JSON.stringify(b)
