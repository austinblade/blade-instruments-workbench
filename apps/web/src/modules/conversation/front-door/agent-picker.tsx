import {
  sameModel,
  type ModelChoice,
  type NamedAgent,
} from "@workbench/host-api"
import { ChevronDownIcon, UserRoundIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useHost, useModels } from "@/modules/connection"

/** What the picker calls the Default Agent. */
export const DEFAULT_AGENT = "Default Agent"

/**
 * The Named Agent a new Session starts as (contexts/projects, Named
 * Agent): those `project` offers to start as, and the one chosen, which
 * brings its Model and Thinking Level. A Project change keeps the choice
 * only if the new one offers it too.
 */
export function useAgentChoice(project: string | undefined) {
  const host = useHost()
  const preferred = useModels().catalog?.default ?? null
  const [offered, setOffered] = useState<NamedAgent[]>([])
  const [chosen, setChosen] = useState<NamedAgent>()

  useEffect(() => {
    if (!project) return setOffered([])
    let current = true
    host
      .listProjectAgents(project)
      .then((agents) => {
        if (!current) return
        const startable = agents.filter((a) => a.offered !== "delegate")
        setOffered(startable)
        setChosen((was) => startable.find((a) => a.name === was?.name))
      })
      .catch(() => current && setOffered([]))
    return () => {
      current = false
    }
  }, [host, project])

  return {
    offered,
    chosen,
    choose: setChosen,
    /** The Model the chosen Agent brings, if it names one or a Level. */
    model: (chosen && agentModel(chosen, preferred)) ?? null,
    /** The name a Prompt asks: the chosen Agent's, or the Agent's. */
    asked: chosen?.name ?? "the Agent",
  }
}

/** The Model a Named Agent runs on, if it says: its own or the Default, at its Level. */
function agentModel(
  agent: NamedAgent,
  preferred: ModelChoice | null
): ModelChoice | undefined {
  const thinking = agent.thinking ?? preferred?.thinking ?? "medium"
  if (agent.model) return { ...agent.model, thinking }
  if (agent.thinking && preferred) return { ...preferred, thinking }
  return undefined
}

/**
 * The chosen Agent's name by the Model, while `model` is the one it
 * brought, Thinking Level and all.
 */
export function AgentsModel({
  chosen,
  model,
  brought,
}: {
  chosen: NamedAgent | undefined
  model: ModelChoice | null
  brought: ModelChoice | null
}) {
  const its =
    !!chosen &&
    sameModel(model, brought) &&
    model?.thinking === brought?.thinking
  if (!its) return null
  return (
    <span
      data-model-from={chosen.name}
      className="font-mono text-small text-muted-foreground"
    >
      {chosen.name}’s
    </span>
  )
}

/**
 * The Agent picker that leads the New Session tray: the Default Agent,
 * then the Project's own Named Agents, then the Host's.
 */
export function AgentPicker({
  offered,
  chosen,
  choose,
}: {
  offered: readonly NamedAgent[]
  chosen: NamedAgent | undefined
  choose: (agent: NamedAgent | undefined) => void
}) {
  const groups = [
    { from: "project", title: "This Project’s" },
    { from: "host", title: "On this Host" },
  ] as const
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-agent-picker={chosen?.name ?? ""}
          aria-label={`Agent: ${chosen?.name ?? DEFAULT_AGENT}`}
          className="gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
        >
          <UserRoundIcon aria-hidden="true" className="size-3" />
          <span className="max-w-40 truncate">
            {chosen?.name ?? DEFAULT_AGENT}
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className="size-3 text-graphite"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        data-agent-menu
        align="start"
        className="w-72 sm:w-96"
      >
        <AgentRow
          name={DEFAULT_AGENT}
          description="No instructions of its own. Your Default Model."
          checked={!chosen}
          choose={() => choose(undefined)}
        />
        {groups.map(({ from, title }) => {
          const agents = offered.filter((a) => a.from === from)
          if (!agents.length) return null
          return (
            <DropdownMenuGroup key={from} data-agents-from={from}>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="font-pixel text-pixel-label text-muted-foreground uppercase">
                {title}
              </DropdownMenuLabel>
              {agents.map((agent) => (
                <AgentRow
                  key={agent.name}
                  name={agent.name}
                  description={agent.description}
                  from={from}
                  checked={chosen?.name === agent.name}
                  choose={() => choose(agent)}
                />
              ))}
            </DropdownMenuGroup>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function AgentRow({
  name,
  description,
  from,
  checked,
  choose,
}: {
  name: string
  description: string
  from?: "host" | "project"
  checked: boolean
  choose: () => void
}) {
  return (
    <DropdownMenuCheckboxItem
      data-agent={from ? name : ""}
      data-agent-from={from ?? ""}
      checked={checked}
      onSelect={choose}
    >
      <span className="flex min-w-0 flex-col">
        <span
          data-agent-name
          className={from ? "font-mono text-small" : undefined}
        >
          {name}
        </span>
        <span data-agent-description className="text-muted-foreground">
          {description}
        </span>
      </span>
    </DropdownMenuCheckboxItem>
  )
}
