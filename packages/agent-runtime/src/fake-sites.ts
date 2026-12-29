import { FAKE_PROVIDERS } from "./fake-providers.ts"
import type { SandboxSite } from "@workbench/host-api"
import { localModelSite } from "./sites.ts"

/*
 * The Sites each Fake Agent was started to reach (port.ts, `reaches`):
 * each signed-in provider's API, at `api.<its id>.com`, and the local model
 * it was told of. It starts again, as a real one does, before the Prompt
 * after a Sign-in or Sign-out.
 */

export type FakeSitesOptions = {
  /** A local model its Agents use, as the Host's settings name it. */
  localModel?: { baseUrl: string }
}

export class FakeSites {
  private readonly started = new Map<string, SandboxSite[]>()
  private readonly local: SandboxSite | undefined

  constructor({ localModel }: FakeSitesOptions) {
    this.local = localModel && localModelSite(localModel.baseUrl)
  }

  /** Start `sessionId`'s Agent for what is signed in to now. */
  start(sessionId: string, signedIn: readonly string[]) {
    const providers = FAKE_PROVIDERS.filter(({ id }) => signedIn.includes(id))
    this.started.set(sessionId, [
      ...providers.map(({ id, name }) => ({
        host: `api.${id}.com`,
        for: name,
      })),
      ...(this.local ? [this.local] : []),
    ])
  }

  of = (sessionId: string) => [...(this.started.get(sessionId) ?? [])]
}
