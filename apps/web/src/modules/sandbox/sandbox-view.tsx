import type { SandboxGrant, SessionSandbox } from "@workbench/host-api"
import {
  BanIcon,
  ChevronRightIcon,
  EyeIcon,
  GlobeIcon,
  LockIcon,
  LockOpenIcon,
  PencilIcon,
} from "lucide-react"
import type { ReactNode } from "react"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

import { namesOf, SiteList, sitesSub, standInsFor } from "./sandbox-sites"
import { nameOf, useSandbox } from "./use-sandbox"

type Sandboxed = Extract<SessionSandbox, { state: "sandboxed" }>

/**
 * The Sandbox View (design board "Sandbox the Agent", View A): whether the
 * Session's Agent is sandboxed, then four plain answers — what it changes,
 * reads and reaches, and what it can't touch — each opening onto its
 * paths. It is the Policy the Host gave nono.
 */
export function SandboxView({ sessionId }: { sessionId: string }) {
  const sandbox = useSandbox(sessionId)
  if (!sandbox) return null
  return (
    <div
      data-sandbox-view
      data-state={sandbox.state}
      className="h-full overflow-auto"
    >
      {sandbox.state === "sandboxed" ? (
        <SandboxedView sandbox={sandbox} />
      ) : (
        <>
          <Hero
            sandboxed={false}
            title="Not sandboxed"
            says={`${sandbox.reason} This Agent can read and change anything you can.`}
          />
          <p className="p-6 text-muted-foreground">
            Start the Host with <code>WORKBENCH_SANDBOX=nono</code> to refuse to
            run an Agent unsandboxed.
          </p>
        </>
      )}
    </div>
  )
}

function SandboxedView({ sandbox }: { sandbox: Sandboxed }) {
  const folder = sandbox.changes.find((g) => g.why === "folder")
  const repository = sandbox.changes.find((g) => g.why === "repository")
  const caches = sandbox.changes.some((g) => g.why === "caches")
  const name = folder ? nameOf(folder.path) : "its folder"
  const instructions = sandbox.reads.filter((g) => g.why === "instructions")
  return (
    <>
      <Hero
        sandboxed
        title="Sandboxed"
        says={
          <>
            This Agent works only inside{" "}
            <b className="font-medium text-foreground">{name}</b>, and so does
            every command it runs.
          </>
        }
      />
      <Answer
        name="changes"
        icon={<PencilIcon />}
        title={
          <>
            Changes <b className="font-medium">{name}</b>
          </>
        }
        sub={changesSub(repository, caches)}
        open
      >
        {sandbox.changes.map((grant) => (
          <Path key={grant.path} path={grant.path} says={whyOf(grant)} />
        ))}
      </Answer>
      <Answer
        name="reads"
        icon={<EyeIcon />}
        title={
          <>
            Reads <b className="font-medium">your instructions</b>
          </>
        }
        sub={
          instructions.length === 0
            ? "None above the Project"
            : `${instructions.length} ${instructions.length === 1 ? "file" : "files"} above the Project`
        }
      >
        {sandbox.reads.map((grant) => (
          <Path key={grant.path} path={grant.path} says="read" />
        ))}
        <li className="text-muted-foreground">
          And what it needs to run: node, pi, its Skills and your tools on PATH,
          read only.
        </li>
      </Answer>
      <Answer
        name="reaches"
        icon={<GlobeIcon />}
        title={
          <>
            Reaches <b className="font-medium">{namesOf(sandbox.reaches)}</b>
          </>
        }
        sub={sitesSub(sandbox.reaches)}
      >
        <SiteList sites={sandbox.reaches} />
      </Answer>
      <Answer
        name="cant"
        icon={<BanIcon />}
        tone="vermilion"
        title={
          <>
            Can’t touch <b className="font-medium">the rest of your home</b>, or
            other sites
          </>
        }
        sub="Your keys, your shell, your other Projects"
        open
      >
        <li>Everything outside what it changes and reads</li>
        {sandbox.protects.map((path) => (
          <Path key={path} path={path} says="read only" />
        ))}
        <li className="flex justify-between gap-3">
          Any other site, address or port
          <span className="font-mono text-small text-muted-foreground">
            no access
          </span>
        </li>
        <li className="flex justify-between gap-3">
          Names it would look up
          <span className="font-mono text-small text-muted-foreground">
            no access
          </span>
        </li>
        <li className="flex justify-between gap-3">
          Your Keychain
          <span className="font-mono text-small text-muted-foreground">
            no access
          </span>
        </li>
        {standInsFor(sandbox.reaches).map((name) => (
          <li key={name} className="flex justify-between gap-3">
            Your key for {name}
            <span className="font-mono text-small text-muted-foreground">
              holds a stand-in
            </span>
          </li>
        ))}
      </Answer>
      <p className="p-6 text-muted-foreground">
        The Project policy: the same for every Agent on this Host.
      </p>
    </>
  )
}

/** What else the Agent changes, besides its folder. */
function changesSub(repository: SandboxGrant | undefined, caches: boolean) {
  const also = [
    repository &&
      `commits to ${nameOf(repository.path.replace(/\/\.git$/, ""))}`,
    caches && "its tools’ caches",
  ].filter(Boolean)
  return also.length === 0
    ? "and nothing outside it"
    : `and ${also.join(", and ")}`
}

const WHY: Record<SandboxGrant["why"], string> = {
  folder: "its folder",
  repository: "not config, hooks",
  caches: "tools’ cache",
  instructions: "read",
}
const whyOf = (grant: SandboxGrant) => WHY[grant.why]

function Hero({
  sandboxed,
  title,
  says,
}: {
  sandboxed: boolean
  title: string
  says: ReactNode
}) {
  const Icon = sandboxed ? LockIcon : LockOpenIcon
  return (
    <div className="flex items-center gap-4 border-b p-6">
      <span
        className={cn(
          "flex size-12 shrink-0 items-center justify-center",
          sandboxed ? "bg-celadon/15 text-celadon" : "bg-straw/15 text-straw"
        )}
      >
        <Icon aria-hidden className="size-6" />
      </span>
      <div>
        <h2 className="text-subhead">{title}</h2>
        <p className="text-muted-foreground">{says}</p>
      </div>
    </div>
  )
}

function Answer({
  name,
  icon,
  tone = "celadon",
  title,
  sub,
  open,
  children,
}: {
  name: string
  icon: ReactNode
  tone?: "celadon" | "straw" | "vermilion"
  title: ReactNode
  sub: string
  open?: boolean
  children: ReactNode
}) {
  return (
    <Collapsible
      data-answer={name}
      defaultOpen={open}
      className="group border-b"
    >
      <CollapsibleTrigger className="flex w-full items-start gap-3 px-6 py-4 text-left hover:bg-paper-well">
        <span
          className={cn(
            "flex size-6 shrink-0 items-center justify-center [&_svg]:size-4",
            {
              celadon: "text-celadon",
              straw: "text-straw",
              vermilion: "text-vermilion",
            }[tone]
          )}
        >
          {icon}
        </span>
        <span className="flex-1">
          <span className="block text-body">{title}</span>
          <span className="block text-muted-foreground">{sub}</span>
        </span>
        <ChevronRightIcon
          aria-hidden
          className="mt-1 size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-90"
        />
      </CollapsibleTrigger>
      <CollapsibleContent forceMount className="data-[state=closed]:hidden">
        <ul className="flex flex-col gap-1 px-6 pb-4 pl-16">{children}</ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

function Path({ path, says }: { path: string; says: string }) {
  return (
    <li className="flex justify-between gap-3">
      {/* Cut from the left, so the end of the path, its name, shows. */}
      <code dir="rtl" className="truncate text-left text-small" title={path}>
        <bdi>{path}</bdi>
      </code>
      <span className="shrink-0 font-mono text-small text-muted-foreground">
        {says}
      </span>
    </li>
  )
}
