import { expect, test } from "vitest"

import { SignInState } from "./sign-in.ts"

test("a Sign-in never moves on once it has ended", () => {
  const signIn = new SignInState("s1", "anthropic", "browser")
  signIn.moveTo({ kind: "cancelled" })
  expect(signIn.moveTo({ kind: "signed_in" })).toBeUndefined()
  expect(signIn.current.step).toEqual({ kind: "cancelled" })
})

test("a Sign-in never repeats the key it was started with", () => {
  const signIn = new SignInState("s1", "anthropic", "api_key", "sk-ant-test")
  const failed = signIn.moveTo({
    kind: "failed",
    error: "The key sk-ant-test was refused",
  })
  expect(JSON.stringify(failed)).not.toContain("sk-ant-test")
})
