import { mkdirSync } from "node:fs"
import { join } from "node:path"

import { agentFolders } from "@workbench/project-files"
import { agentsFor, hostAgents } from "@workbench/projects"
import type { AgentCatalog } from "@workbench/sessions"

/**
 * The Host's Named Agents (contexts/projects, Named Agent): its own agents
 * folder in the State Dir, made if it isn't there, and the Named Agents
 * each Project's Sessions offer with them.
 */
export function hostAgentsIn(stateDir: string) {
  const folder = join(stateDir, "agents")
  mkdirSync(folder, { recursive: true })
  const folders = agentFolders()
  return {
    folder,
    /** Every Named Agent in the Host's agents folder, by name. */
    async list() {
      const agents = await hostAgents(folders, folder)
      return agents.map(({ path: _, instructions: __, ...agent }) => agent)
    },
    /** The Named Agents a new Session in `project` would offer, by name. */
    async forProject(project: string) {
      const agents = await agentsFor(folders, folder, project)
      return agents.map(({ path: _, instructions: __, ...agent }) => agent)
    },
    catalog: {
      forProject: (project) => agentsFor(folders, folder, project),
    } satisfies AgentCatalog,
  }
}

export type HostAgents = ReturnType<typeof hostAgentsIn>
