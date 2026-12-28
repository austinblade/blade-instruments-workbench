import type { WebContents } from "electron"

/** A command's or message's parameters, as the protocol sends them. */
type Params = Record<string, unknown>

/** A frame of a Page, and the DevTools session its document is reached by. */
export type Frame = {
  id: string
  /** Undefined for the Page's own process. */
  session?: string
  /** The origin of its document. */
  site: string
  /** The frame it is in, unless it is the Page's own. */
  parent?: Frame
}

type FrameTree = {
  frame: { id: string; securityOrigin: string }
  childFrames?: FrameTree[]
}

type Child = { frameId: string; parent?: string }

const WORLD = "workbench"
const DOMAINS = ["DOM", "Page", "Accessibility", "Overlay"]

/**
 * A Page through Chromium's DevTools protocol: its frames, in whichever
 * process, and functions run on its elements in a world of our own, which
 * the Page's scripts can't see or change.
 */
export class DevTools {
  private readonly contents: WebContents
  /** The frames in processes of their own, by DevTools session. */
  private readonly children = new Map<string, Child>()
  private attaching: Promise<void> | undefined
  /** Hears each message: a dialog, a file chooser, a frame of screencast. */
  heard: (method: string, params: Params, session?: string) => void = () => {}

  constructor(contents: WebContents) {
    this.contents = contents
    contents.debugger.on("detach", () => {
      this.attaching = undefined
      this.children.clear()
    })
    contents.debugger.on("message", (_event, method, params, session) => {
      this.message(method, params as Params, session || undefined)
    })
  }

  send<T = Params>(method: string, params: Params = {}, session?: string) {
    return this.contents.debugger.sendCommand(
      method,
      params,
      session
    ) as Promise<T>
  }

  /** Ready to use: attached, following every frame. */
  attach() {
    return (this.attaching ??= (async () => {
      if (!this.contents.debugger.isAttached())
        this.contents.debugger.attach("1.3")
      await this.follow()
    })().catch((failed) => {
      this.attaching = undefined
      throw failed
    }))
  }

  private async follow(session?: string) {
    await this.send(
      "Target.setAutoAttach",
      { autoAttach: true, waitForDebuggerOnStart: false, flatten: true },
      session
    )
    for (const domain of DOMAINS)
      await this.send(`${domain}.enable`, {}, session)
  }

  private message(method: string, params: Params, session?: string) {
    if (method === "Target.attachedToTarget") {
      const { sessionId, targetInfo } = params as {
        sessionId: string
        targetInfo: { type: string; targetId: string }
      }
      if (targetInfo.type !== "iframe") return
      const child = { frameId: targetInfo.targetId, parent: session }
      this.children.set(sessionId, child)
      // It may be gone already: then it says so, and is forgotten.
      this.follow(sessionId).catch(() => {})
    } else if (method === "Target.detachedFromTarget")
      this.children.delete(params.sessionId as string)
    this.heard(method, params, session)
  }

  /** Every DevTools session: the Page's own, and each other process's. */
  get sessions(): (string | undefined)[] {
    return [undefined, ...this.children.keys()]
  }

  /** Every frame with a document, the Page's own first. */
  async frames(): Promise<Frame[]> {
    const all: Frame[] = []
    const walk = (
      { frame, childFrames = [] }: FrameTree,
      session?: string,
      parent?: Frame
    ) => {
      // about:blank and srcdoc are their parent's.
      const own = /^https?:/.test(frame.securityOrigin)
      const site = own ? frame.securityOrigin : (parent?.site ?? "")
      const here: Frame = { id: frame.id, session, site, parent }
      all.push(here)
      for (const child of childFrames) walk(child, session, here)
    }
    await walkRoot(this, undefined, (tree) => walk(tree))
    // A frame's process is attached to after its parent's.
    for (const [session, { frameId, parent }] of this.children)
      await walkRoot(this, session, async (tree) => {
        const owner = await this.ownerOf(frameId, parent)
        const within = all.find(
          (f) => f.session === parent && f.id === owner?.frameId
        )
        walk(tree, session, within ?? all[0])
      })
    return all
  }

  /** The element, in its parent's session, that frame `frameId` is drawn in. */
  private async ownerOf(frameId: string, session?: string) {
    const { backendNodeId } = await this.send<{ backendNodeId: number }>(
      "DOM.getFrameOwner",
      { frameId },
      session
    )
    return {
      backendNodeId,
      frameId: await this.frameOf(backendNodeId, session),
    }
  }

  /** The frame whose document the element `node` is in. */
  private async frameOf(node: number, session?: string) {
    const { object } = await this.send<{ object: { objectId: string } }>(
      "DOM.resolveNode",
      { backendNodeId: node },
      session
    )
    const { result } = await this.send<{ result: { objectId?: string } }>(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration:
          "function () { return this.ownerDocument.documentElement }",
      },
      session
    )
    const { node: root } = await this.send<{ node: { frameId?: string } }>(
      "DOM.describeNode",
      { objectId: result.objectId },
      session
    )
    return root.frameId
  }

  /** The element a frame is drawn in, in its parent's document. */
  async frameElement(frame: Frame) {
    const { backendNodeId } = await this.send<{ backendNodeId: number }>(
      "DOM.getFrameOwner",
      { frameId: frame.id },
      frame.parent?.session
    )
    return backendNodeId
  }

  private async world({ id, session }: Frame) {
    const { executionContextId } = await this.send<{
      executionContextId: number
    }>("Page.createIsolatedWorld", { frameId: id, worldName: WORLD }, session)
    return executionContextId
  }

  /** What `expression` is in a frame. */
  async evaluate<T>(frame: Frame, expression: string): Promise<T> {
    const { result } = await this.send<{ result: { value: T } }>(
      "Runtime.evaluate",
      { expression, contextId: await this.world(frame), returnByValue: true },
      frame.session
    )
    return result.value
  }

  /** Call `fn` on the element `node`, as `this`. It must stand alone. */
  async onElement<T, A extends unknown[]>(
    frame: Frame,
    node: number,
    fn: (this: Element, ...args: A) => T,
    ...args: A
  ): Promise<T> {
    const { object } = await this.send<{ object: { objectId: string } }>(
      "DOM.resolveNode",
      { backendNodeId: node, executionContextId: await this.world(frame) },
      frame.session
    )
    const { result, exceptionDetails } = await this.send<{
      result: { value: T }
      exceptionDetails?: { text: string }
    }>(
      "Runtime.callFunctionOn",
      {
        objectId: object.objectId,
        functionDeclaration: fn.toString(),
        arguments: args.map((value) => ({ value })),
        returnByValue: true,
        awaitPromise: true,
      },
      frame.session
    )
    if (exceptionDetails) throw new Error(exceptionDetails.text)
    return result.value
  }
}

/** A session's frame tree, if it is still there: a frame can go any time. */
async function walkRoot(
  devtools: DevTools,
  session: string | undefined,
  walk: (tree: FrameTree) => unknown
) {
  try {
    const { frameTree } = await devtools.send<{ frameTree: FrameTree }>(
      "Page.getFrameTree",
      {},
      session
    )
    await walk(frameTree)
  } catch (failed) {
    if (!session) throw failed
  }
}
