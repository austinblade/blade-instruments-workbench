import { FAKE_PROVIDERS } from "./fake-providers.ts"
import type { SandboxSite } from "@workbench/host-api"
import { localModelSite } from "./sites.ts"

/*
 * The Sites each Fake Agent was started to reach (port.ts, `reaches`):
 * each signed-in provider's API, at `api.<its id>.com`, with a stand-in for
 * its key if it was told to hold one, and the local model it was told of. It starts again, as a real one does, before the Prompt
 * after a Sign-in or Sign-out.
 */

export type FakeSitesOptions = {
  /** A local model its Agents use, as the Host's settings name it. */
  localModel?: { baseUrl: string }
  /** The providers, by name, whose keys its Agents hold stand-ins for. */
  standIns?: readonly string[]
}

export class FakeSites {
  private readonly started = new Map<string, SandboxSite[]>()
  private readonly local: SandboxSite | undefined
  private readonly standIns: readonly string[]

  constructor({ localModel, standIns = [] }: FakeSitesOptions) {
    this.local = localModel && localModelSite(localModel.baseUrl)
    this.standIns = standIns
  }

  /** Start `sessionId`'s Agent for what is signed in to now. */
  start(sessionId: string, signedIn: readonly string[]) {
    const providers = FAKE_PROVIDERS.filter(({ id }) => signedIn.includes(id))
    this.started.set(sessionId, [
      ...providers.map(({ id, name }) => ({
        host: `api.${id}.com`,
        for: name,
        ...(this.standIns.includes(name) && { standIn: true as const }),
      })),
      ...(this.local ? [this.local] : []),
    ])
  }

  of = (sessionId: string) => [...(this.started.get(sessionId) ?? [])]
}
