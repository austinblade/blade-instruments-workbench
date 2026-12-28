import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { SignInStep } from "@workbench/agent-runtime"
import type { ProcessExit, ProcessStart } from "@workbench/sandbox"
import { afterEach, expect, test, vi } from "vitest"

import { createPiAuth } from "./auth.ts"

const homes: string[] = []
afterEach(() => {
  for (const home of homes.splice(0))
    rmSync(home, { recursive: true, force: true })
})

function setup() {
  const home = mkdtempSync(join(tmpdir(), "workbench-auth-"))
  homes.push(home)
  const agentDir = join(home, "agent")
  const exited = Promise.withResolvers<ProcessExit>()
  const listeners = new Set<(chunk: Uint8Array) => void>()
  const writes = vi.fn<(line: string) => void>()
  const stop = vi.fn(async () => {
    const exit = { code: 0, signal: null }
    exited.resolve(exit)
    return exit
  })
  const start = vi.fn((_start: ProcessStart) => ({
    pid: 1,
    write: writes,
    onStdout: (listener: (chunk: Uint8Array) => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    onStderr: () => () => {},
    exited: exited.promise,
    stop,
  }))
  const refreshSessions = vi.fn()
  const auth = createPiAuth({
    runner: { start },
    agentDir,
    environment: {
      HOME: home,
      ANTHROPIC_API_KEY: "host-only",
      NODE_OPTIONS: "host-only",
    },
    refreshSessions,
  })
  const emit = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? Buffer.from(data) : data
    for (const listen of listeners) listen(bytes)
  }
  const send = (record: object) => emit(`${JSON.stringify(record)}\n`)
  const started = async () => {
    await Promise.resolve()
    expect(start).toHaveBeenCalledOnce()
  }
  return {
    auth,
    agentDir,
    start,
    writes,
    stop,
    refreshSessions,
    emit,
    send,
    started,
  }
}

test("lists Accounts from a short-lived child with a private, allowlisted environment", async () => {
  const {
    auth,
    agentDir,
    start,
    writes,
    stop,
    refreshSessions,
    emit,
    started,
  } = setup()
  const listing = auth.providers()
  await started()
  expect(start.mock.calls[0]?.[0]).toMatchObject({
    purpose: "sign-in",
    cwd: agentDir,
    env: {
      HOME: join(agentDir, "auth-home"),
      PI_CODING_AGENT_DIR: agentDir,
      PI_OFFLINE: "1",
    },
  })
  expect(JSON.stringify(start.mock.calls)).not.toContain("host-only")
  expect(writes).toHaveBeenCalledWith('{"type":"providers"}\n')
  const item = {
    id: "é",
    name: "Élan",
    methods: ["api_key"],
    popular: false,
    signedIn: null,
  }
  const wire = Buffer.from(
    `${JSON.stringify({ type: "success", providers: [item] })}\r\n`
  )
  const split = wire.indexOf(Buffer.from("É")) + 1
  emit(wire.subarray(0, split))
  emit(wire.subarray(split))
  await expect(listing).resolves.toEqual([item])
  expect(stop).toHaveBeenCalledOnce()
  expect(refreshSessions).not.toHaveBeenCalled()
})

test("handles a browser prompt and its withdrawal without echoing the answer", async () => {
  const { auth, writes, send, started, refreshSessions } = setup()
  const steps: SignInStep[] = []
  const attempt = auth.signIn("anthropic", { method: "browser" }, (step) =>
    steps.push(step)
  )
  await started()
  const open = {
    kind: "open_page",
    url: "https://example.test/login",
    pasteCode: true,
  }
  send({ type: "manual", id: 1 })
  send({ type: "step", step: open })
  attempt.answer("fake-code")
  expect(writes).toHaveBeenLastCalledWith(
    '{"type":"answer","id":1,"value":"fake-code"}\n'
  )
  send({ type: "manual", id: 2 })
  send({ type: "manual", id: null })
  attempt.answer("late-code")
  expect(writes).toHaveBeenCalledTimes(2)
  send({ type: "success" })
  await expect(attempt.finished).resolves.toBe("signed_in")
  expect(steps).toEqual([open])
  expect(refreshSessions).toHaveBeenCalledOnce()
})

test("cancels by closing the child and never refreshes a cancelled sign-in", async () => {
  const { auth, stop, started, refreshSessions } = setup()
  const attempt = auth.signIn(
    "github-copilot",
    { method: "device_code" },
    vi.fn()
  )
  await started()
  attempt.cancel()
  attempt.cancel()
  await expect(attempt.finished).resolves.toBe("cancelled")
  expect(stop).toHaveBeenCalledOnce()
  expect(refreshSessions).not.toHaveBeenCalled()
})

test("does not expose synchronous or child errors that might contain credentials", async () => {
  const { auth, start, send, started, refreshSessions } = setup()
  start.mockImplementationOnce(() => {
    throw new Error("fake-key")
  })
  const failedStart = auth.signIn(
    "anthropic",
    { method: "api_key", key: "fake-key" },
    vi.fn()
  )
  await expect(failedStart.finished).rejects.toThrow(/^Could not sign in\.$/)
  start.mockClear()
  const failedLogin = auth.signIn(
    "anthropic",
    { method: "api_key", key: "fake-key" },
    vi.fn()
  )
  await started()
  send({ type: "failure", error: "provider echoed fake-key" })
  await expect(failedLogin.finished).rejects.toThrow(/^Could not sign in\.$/)
  expect(refreshSessions).not.toHaveBeenCalled()
})

test("sign-out waits for the refresh callback", async () => {
  const { auth, send, started, refreshSessions } = setup()
  const refresh = Promise.withResolvers<void>()
  refreshSessions.mockReturnValue(refresh.promise)
  const complete = vi.fn()
  const signOut = auth.signOut("anthropic").then(complete)
  await started()
  send({ type: "success" })
  await vi.waitFor(() => expect(refreshSessions).toHaveBeenCalledOnce())
  expect(complete).not.toHaveBeenCalled()
  refresh.resolve()
  await signOut
  expect(complete).toHaveBeenCalledOnce()
})

test("closing the Accounts bridge stops its active child", async () => {
  const { auth, started, stop } = setup()
  const attempt = auth.signIn("anthropic", { method: "browser" }, vi.fn())
  await started()
  await auth.close()
  await expect(attempt.finished).resolves.toBe("cancelled")
  expect(stop).toHaveBeenCalledOnce()
  await expect(auth.providers()).rejects.toThrow(
    /^Could not list model providers\.$/
  )
})

test("does not start competing mutations of the same Account", async () => {
  const { auth, started, start } = setup()
  const attempt = auth.signIn("anthropic", { method: "browser" }, vi.fn())
  await started()
  await expect(auth.signOut("anthropic")).rejects.toThrow(
    /^Could not sign out\.$/
  )
  expect(start).toHaveBeenCalledOnce()
  attempt.cancel()
  await expect(attempt.finished).resolves.toBe("cancelled")
})
