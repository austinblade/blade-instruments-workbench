import { HostClient, inMemoryTransport } from "@workbench/host-client"

import { FakeHost } from "./fake-host"
import { WorkbenchDriver } from "./workbench-driver"

/*
 * What one `@web` Scenario works with: a Host speaking the Host API, the
 * real Client reaching it in memory, and the Workbench on top.
 */
export class World {
  readonly host = new FakeHost()
  readonly client = new HostClient(inMemoryTransport(this.host))
  readonly workbench = new WorkbenchDriver()
  /** The Session a Scenario is about: the last one it gave. */
  sessionId: string | undefined

  async end() {
    await this.workbench.stop()
    await this.client.close()
  }
}

let current: World | undefined

/** The World of the Scenario running now, made on its first step. */
export const world = () => (current ??= new World())

export async function endWorld() {
  await current?.end()
  current = undefined
}
