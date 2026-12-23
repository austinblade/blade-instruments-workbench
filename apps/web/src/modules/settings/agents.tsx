import type { AgentProblem, FolderAgent } from "@workbench/host-api"
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { useHost } from "@/modules/connection"

import { Code, Group, HostFolder } from "./host-folder"

/*
 * Named Agents, in Settings: the Host's own, in its agents folder, each
 * with what it's offered for and how it runs; and where a Project keeps
 * its own. One that isn't offered says why.
 */

/** Why a Named Agent isn't offered, in a few words. */
function notOffered(problem: AgentProblem) {
  switch (problem.kind) {
    case "no_description":
      return "Not offered: its AGENT.md has no description."
    case "unknown_key":
      return `Not offered: its AGENT.md has a key Agents don't have, ${problem.key}.`
    case "bad_value":
      return `Not offered: its AGENT.md's ${problem.key} can't be read.`
  }
}

const OFFERS = {
  start: ["start"],
  delegate: ["delegate"],
  both: ["start", "delegate"],
} as const

const ACCESS = { read: "read-only", change: "writes" } as const

/** How a Named Agent runs, as a line: Model, Level, tools, time limit. */
function running(agent: FolderAgent) {
  const tools = agent.tools
  const access = !tools
    ? undefined
    : tools.includes("change")
      ? ACCESS.change
      : ACCESS.read
  return [
    agent.model?.modelId ?? "the Default Model",
    agent.thinking,
    access,
    agent.timeLimit && `${Math.round(agent.timeLimit / 60)}m`,
  ]
    .filter(Boolean)
    .join(" · ")
}

type HostAgents = { folder: string; agents: FolderAgent[] }

export function AgentsSection() {
  const host = useHost()
  const [listed, setListed] = useState<HostAgents>()
  useEffect(() => {
    let current = true
    host
      .listHostAgents()
      .then((found) => current && setListed(found))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [host])

  return (
    <div data-agents className="flex flex-col gap-8">
      <Group id="agents-host" title="On this Host">
        <p className="text-small text-muted-foreground">
          Offered in every Project. An Agent is a folder with an{" "}
          <Code>AGENT.md</Code> in it.
        </p>
        {listed && <HostFolder folder={listed.folder} name="agents" />}
        {listed &&
          (listed.agents.length ? (
            <ul
              aria-label="Agents on this Host"
              className="border-t border-rule"
            >
              {listed.agents.map((agent) => (
                <AgentRow key={agent.name} agent={agent} />
              ))}
            </ul>
          ) : (
            <p data-agents-empty className="text-small text-muted-foreground">
              No Agents yet. Put a folder with an <Code>AGENT.md</Code> here,
              and the next Session can start as it or delegate to it.
            </p>
          ))}
      </Group>
      <Group id="agents-project" title="In a Project">
        <p className="text-small text-muted-foreground">
          A Project’s own Agents, in its <Code>.agents/agents</Code>, are
          offered in its Sessions too, and win over the Host’s of the same name.
        </p>
      </Group>
    </div>
  )
}

function AgentRow({ agent }: { agent: FolderAgent }) {
  const problem = agent.problem && notOffered(agent.problem)
  return (
    <li
      data-agent-row={agent.name}
      data-offered={!problem}
      className="flex flex-col border-b border-rule py-3"
    >
      <span className="flex items-center gap-2">
        <span className="font-mono text-small font-medium">{agent.name}</span>
        {!problem &&
          OFFERS[agent.offered].map((offer) => (
            <span
              key={offer}
              data-agent-offer={offer}
              className="border border-rule px-1 font-pixel text-pixel-label text-muted-foreground uppercase"
            >
              {offer}
            </span>
          ))}
      </span>
      <span
        data-agent-description
        // A caution about a file I can fix, not an error.
        className={cn(
          "text-small",
          problem ? "text-straw" : "text-muted-foreground"
        )}
      >
        {problem ?? agent.description}
      </span>
      {!problem && (
        <span className="font-mono text-small text-muted-foreground">
          {running(agent)}
        </span>
      )}
    </li>
  )
}
