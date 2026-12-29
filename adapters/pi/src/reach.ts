import type {
  RuntimeModelProvider,
  SandboxSite,
} from "@workbench/agent-runtime"

import type { ProcessExit } from "@workbench/sandbox"

import { reserves } from "./compaction.ts"
import { compactAt, type BudgetNeeds } from "./context-budget.ts"
import type { Kept } from "./kept.ts"
import type { LocalModel } from "./launch.ts"
import type { RpcConnection } from "./rpc.ts"
import {
  startChild,
  type ChildListener,
  type ChildOptions,
} from "./start-child.ts"
import { sameSites, sitesFor } from "./sites.ts"

/*
 * The Sites each child reaches (adr/0017, sites.ts). A child reaches what
 * was signed in to when it started; after a Sign-in or Sign-out, an idle
 * one starts again before its next Prompt, never during a Run.
 */

export type ReachNeeds = {
  providers(): Promise<RuntimeModelProvider[]>
  localModel?: LocalModel
  log(line: string): void
  /** How a child starts, and what hears it for `session`. */
  child: ChildOptions
  opening: Set<RpcConnection>
  listener(session: Kept): ChildListener
  /** `session` ends when `connection` does. */
  watch(session: Kept, connection: RpcConnection): void
  ended(session: Kept, exit: ProcessExit): void
  budget(): BudgetNeeds
}

export class Reach {
  /** What a child started now reaches, until a Credential changes. */
  private now?: Promise<SandboxSite[]>

  private readonly needs: ReachNeeds

  constructor(needs: ReachNeeds) {
    this.needs = needs
  }

  /** What a child reaches if it starts now: its signed-in providers' Sites. */
  sites() {
    const { providers, localModel, log } = this.needs
    this.now ??= providers().then(
      (all) =>
        sitesFor({ providers: all.filter((p) => p.signedIn), localModel }),
      (error: unknown) => {
        this.now = undefined
        log(`Couldn't list the providers' Sites: ${String(error)}`)
        return sitesFor({ providers: [], localModel })
      }
    )
    return this.now
  }

  /** A Credential changed: a child started from now reaches what it can. */
  changed() {
    this.now = undefined
  }

  /** Before a Prompt: start `session`'s child again if it would reach other Sites. */
  before(session: Kept) {
    session.reaching ??= this.again(session).finally(
      () => (session.reaching = undefined)
    )
    return session.reaching
  }

  private async again(session: Kept) {
    const reaches = await this.sites()
    if (session.ended || sameSites(reaches, session.reaches)) return
    await this.startAgain(session, reaches)
  }

  /** Stop an idle child, and start it again to reach `reaches`. */
  private async startAgain(session: Kept, reaches: readonly SandboxSite[]) {
    const { child, opening, listener, watch, ended, budget } = this.needs
    const old = session.connection
    await old.stop(1_000)
    try {
      const { connection } = await startChild(
        child,
        session.directory,
        listener(session),
        {
          sessionId: session.id,
          skills: session.skills,
          tools: session.tools,
          agent: session.agent,
          opening,
          reaches,
        }
      )
      // A child that read everything afresh.
      Object.assign(session, {
        connection,
        reaches,
        commands: undefined,
        automatic: undefined,
        refreshPending: false,
        reserves: reserves(budget().agentDir),
      } satisfies Partial<Kept>)
      watch(session, connection)
    } catch (error) {
      ended(session, await old.exited)
      throw error
    }
    if (session.budget !== undefined)
      await compactAt(session, session.budget, budget())
  }
}
