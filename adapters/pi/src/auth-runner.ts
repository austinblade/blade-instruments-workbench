import { isAbsolute, join } from "node:path"
import { Writable } from "node:stream"

import { serveAuth } from "./auth-sdk.ts"
import { authFrame, type AuthOutput } from "./auth-wire.ts"

// Auth has no tap or diagnostics channel. Only our projected records can
// write stdout, including during SDK import. A provider's incidental logs
// and fallback exception printer must not write credentials to a pipe.
const write = process.stdout.write.bind(process.stdout)
const sink = new Writable({ write: (_chunk, _encoding, done) => done() })
process.stdout.write = sink.write.bind(sink)
process.stderr.write = sink.write.bind(sink)
process.stdout.on("error", () => {})
process.setUncaughtExceptionCaptureCallback(() => process.exit(1))

const out = (message: AuthOutput) => void write(authFrame(message))

async function main() {
  const dir = process.env.PI_CODING_AGENT_DIR
  if (!dir || !isAbsolute(dir) || process.env.PI_OFFLINE !== "1")
    throw new Error()
  const { ModelRuntime, CredentialSynchronizationError } =
    await import("@earendil-works/pi-coding-agent")
  const sdk = await ModelRuntime.create({
    authPath: join(dir, "auth.json"),
    modelsPath: join(dir, "models.json"),
    modelsStorePath: join(dir, "models-store.json"),
    allowModelNetwork: false,
    refreshOnCreate: false,
  })
  // The SDK can commit the Credential and then fail to refresh its own
  // snapshot (e.g. if EOF raced the write). This disposable child doesn't
  // need the snapshot; the caller still needs to refresh the real Sessions.
  const committed = async (mutate: () => Promise<unknown>) => {
    try {
      await mutate()
    } catch (error) {
      if (!(error instanceof CredentialSynchronizationError)) throw error
    }
  }
  await serveAuth(
    {
      getProviders: () => sdk.getProviders(),
      getAvailable: () => sdk.getAvailable(),
      getModels: (provider) => sdk.getModels(provider),
      listCredentials: () => sdk.listCredentials(),
      settleCredentialWrites: () => sdk.settleCredentialWrites(),
      login: (...args) => committed(() => sdk.login(...args)),
      logout: (...args) => committed(() => sdk.logout(...args)),
    },
    dir,
    process.stdin,
    out
  )
}

try {
  await main()
} catch {
  out({ type: "failure" })
  process.exitCode = 1
}
