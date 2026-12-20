import assert from "node:assert/strict"

// How long the smoke waits on the real pi before it calls a step failed.

/** `promise`, or a failure once pi has taken ten seconds. */
export async function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Timed out waiting for pi")),
          10_000
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** Once `check` holds, or a failure after five seconds. */
export async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 5_000
  while (!(await check())) {
    assert.ok(Date.now() < deadline, "Timed out waiting for pi")
    await new Promise((done) => setTimeout(done, 10))
  }
}
