import assert from "node:assert/strict"

import type { PiRuntime } from "../src/runtime.ts"
import { CLAUDE_CODE } from "../src/claude-code.ts"
import { bounded } from "./waiting.ts"

/**
 * Claude Code (adr/0012, adr/0018): the Session's pi loads the pinned
 * bridge, whose models wait on the token the Host keeps for it. Signing in
 * runs the checks' fake `claude setup-token` on a real terminal: it opens
 * its page, takes a pasted code, and its token is kept. Signing out
 * forgets it.
 */
export async function claudeCode(runtime: PiRuntime, sessionId: string) {
  const claude = async () =>
    (await runtime.providers()).find(({ id }) => id === CLAUDE_CODE.id)
  const offersClaude = async () =>
    (await runtime.models()).some((m) => m.providerId === CLAUDE_CODE.id)
  assert.ok(
    (await runtime.availableProviders(sessionId)).includes(CLAUDE_CODE.id)
  )
  assert.equal((await claude())?.signedIn, null)
  assert.equal(await offersClaude(), false)
  assert.ok(!(await runtime.usableBy(sessionId)).includes(CLAUDE_CODE.id))
  const page = Promise.withResolvers<string>()
  const claudeSignIn = runtime.signIn(
    CLAUDE_CODE.id,
    { method: "browser" },
    (step) => {
      if (step.kind === "open_page") page.resolve(step.url)
    }
  )
  assert.equal(
    await bounded(page.promise),
    "https://claude.example.com/oauth/authorize?fake"
  )
  claudeSignIn.answer("abc#123")
  assert.equal(await bounded(claudeSignIn.finished), "signed_in")
  assert.equal((await claude())?.signedIn, "browser")
  assert.equal(await offersClaude(), true)
  assert.ok((await runtime.usableBy(sessionId)).includes(CLAUDE_CODE.id))
  await bounded(runtime.signOut(CLAUDE_CODE.id))
  assert.equal(await offersClaude(), false)
  assert.equal((await claude())?.signedIn, null)
}
