import type { RuntimeSessionTools, RuntimeTool } from "./port.ts"

/** Tools offered to each Session's Agent and the seam for invoking one. */
export class FakeTools {
  readonly offered = new Map<string, readonly RuntimeTool[]>()
  private readonly handlers = new Map<string, RuntimeSessionTools["call"]>()

  keep(id: string, tools?: RuntimeSessionTools) {
    this.offered.set(id, tools?.tools ?? [])
    if (tools) this.handlers.set(id, tools.call)
  }

  forget(id: string) {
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
    return handler(id, name, input)
  }
}
