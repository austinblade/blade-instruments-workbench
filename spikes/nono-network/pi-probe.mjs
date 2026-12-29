// pi's own HTTP stack (its undici EnvHttpProxyAgent), as rpc-entry sets it up.
const { configureHttpDispatcher } = await import(process.env.PI_DISPATCHER)
configureHttpDispatcher()
const go = async (u) => {
  try {
    return (await fetch(u)).status
  } catch (e) {
    return "ERR " + (e.cause?.code ?? e.cause?.message ?? e.message)
  }
}
console.log(
  process.versions.node,
  "allowed",
  await go("https://api.anthropic.com/v1/models"),
  "| denied",
  await go("https://example.com/"),
  "| localhost",
  await go(`http://127.0.0.1:${process.env.LOCAL_PORT}/`)
)
