import type {
  AgentToolCall,
  AgentToolResult,
  ExtensionHostContext,
  ExtensionHostPart,
} from "@workbench/extension-api"
import type { BrowserAsk, BrowserReading } from "@workbench/host-api"

import { isLoopback, siteName } from "./address.ts"
import { allowedSites } from "./allowed.ts"
import { originOf, pageText } from "./describe.ts"
import {
  ACT,
  BROWSER_VIEW_ID,
  browserManifest,
  DOING,
  NAVIGATE,
  READ,
  WAIT,
} from "./manifest.ts"
import { act, doing, navigation, Refusal, waiting, wants } from "./tools.ts"

export const ALLOW = "Allow for this Session"
export const DONT = "Don't allow"

/** A Tool Call as it goes: the call, the Host, and its Run's signal. */
type Going = {
  call: AgentToolCall
  host: ExtensionHostContext
  signal: AbortSignal
}

/**
 * The Browser's Host Part (adr/0015): it checks what the Agent asks, asks
 * the person before the Agent acts on a site that isn't this machine's, and
 * passes it on to the Session's Page in Desktop.
 */
export function createBrowserHost(): ExtensionHostPart {
  const allowed = allowedSites()
  /** Each Session's Page as its Agent last read it. */
  const readings = new Map<string, BrowserReading>()
  /** What each Session's Agent is doing on its Page now. */
  const now = new Map<string, string>()

  const say = ({ call, host }: Going, text: string) => {
    now.set(call.sessionId, text)
    host.emit(call.sessionId, DOING, { text })
  }

  const browse = async ({ call, host, signal }: Going, ask: BrowserAsk) => {
    const reading = await host.browse(call.sessionId, ask, signal)
    readings.set(call.sessionId, reading)
    return reading
  }

  /** Only once the person lets it: on this machine's own sites, always. */
  const mayActOn = async (going: Going, site: string, what: string) => {
    const { call, host, signal } = going
    const { dataDir, sessionId } = call
    if (isLoopback(site) || allowed.has(dataDir, sessionId, site)) return
    say(going, "Waiting for you")
    const name = siteName(site)
    const answer = await host.ask(
      sessionId,
      {
        title: `Let the Agent act on ${name}?`,
        detail: `It wants to ${what}. It can use whatever you're signed in to there.`,
        choices: [ALLOW, DONT],
      },
      signal
    )
    if (answer !== ALLOW)
      throw new Refusal(
        `The person didn't allow acting on ${name}, so nothing was done. Don't try again unless they ask.`
      )
    allowed.allow(dataDir, sessionId, site)
  }

  const acting = async (going: Going) => {
    const { input, sessionId } = going.call
    const wanted = act(input)
    const page = readings.get(sessionId)
    const control =
      wanted.action === "scroll"
        ? undefined
        : page?.controls.find((c) => c.number === wanted.control)
    if (!page || (wanted.action !== "scroll" && !control))
      throw new Refusal(
        "There is no control with that number. Read the page with browser_read first."
      )
    // A control in another site's frame acts on that site, not the page's.
    const site = control?.site ?? originOf(page.url)
    await mayActOn(going, site, wants(wanted, control))
    say(going, doing(wanted, control))
    const acceptDialogs = input.accept_dialogs === true
    return browse(going, { kind: "act", act: wanted, site, acceptDialogs })
  }

  const reading = async (going: Going) => {
    const { input, sessionId } = going.call
    say(going, "Reading the page")
    const screenshot =
      input.screenshot !== false && (await going.host.seesImages(sessionId))
    return browse(going, { kind: "read", screenshot })
  }

  const run = async (going: Going) => {
    const { toolName, input, sessionId } = going.call
    switch (toolName) {
      case NAVIGATE: {
        const ask = navigation(input)
        say(
          going,
          ask.kind === "open" ? `Opening ${ask.url}` : "Moving to another page"
        )
        going.host.openView(sessionId, BROWSER_VIEW_ID)
        return browse(going, ask)
      }
      case READ:
        return reading(going)
      case ACT:
        return acting(going)
      case WAIT:
        say(going, "Waiting for the page")
        return browse(going, waiting(input))
      default:
        throw new Refusal("Unknown Browser tool.")
    }
  }

  return {
    manifest: browserManifest,
    async callTool(call, host, signal): Promise<AgentToolResult> {
      try {
        const page = await run({ call, host, signal })
        const { screenshot } = page
        return {
          text: pageText(page),
          ...(screenshot ? { images: [screenshot] } : {}),
          details: { url: page.url, title: page.title },
        }
      } catch (error) {
        return { text: (error as Error).message, isError: true }
      } finally {
        now.delete(call.sessionId)
        host.emit(call.sessionId, DOING, {})
      }
    },
    async handleRequest(action, _payload, { sessionId }) {
      if (action !== DOING) throw new Error("Unknown Browser action.")
      return { text: now.get(sessionId) }
    },
    closeSession(sessionId) {
      readings.delete(sessionId)
      now.delete(sessionId)
      allowed.forget(sessionId)
    },
  }
}
