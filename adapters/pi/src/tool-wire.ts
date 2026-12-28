import { fileURLToPath } from "node:url"

import type { RuntimeSessionTools } from "@workbench/agent-runtime"
import type { RpcExtensionUIRequest } from "@earendil-works/pi-coding-agent"

import type { RpcConnection } from "./rpc.ts"
import { REGISTER_TOOLS, TOOL_CALL } from "./tool-extension.ts"

export const toolExtension = fileURLToPath(
  new URL("./tool-extension.ts", import.meta.url)
)

export function extensionsWithTools(
  extensions?: readonly string[],
  tools?: RuntimeSessionTools
) {
  return tools?.tools.length
    ? [...(extensions ?? []), toolExtension]
    : extensions
}

export async function registerTools(
  connection: RpcConnection,
  tools?: RuntimeSessionTools
) {
  if (!tools?.tools.length) return
  const commands = await connection.send({ type: "get_commands" })
  if (
    commands.command !== "get_commands" ||
    !commands.data.commands.some(
      ({ name, source }) => name === REGISTER_TOOLS && source === "extension"
    )
  )
    throw new Error("pi didn't load the Workbench tool extension")
  const result = await connection.send({
    type: "prompt",
    message: `/${REGISTER_TOOLS} ${JSON.stringify(tools.tools)}`,
  })
  if (result.command !== "prompt" || result.data.disposition !== "handled")
    throw new Error("pi didn't register the Workbench's tools")
}

function parseCall(title: string): {
  name: string
  input: Record<string, unknown>
} {
  const call = JSON.parse(title.slice(TOOL_CALL.length)) as {
    name?: unknown
    input?: unknown
  } | null
  if (
    typeof call?.name !== "string" ||
    !call.input ||
    typeof call.input !== "object" ||
    Array.isArray(call.input)
  )
    throw new Error("Invalid Workbench tool call")
  return { name: call.name, input: call.input as Record<string, unknown> }
}

/** The Run is over: nothing waits on what its Tool Calls answer. */
export function giveUpCalls({ calls }: { calls: Set<AbortController> }) {
  for (const call of calls) call.abort()
  calls.clear()
}

export function handleToolRequest(
  request: RpcExtensionUIRequest,
  session: {
    id: string
    connection: RpcConnection
    tools?: RuntimeSessionTools
    /** The Tool Calls its Run waits on, to give up on when it ends. */
    calls: Set<AbortController>
  },
  log: (message: string) => void
): boolean {
  if (request.method !== "input" || !request.title.startsWith(TOOL_CALL))
    return false
  const call = new AbortController()
  session.calls.add(call)
  void (async () => {
    try {
      const { name, input } = parseCall(request.title)
      if (!session.tools?.tools.some((tool) => tool.name === name))
        throw new Error("Tool not offered to this Session")
      return await session.tools.call(session.id, name, input, call.signal)
    } catch (error) {
      return {
        text: error instanceof Error ? error.message : "Workbench tool failed",
        isError: true,
      }
    }
  })()
    .finally(() => session.calls.delete(call))
    .then((result) =>
      session.connection.answer({
        type: "extension_ui_response",
        id: request.id,
        value: JSON.stringify(result),
      })
    )
    .catch((error: unknown) =>
      log(`Could not answer Workbench tool call: ${String(error)}`)
    )
  return true
}
