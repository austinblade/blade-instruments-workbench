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

/**
 * The hosts a provider reaches holding a stand-in for the token the Host
 * keeps (adr/0018). Claude Code's lasts a year, so it never reaches
 * `platform.claude.com` to refresh it.
 */
const STAND_IN_HOSTS: Record<string, readonly string[]> = {
  [CLAUDE_CODE.id]: ["api.anthropic.com"],
}

export function sitesFor({
  providers,
  localModel,
}: {
  /** The providers signed in to, by pi's id and their names. */
  providers: readonly { id: string; name: string }[]
  localModel?: LocalModel
}): SandboxSite[] {
  const sites = providers.flatMap(({ id, name }): SandboxSite[] => [
    ...[...new Set(HOSTS[id] ?? [])].map((host) => ({ host, for: name })),
    ...(STAND_IN_HOSTS[id] ?? []).map((host) => ({
      host,
      for: name,
      standIn: true as const,
    })),
  ])
  const local = localModel && localModelSite(localModel.baseUrl)
  return local ? [...sites, local] : sites
}

/** Whether two starts reach the same Sites. */
export const sameSites = (
  a: readonly SandboxSite[],
  b: readonly SandboxSite[]
) => JSON.stringify(a) === JSON.stringify(b)
