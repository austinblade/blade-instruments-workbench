import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { FakeRuntime } from "@workbench/agent-runtime/fake"
import type { LoggedEvent, Position, ReturnedPrompt } from "@workbench/host-api"
import {
  HostClient,
  webSocketTransport,
  type Hold,
} from "@workbench/host-client"

import { hostSandbox } from "../src/sandbox.ts"
import { startHost, type StartedHost } from "../src/start.ts"
import { TestClock } from "./clock.ts"

/*
 * What one `@host` Scenario works with (adr/0006): the composed Host, as
 * main.ts starts it, on a Fake Runtime, with a temporary home and State
 * Dir. Every step reaches it as a Client does, through host-client over a
 * real WebSocket.
 */
export class World {
  // Its real path: the Host names a folder by its real path (projects.ts).
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), "workbench-host-")))
  readonly home = join(this.root, "home")
  readonly stateDir = join(this.root, "state")
  /** The Agent Runtime: a new one each time the Host restarts. */
  runtime = new FakeRuntime()
  /** The Host's clock, which a step can move forward. */
  readonly clock = new TestClock()
  private host: StartedHost | undefined
  private readonly clients: HostClient[] = []
  private me: HostClient | undefined

  /** The Session a Scenario is about: the last one opened. */
  sessionId: string | undefined
  /**
   * The Client a Scenario names, "the Client": what it follows, the Events
   * it has taken in since `seen`, the Position it reattached from.
   */
  client: { hold: Hold; heard: LoggedEvent[]; seen?: Position } | undefined
  /** The Session's Event Log just before I signed in. */
  logBeforeSignIn: LoggedEvent[] | undefined
  /** Another Session a Scenario names: "the other open Session". */
  otherSessionId: string | undefined
  /** What came back to me when I stopped a Run. */
  returned: ReturnedPrompt[] | undefined
  /** What a Client received over the wire, message by message. */
  received: string[] = []
  /** Why the Host refused what I last asked, if it did. */
  refused: string | undefined
  /**
   * How the Host sandboxes its Agents: WORKBENCH_SANDBOX, and whether nono
   * can run here. By default nono can't, so `auto` runs them unsandboxed.
   */
  sandbox: { mode: "auto" | "nono" | "none"; runs: boolean } = {
    mode: "auto",
    runs: false,
  }

  /** The Host, started the first time a step needs it. */
  async started() {
    this.host ??= await startHost({
      stateDir: this.stateDir,
      home: this.home,
      runtime: this.runtime,
      webDir: join(this.root, "web"),
      version: "test",
      clock: this.clock,
      // As if nono ran here, or didn't: no Agent is a process here.
      sandbox: hostSandbox(
        {
          mode: this.sandbox.mode,
          ...(this.sandbox.runs
            ? { nono: "/nono" }
            : { cannot: "nono isn't installed on this Host." }),
        },
        { stateDir: this.stateDir, home: this.home }
      ),
    })
    return this.host
  }

  /**
   * The Host stops, as on a code change, and a new one starts on the same
   * State Dir, with a new Agent Runtime that remembers nothing; one that
   * can't resume a Session if `resumes` is false.
   */
  async restart({ resumes = true } = {}) {
    await this.disconnectAll()
    await this.host?.close()
    this.host = undefined
    this.runtime = new FakeRuntime()
    this.runtime.resumes = resumes
    await this.started()
  }

  /** A new Client of the Host, attached to nothing yet. */
  async connect() {
    const { apiUrl } = await this.started()
    const client = new HostClient(webSocketTransport(apiUrl))
    this.clients.push(client)
    return client
  }

  /** The Client I act through: a window of mine. */
  async mine() {
    this.me ??= await this.connect()
    return this.me
  }

  /** A Project's folder on the Host, made if it isn't there. */
  project(path: string) {
    const folder = this.path(path)
    mkdirSync(folder, { recursive: true })
    return folder
  }

  /** A path as the Host reads it: `~` is the temporary home. */
  path(path: string) {
    return path.replace(/^~(?=\/|$)/, this.home)
  }

  session() {
    if (!this.sessionId) throw new Error("No Session yet: open one first")
    return this.sessionId
  }

  /** A Session's Event Log, as the Host replays it from the start. */
  async eventLog(sessionId = this.session()) {
    const client = await this.connect()
    await client.listSessions()
    const catchUp = await client.request({
      type: "attach",
      sessionId,
      from: { epoch: client.epoch!, sequence: 0 },
    })
    await client.close()
    if (catchUp.kind !== "replay") throw new Error("The Host didn't replay")
    return catchUp.events
  }

  /** The Session as the Host lists it. */
  async listed() {
    const sessions = await (await this.connect()).listSessions()
    return sessions.find((s) => s.id === this.sessionId)
  }

  /** Every Client closes: each detaches from everything it followed. */
  async disconnectAll() {
    await Promise.all(this.clients.map((client) => client.close()))
    this.clients.length = 0
    this.me = undefined
  }

  async end() {
    await this.disconnectAll()
    await this.host?.close()
    rmSync(this.root, { recursive: true, force: true })
  }
}

let current: World | undefined

/** The World of the Scenario running now, made on its first step. */
export const world = () => (current ??= new World())

export async function endWorld() {
  await current?.end()
  current = undefined
}
