import type { AgentRuntime } from "@workbench/agent-runtime"
import { FakeRuntime, type ReplyPart } from "@workbench/agent-runtime/fake"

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
        compactionDelay: 6_000,
        reply: cannedReply,
      })
    default:
      throw new Error("WORKBENCH_RUNTIME must be 'fake' or 'pi'")
  }
}

/**
 * The Fake Runtime's reply to any Prompt: thinking, markdown and Tool
 * Calls (a read, a search, an edit and a failed command), so a person can
 * see the Transcript draw them; one that starts "ask" asks a Question
 * first, so they can try answering one; and one that starts "compact"
 * fills the context past its budget mid-Run, so they can see it compact.
 */
function cannedReply(prompt: string): ReplyPart[] {
  const canned: ReplyPart[] = [
    {
      think:
        "No model is behind this Host, so there is nothing to think about.",
    },
    "This Host runs on the **Fake Runtime**, so this is a canned reply: no Agent read your Prompt. Run it on pi with:\n\n```sh\npnpm host\n```\n",
    {
      tool: "read",
      kind: "read",
      target: "README.md",
      output: "The project's README",
    },
    { tool: "grep", kind: "search", target: "export", output: "src/export.ts" },
    {
      tool: "edit",
      kind: "change",
      target: "src/export.ts",
      change: {
        path: "src/export.ts",
        patch:
          '@@ -12,2 +12,3 @@\n const rows = buildRows(entries)\n-writeCsv(rows)\n+if (format === "json") writeJson(rows)\n+else writeCsv(rows)',
      },
    },
    {
      tool: "bash",
      kind: "command",
      target: "pnpm test",
      prints: ["✓ export › writes a header row", "✓ cli › mentions --json"],
      output:
        "✓ export › writes a header row\n✗ cli › rejects --json with --csv",
      failed: true,
      exitCode: 1,
    },
  ]
  if (/^compact\b/i.test(prompt))
    return [
      { context: 344_000, cacheRead: 330_000, cacheWrite: 14_000 },
      "The context is nearly at its budget.",
      { tool: "read", kind: "read", target: "src/cli/output.ts" },
      { context: 401_000, cacheRead: 344_000, cacheWrite: 57_000 },
      { tool: "edit", kind: "change", target: "src/cli/flags.ts" },
      { context: 41_000, cacheRead: 0, cacheWrite: 41_000 },
      "Compacted, and carried on.",
    ]
  if (!/^ask\b/i.test(prompt)) return canned
  return [
    {
      ask: {
        title: "Run rm -rf dist?",
        kind: "choose",
        choices: ["Allow once", "Always allow in this Project", "Block"],
        timeLimit: 60_000,
      },
      then: (answer) => [`You answered: ${answer ?? "nothing"}.`],
    },
  ]
}
