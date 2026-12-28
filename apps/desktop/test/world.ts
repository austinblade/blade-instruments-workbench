import { spawn } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"

import { HostClient, webSocketTransport } from "@workbench/host-client"
import { codeVersion } from "@workbench/local-host"
import electron from "electron"
import { _electron, type ElectronApplication } from "playwright"
import { expect } from "vitest"

import { Site } from "./site.ts"
import { standInForTheSystem } from "./system.ts"
import { WorkbenchDriver } from "./workbench-driver.ts"

/*
 * What one `@desktop` Scenario works with (adr/0006): real Electron running
 * Desktop as `pnpm desktop` does, and real Hosts as their own processes, on
 * a temporary home, State Dir and Electron user data. Each Host is the
 * scripted Host (apps/host/test/scripted-host.ts): main.ts's process on a
 * Fake Runtime this World scripts over loopback. Windows open hidden.
 */

const APP = fileURLToPath(new URL("..", import.meta.url))
/** A Host whose Fake Runtime a test scripts: Desktop runs it in place of main.ts. */
export const SCRIPTED_HOST = fileURLToPath(
  new URL("../../host/test/scripted-host.ts", import.meta.url)
)
/** Electron's binary: in Node, the `electron` package is its path. */
const ELECTRON = electron as unknown as string
/** Desktop's Version: unpackaged, the fingerprint of the code it runs. */
export const DESKTOP_VERSION = codeVersion()

export class World {
  readonly root = mkdtempSync(join(tmpdir(), "workbench-desktop-"))
  readonly home = join(this.root, "home")
  readonly stateDir = join(this.root, "state")
  private readonly userData = join(this.root, "user-data")
  /** Where Desktop marks that it asked to be opened again (a relaunch). */
  private readonly relaunchMark = join(this.root, "relaunched")
  /** What Desktop's own environment adds, as a Scenario sets it up. */
  private readonly desktopEnv: Record<string, string> = {}
  /** Every Host this Scenario has seen, so none outlives it. */
  private readonly hosts = new Set<number>()
  private desktop: ElectronApplication | undefined
  private workbenchDriver: WorkbenchDriver | undefined

  /** The Host a Scenario is about: "that Host". */
  host: { pid: number; origin: string } | undefined
  /** The Project of the Session a Scenario is about, as it named it. */
  sessionIn: string | undefined
  /** The Session a Scenario is about, by id. */
  sessionId: string | undefined
  /** The Sessions a Scenario names, by name. */
  readonly sessions = new Map<string, string>()
  /** A site to browse, up once a step asks for a page of it. */
  readonly site = new Site()
  /** A Client of the running Host, as another window would be. */
  private someClient: HostClient | undefined

  private get env() {
    // Run by an Agent in the Workbench, this would make Electron plain Node.
    const { ELECTRON_RUN_AS_NODE: _, ...inherited } = process.env
    return {
      ...inherited,
      HOME: this.home,
      WORKBENCH_STATE_DIR: this.stateDir,
      WORKBENCH_HOST_ENTRY: SCRIPTED_HOST,
      WORKBENCH_HIDE_WINDOWS: "1",
    }
  }

  /** Open Desktop, and wait for its window. */
  async openDesktop() {
    this.desktop = await _electron.launch({
      executablePath: ELECTRON,
      args: [APP, `--user-data-dir=${this.userData}`],
      env: { ...this.env, ...this.desktopEnv },
    })
    await standInForTheSystem(this.desktop, this.relaunchMark)
    const page = await this.desktop.firstWindow()
    this.workbenchDriver = new WorkbenchDriver(page)
    const running = await this.runningHost()
    if (running) this.hosts.add(running.pid)
  }

  /** The pages Desktop has opened in the person's own browser. */
  async openedExternally() {
    return (
      (await this.desktop?.evaluate(
        () =>
          (globalThis as unknown as { openedExternally: string[] })
            .openedExternally
      )) ?? []
    )
  }

  /** The folders Desktop has shown in the system's file manager. */
  async shownFolders() {
    return (
      (await this.desktop?.evaluate(
        () => (globalThis as unknown as { shownFolders: string[] }).shownFolders
      )) ?? []
    )
  }

  /** Whether a window of Desktop's is in front of the person. */
  async putInFront(inFront: boolean) {
    await this.desktop!.evaluate((_, inFront) => {
      ;(globalThis as unknown as Front).front.inFront = inFront
    }, inFront)
  }

  /** Whether Desktop brought its window forward. */
  async broughtForward() {
    return this.desktop!.evaluate(
      () => (globalThis as unknown as Front).front.broughtForward
    )
  }

  /** What Desktop has notified, oldest first: each one's title and body. */
  async notified() {
    return (
      (await this.desktop?.evaluate(() =>
        (globalThis as unknown as System).system.notified.map(
          ({ title, body }) => ({ title, body })
        )
      )) ?? []
    )
  }

  /** Click Desktop's latest notification, as a person does. */
  async clickNotification() {
    await this.desktop!.evaluate(() =>
      (globalThis as unknown as System).system.notified.at(-1)!.emit("click")
    )
  }

  /** The count on Desktop's Dock icon: 0 is none. */
  async badge() {
    return this.desktop!.evaluate(
      () => (globalThis as unknown as System).system.badge
    )
  }

  /** How many message boxes Desktop has put in front of the person. */
  async boxesShown() {
    return this.app.evaluate(
      () => (globalThis as unknown as System).system.boxes
    )
  }

  /** A Client of the running Host, as another window would be. */
  async client() {
    if (this.someClient) return this.someClient
    const record = await this.runningHost()
    if (!record) throw new Error("No Host is running")
    const { token } = this.readState<{ token: string }>("pairing.json")!
    const url = `${record.origin.replace(/^http/, "ws")}/api/host?token=${token}`
    return (this.someClient = new HostClient(webSocketTransport(url)))
  }

  /**
   * A Session in `path`, named by its first Prompt `name`, whose Agent
   * replies with `parts`.
   */
  async promptSession(path: string, name: string, parts: ReplyPart[]) {
    const client = await this.client()
    this.sessionId = await client.open(this.project(path))
    await this.agent.willReply(parts, "none")
    await client.prompt(this.sessionId, name)
    return this.sessionId
  }

  /** `version` is published on Desktop's update feed: a file here. */
  publish(version: string) {
    const feed = join(this.root, "feed.json")
    writeFileSync(feed, JSON.stringify({ version }))
    this.desktopEnv.WORKBENCH_UPDATE_FEED = feed
  }

  /**
   * Once Desktop has quit, asking to be opened again, open it as the
   * system would after installing `version`: as that version.
   */
  async relaunchedAs(version: string) {
    const quit = this.desktop!.process()
    for (let tries = 0; quit.exitCode === null && tries < 200; tries++)
      await sleep(50)
    expect(quit.exitCode).not.toBeNull()
    expect(existsSync(this.relaunchMark)).toBe(true)
    rmSync(this.relaunchMark)
    this.desktop = undefined
    this.workbenchDriver = undefined
    this.desktopEnv.WORKBENCH_DESKTOP_VERSION = version
    await this.openDesktop()
  }

  /** Quit Desktop as a person does, and wait until it has gone. */
  async quitDesktop() {
    await this.desktop?.close()
    this.desktop = undefined
    this.workbenchDriver = undefined
  }

  /** Desktop's own process, to look at what no window's page shows. */
  get app() {
    if (!this.desktop) throw new Error("Desktop isn't open")
    return this.desktop
  }

  /** Desktop's window, as the Workbench in it. */
  get workbench() {
    if (!this.workbenchDriver) throw new Error("Desktop isn't open")
    return this.workbenchDriver
  }

  /** Desktop's own Version: it runs unpackaged, from this source. */
  async desktopVersion() {
    expect(await this.desktop!.evaluate(({ app }) => app.isPackaged)).toBe(
      false
    )
    return DESKTOP_VERSION
  }

  /** Start a Host as Desktop would, but without it, of `version`. */
  async startHost(version = DESKTOP_VERSION) {
    const child = spawn(ELECTRON, [SCRIPTED_HOST], {
      detached: true,
      stdio: "ignore",
      env: {
        ...this.env,
        ELECTRON_RUN_AS_NODE: "1",
        WORKBENCH_VERSION: version,
      },
    })
    child.unref()
    this.hosts.add(child.pid!)
    for (let tries = 0; tries < 300; tries++) {
      const running = await this.runningHost()
      if (running?.pid === child.pid) return running
      await sleep(50)
    }
    throw new Error("The Host didn't start")
  }

  /**
   * The Host the Host Record names, if it is running: its pid is alive and
   * its health check answers with that pid. Read here, not with Desktop's
   * code, so a mistake there can't hide in both.
   */
  async runningHost() {
    const record = this.readState<{ pid: number; origin: string }>("host.json")
    if (!record || !isAlive(record.pid)) return undefined
    const health = await this.health(record.origin).catch(() => undefined)
    return health?.pid === record.pid ? record : undefined
  }

  private readState<T>(file: string): T | undefined {
    try {
      return JSON.parse(readFileSync(join(this.stateDir, file), "utf8")) as T
    } catch {
      return undefined
    }
  }

  /** Whether the process `pid` is still running. */
  isRunning(pid: number) {
    return isAlive(pid)
  }

  /** What a Host's health check says. */
  async health(origin: string) {
    const res = await fetch(`${origin}/health`)
    return (await res.json()) as { pid: number; version: string }
  }

  /** A Project's folder on the Host, made: `~` is the temporary home. */
  project(path: string) {
    const folder = path.replace(/^~(?=\/|$)/, this.home)
    mkdirSync(folder, { recursive: true })
    return folder
  }

  /** Open a Session on the running Host, as another Client would. */
  async openSession(path: string) {
    const { origin } = this.host!
    const { token } = this.readState<{ token: string }>("pairing.json")!
    const url = `${origin.replace(/^http/, "ws")}/api/host?token=${token}`
    const client = new HostClient(webSocketTransport(url))
    try {
      return await client.open(path)
    } finally {
      await client.close()
    }
  }

  /** The running Host's Fake Runtime, scripted over loopback. */
  get agent() {
    const control = async (
      method: "GET" | "POST",
      path: string,
      body?: unknown
    ) => {
      const record = await this.runningHost()
      if (!record) throw new Error("No Host is running")
      const { port } = this.readState<{ port: number }>(
        `fake-runtime-${record.pid}.json`
      )!
      const res = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      return (await res.json()) as unknown
    }
    return {
      willReply: (parts: ReplyPart[], pause: "none" | "before" | "between") =>
        control("POST", "/will-reply", { parts, pause }),
      waiting: async () =>
        ((await control("GET", "/waiting")) as { waiting: boolean }).waiting,
      letReply: () => control("POST", "/let-reply"),
      /** A Session's Agent calls a tool the Host offered it. */
      callTool: async (sessionId: string, name: string, input: object) =>
        (await control("POST", "/call-tool", { sessionId, name, input })) as {
          text: string
          isError?: boolean
          images?: { mimeType: string; data: string }[]
        },
    }
  }

  /** Quit Desktop, stop every Host this Scenario saw, and clean up. */
  async end() {
    await this.someClient?.close()
    this.site.close()
    await this.quitDesktop().catch(() => {})
    const recorded = this.readState<{ pid: number }>("host.json")
    if (recorded) this.hosts.add(recorded.pid)
    await Promise.all([...this.hosts].map(stop))
    rmSync(this.root, { recursive: true, force: true })
  }
}

/**
 * A part of the scripted Agent's reply (agent-runtime's ReplyPart, as JSON
 * carries it): its text, or a Question it asks.
 */
type ReplyPart = string | { ask: { title: string; kind: "yes_no" } }

/** What a Scenario keeps of the system in Desktop's main process. */
type System = {
  system: { notified: Electron.Notification[]; badge: number; boxes: number }
}
type Front = { front: { inFront: boolean; broughtForward: boolean } }

/** Whether `pid` is a running process. */
function isAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Stop a Host by signal, and wait until it has gone. */
async function stop(pid: number) {
  if (!isAlive(pid)) return
  process.kill(pid, "SIGTERM")
  for (let tries = 0; tries < 60; tries++) {
    if (!isAlive(pid)) return
    await sleep(50)
  }
  if (isAlive(pid)) process.kill(pid, "SIGKILL")
}

let current: World | undefined

/** The World of the Scenario running now, made on its first step. */
export const world = () => (current ??= new World())

export async function endWorld() {
  await current?.end()
  current = undefined
}
