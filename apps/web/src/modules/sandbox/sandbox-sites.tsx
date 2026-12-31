import type { SandboxSite } from "@workbench/host-api"

/*
 * The Sandbox View's "Reaches" (design board "Sandbox the Agent", View A —
 * the network narrowed): the Sites the Agent was started for, grouped by
 * whom each is for, and nothing else.
 */

/** Whom the Sites are for, in order, each once. */
export const reachedFor = (sites: readonly SandboxSite[]) => [
  ...new Set(sites.map((site) => site.for)),
]

/** "Anthropic, npm and GitHub", as the answer names them. */
export function namesOf(sites: readonly SandboxSite[]) {
  const names = reachedFor(sites).map((name) =>
    name === "Local model" ? "your local model" : name
  )
  if (names.length <= 1) return names[0] ?? "no site"
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

/** Whom the Sites reached with a stand-in are for, each once (adr/0018). */
export const standInsFor = (sites: readonly SandboxSite[]) =>
  reachedFor(sites.filter((site) => site.standIn))

/** "8 hosts, and no other site". */
export function sitesSub(sites: readonly SandboxSite[]) {
  const n = sites.length
  return `${n} ${n === 1 ? "host" : "hosts"}, and no other site`
}

/** Each Site, under whom it is for. */
export function SiteList({ sites }: { sites: readonly SandboxSite[] }) {
  return (
    <>
      {reachedFor(sites).map((name) => (
        <li key={name} className="flex flex-col gap-1 pt-2 first:pt-0">
          <span className="font-mono text-small text-muted-foreground uppercase">
            {name}
          </span>
          <ul className="flex flex-col gap-1">
            {sites
              .filter((site) => site.for === name)
              .map((site) => (
                <Site key={`${site.host}:${site.port}`} site={site} />
              ))}
          </ul>
        </li>
      ))}
      <li className="pt-2 text-muted-foreground">
        A provider you sign in to later is reached from the Agent’s next Prompt.
      </li>
    </>
  )
}

function Site({ site }: { site: SandboxSite }) {
  const named =
    site.port === undefined ? site.host : `${site.host}:${site.port}`
  return (
    <li
      data-site={named}
      data-for={site.for}
      data-stand-in={site.standIn ? "" : undefined}
      className="flex justify-between gap-3"
    >
      <code className="truncate text-small">{named}</code>
      {site.host === "localhost" && (
        <span className="shrink-0 font-mono text-small text-muted-foreground">
          this machine
        </span>
      )}
      {site.standIn && (
        <span className="shrink-0 font-mono text-small text-muted-foreground">
          stand-in key
        </span>
      )}
    </li>
  )
}
