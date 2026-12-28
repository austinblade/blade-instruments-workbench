import type { RuntimeSessionTools, RuntimeTool } from "./port.ts"

/** Tools offered to each Session's Agent and the seam for invoking one. */
export class FakeTools {
  readonly offered = new Map<string, readonly RuntimeTool[]>()
  private readonly handlers = new Map<string, RuntimeSessionTools["call"]>()

  /** Calls going now, by Session: each aborts when its Run is stopped. */
  private readonly calls = new Map<string, AbortController>()

  keep(id: string, tools?: RuntimeSessionTools) {
    this.offered.set(id, tools?.tools ?? [])
    if (tools) this.handlers.set(id, tools.call)
  }

  /** The Run ended: nothing waits on what its calls answer. */
  stop(id: string) {
    this.calls.get(id)?.abort()
    this.calls.delete(id)
  }

  forget(id: string) {
    this.stop(id)
    this.offered.delete(id)
    this.handlers.delete(id)
  }

  invoke = async (
    id: string,
    name: string,
    input: Readonly<Record<string, unknown>>
  ) => {
    const handler = this.handlers.get(id)
    if (!handler || !this.offered.get(id)?.some((tool) => tool.name === name))
      throw new Error(`Session ${id} does not have tool "${name}"`)
    const going = this.calls.get(id) ?? new AbortController()
    this.calls.set(id, going)
    return handler(id, name, input, going.signal)
  }
}
