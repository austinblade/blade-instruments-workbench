import { signInEnded } from "@workbench/host-api"
import { expect } from "vitest"
import WebSocket from "ws"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for Signing in to model providers, at the `@host` Seam: the
 * composed Host's Accounts as its Clients meet them, over the Fake
 * Runtime's Model Providers.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** A Model Provider's id, from the name a person knows it by. */
async function providerNamed(name: string) {
  const providers = await (await world().mine()).listProviders()
  const provider = providers.find((p) => p.name === name)
  if (!provider) throw new Error(`The Host has no Model Provider "${name}"`)
  return provider
}

/** Sign in from my window with an API key, and wait for it to end. */
async function signInWithKey(name: string, key: string) {
  const w = world()
  // What the Session's Conversation was, to tell later that it is unchanged.
  if (w.sessionId) w.logBeforeSignIn = await w.eventLog()
  const mine = await w.mine()
  const { id } = await providerNamed(name)
  const signInId = await mine.signIn(id, { method: "api_key", key })
  await poll(() => {
    const signIn = mine.signIns[signInId]
    return signIn && signInEnded(signIn)
  }).toBe(true)
  expect(mine.signIns[signInId]?.step).toEqual({ kind: "signed_in" })
}

/**
 * Everything a new Client receives, as it crossed the wire: from connecting
 * until the Host has answered its read of the accounts.
 */
async function readAccountsRaw(apiUrl: string) {
  const socket = new WebSocket(apiUrl)
  const received: string[] = []
  await new Promise<void>((answered, failed) => {
    socket.on("message", (data: Buffer) => {
      const text = data.toString("utf8")
      received.push(text)
      if (received.length === 1)
        socket.send(
          JSON.stringify({ id: 1, command: { type: "list_providers" } })
        )
      const message = JSON.parse(text) as { type: string; id?: number }
      if (message.type === "reply" && message.id === 1) answered()
    })
    socket.on("error", failed)
  })
  socket.close()
  return received
}

export const accountSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("no model provider is signed in", async () => {
    const { runtime } = world()
    for (const provider of await runtime.providers())
      if (provider.signedIn) await runtime.signOut(provider.id)
  })

  step("a waiting Session in {string}", async (path: string) => {
    const w = world()
    w.project(path)
    w.sessionId = await (await w.mine()).open(path)
    expect((await w.listed())?.status).toBe("idle")
  })

  step("I am signed in to {string} with the API key {string}", signInWithKey)

  // ---- When ----------------------------------------------------------------

  step("I sign in to {string} with the API key {string}", signInWithKey)

  step("a Client reads the Host's accounts", async () => {
    const w = world()
    w.received = await readAccountsRaw((await w.started()).apiUrl)
  })

  // ---- Then ----------------------------------------------------------------

  step("the Host is signed in to {string}", async (name: string) => {
    // As another Client reads it, not the one that signed in.
    const providers = await (await world().connect()).listProviders()
    expect(providers.find((p) => p.name === name)?.account).not.toBeNull()
  })

  step("the Session's Agent can use {string}", async (name: string) => {
    const w = world()
    const { id } = await providerNamed(name)
    await poll(() => w.runtime.usableBy(w.session())).toContain(id)
  })

  step("the Session's Conversation is unchanged", async () => {
    const w = world()
    expect(w.logBeforeSignIn).toBeDefined()
    expect(await w.eventLog()).toEqual(w.logBeforeSignIn)
  })

  step("nothing it receives contains {string}", (secret: string) => {
    const { received } = world()
    // It did read the accounts, and the Account is there.
    const providers = received
      .map((text) => JSON.parse(text) as { type: string; result?: unknown })
      .find((m) => m.type === "reply")?.result
    expect(JSON.stringify(providers)).toContain(
      '"account":{"method":"api_key"}'
    )
    expect(received.join("\n")).not.toContain(secret)
  })
}
