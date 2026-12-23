import type {
  AgentOffer,
  Command,
  FolderAgent,
  NamedAgent,
} from "@workbench/host-api"

/*
 * The fake Host's Named Agents (fake-host.ts): its own, in its agents
 * folder, and each Project's. A new Session can start as the Host's and
 * its Project's, the Project's winning a name both have, as the Host does.
 */

type Running = Pick<FolderAgent, "model" | "thinking" | "tools" | "timeLimit">

export class FakeAgents {
  /** The Host's agents folder. */
  readonly folder = "/Users/person/Library/Application Support/Workbench/agents"
  private readonly host = new Map<string, FolderAgent>()
  private readonly projects = new Map<string, Map<string, NamedAgent>>()

  /** The Host has the Named Agent `name`, offered for `offered`. */
  hostHas(name: string, offered: AgentOffer = "both", running: Running = {}) {
    this.host.set(name, {
      name,
      description: described(name),
      offered,
      ...running,
    })
  }

  /** The Host has the Named Agent `name`, which isn't offered for `problem`. */
  hostHasBroken(name: string, problem: FolderAgent["problem"]) {
    this.host.set(name, { name, description: "", offered: "both", problem })
  }

  /** The Project at `project` has its own Named Agent `name`. */
  projectHas(project: string, name: string, offered: AgentOffer = "both") {
    const own = this.projects.get(project) ?? new Map<string, NamedAgent>()
    const agent = { name, description: described(name), offered }
    this.projects.set(project, own.set(name, { ...agent, from: "project" }))
  }

  /** The Named Agents a Session in `project` offers, by name. */
  offered(project: string): NamedAgent[] {
    const offered = new Map<string, NamedAgent>()
    for (const { problem, ...agent } of this.host.values())
      if (!problem) offered.set(agent.name, { ...agent, from: "host" })
    for (const [name, agent] of this.projects.get(project) ?? [])
      offered.set(name, agent)
    return [...offered.values()].sort(byName)
  }

  /** Answer a Named Agent command, given how a path names a Project. */
  run(command: Command, resolve: (path: string) => string) {
    switch (command.type) {
      case "list_project_agents":
        return { agents: this.offered(resolve(command.project)) }
      case "list_host_agents":
        return {
          folder: this.folder,
          agents: [...this.host.values()].sort(byName),
        }
    }
  }
}

/** What each Named Agent does: its description is "<name>'s work". */
export const described = (name: string) => `${name}'s work`

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name)
