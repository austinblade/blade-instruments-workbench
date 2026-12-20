import type { AgentRuntime } from "@workbench/agent-runtime"
import { FakeRuntime } from "@workbench/agent-runtime/fake"

export type HostRuntime = AgentRuntime & { close?(): Promise<unknown> }

/**
 * Choose the Host's Adapter without changing the port the contexts see:
 * pi, unless `WORKBENCH_RUNTIME=fake` asks for canned replies.
 */
export async function runtimeFrom(
  stateDir: string,
  choice = process.env.WORKBENCH_RUNTIME
): Promise<HostRuntime> {
  switch (choice) {
    case undefined:
    case "pi": {
      const [{ createPiRuntime }, { createProcessRunner }] = await Promise.all([
        import("@workbench/pi"),
        import("@workbench/processes-node"),
      ])
      return createPiRuntime({ stateDir, runner: createProcessRunner() })
    }
    case "fake":
      return new FakeRuntime({
        wordDelay: 40,
        reply: () => [
          "This Host runs on the Fake Runtime, so this is a canned reply: no Agent read your Prompt.",
          {
            tool: "read",
            target: "README.md",
            output: "# The project's README",
          },
        ],
      })
    default:
      throw new Error("WORKBENCH_RUNTIME must be 'fake' or 'pi'")
  }
}
