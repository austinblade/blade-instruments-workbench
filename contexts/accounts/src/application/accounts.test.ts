import { FakeRuntime } from "@workbench/agent-runtime/fake"
import type { ModelProvider, SignIn } from "@workbench/host-api"
import { expect, test } from "vitest"

import { createAccounts } from "./accounts.ts"

const setup = () => {
  const runtime = new FakeRuntime()
  return { runtime, accounts: createAccounts({ providers: runtime }) }
}

test("an API key signs in, and watchers hear the list before the Sign-in ends", async () => {
  const { accounts } = setup()
  const heard: string[] = []
  accounts.watch((list) => {
    const anthropic = list.find((p) => p.id === "anthropic")
    heard.push(`list:${anthropic?.account?.method}`)
  })
  accounts.signIn(
    "anthropic",
    { method: "api_key", key: "sk-ant-test" },
    (signIn) => heard.push(signIn.step.kind)
  )
  await expect.poll(() => heard).toEqual(["list:api_key", "signed_in"])
})

test("nothing a Sign-in or the list says carries the key", async () => {
  const { accounts } = setup()
  const said: (SignIn | ModelProvider[])[] = []
  accounts.watch((list) => said.push(list))
  const first = accounts.signIn(
    "anthropic",
    { method: "api_key", key: "sk-ant-test" },
    (signIn) => said.push(signIn)
  )
  said.push(first, await accounts.list())
  await expect.poll(() => said.length).toBeGreaterThan(3)
  expect(JSON.stringify(said)).not.toContain("sk-ant-test")
})

test("a browser Sign-in waits on its page, then signs in with a pasted code", async () => {
  const { accounts } = setup()
  const steps: string[] = []
  const { id } = accounts.signIn("anthropic", { method: "browser" }, (s) =>
    steps.push(s.step.kind)
  )
  await expect.poll(() => steps).toEqual(["open_page"])
  accounts.answer(id, "abc#123")
  await expect.poll(() => steps.at(-1)).toBe("signed_in")
  expect(() => accounts.answer(id, "again")).toThrow()
})

test("a cancelled Sign-in ends cancelled, and signs nothing in", async () => {
  const { accounts } = setup()
  const steps: string[] = []
  const { id } = accounts.signIn(
    "github-copilot",
    { method: "device_code" },
    (s) => steps.push(s.step.kind)
  )
  await expect.poll(() => steps).toEqual(["enter_code"])
  accounts.cancel(id)
  await expect.poll(() => steps.at(-1)).toBe("cancelled")
  const list = await accounts.list()
  expect(list.find((p) => p.id === "github-copilot")?.account).toBeNull()
})

test("a Model Provider's missing app reaches the list, and nothing else does", async () => {
  const runtime = new FakeRuntime()
  const accounts = createAccounts({
    providers: {
      ...runtime,
      signIn: runtime.signIn.bind(runtime),
      signOut: runtime.signOut.bind(runtime),
      providers: async () => [
        {
          id: "claude-code",
          name: "Claude Code",
          methods: ["browser"],
          popular: true,
          signedIn: null,
          missingApp: "Claude Code",
          ...{ path: "/usr/local/bin/claude" },
        },
      ],
    },
  })
  expect(await accounts.list()).toEqual([
    {
      id: "claude-code",
      name: "Claude Code",
      methods: ["browser"],
      popular: true,
      account: null,
      missingApp: "Claude Code",
    },
  ])
})
