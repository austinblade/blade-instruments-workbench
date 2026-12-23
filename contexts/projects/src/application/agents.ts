import { folderAgents, offeredAgents } from "../domain/index.ts"
import type { AgentFolders } from "./ports/index.ts"

/** Where a Project keeps its own Named Agents, in its folder. */
const PROJECT_AGENTS = ".agents/agents"

/** The Named Agents in the Host's agents folder, `folder`, by name. */
export async function hostAgents(folders: AgentFolders, folder: string) {
  return folderAgents(await folders.read(folder))
}

/**
 * The Named Agents a Session in `project` offers (CONTEXT.md, Named
 * Agent): those in the Host's agents folder, `hostFolder`, and the
 * Project's own.
 */
export async function agentsFor(
  folders: AgentFolders,
  hostFolder: string,
  project: string
) {
  const [host, own] = await Promise.all([
    folders.read(hostFolder),
    folders.read(`${project.replace(/\/$/, "")}/${PROJECT_AGENTS}`),
  ])
  return offeredAgents(host, own)
}
