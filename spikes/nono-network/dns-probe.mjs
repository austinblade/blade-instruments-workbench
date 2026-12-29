// With DNS denied in the sandbox: what still works through the proxy.
import dns from "node:dns/promises"
const { configureHttpDispatcher } = await import(process.env.PI_DISPATCHER)
const go = async (u) => {
  try {
    return (await fetch(u)).status
  } catch (e) {
    return "ERR " + (e.cause?.code ?? e.cause?.message ?? e.message)
  }
}
const look = async (n) => {
  try {
    return (await dns.lookup(n)).address
  } catch (e) {
    return "ERR " + e.code
  }
}
const out = {
  "lookup example.com": await look("example.com"),
  "lookup localhost": await look("localhost"),
  "node fetch allowed": await go("https://api.anthropic.com/v1/models"),
  "node fetch localhost by name": await go(
    `http://localhost:${process.env.LOCAL_PORT}/`
  ),
}
configureHttpDispatcher()
Object.assign(out, {
  "pi allowed": await go("https://api.anthropic.com/v1/models"),
  "pi denied": await go("https://example.com/"),
  "pi 127.0.0.1": await go(`http://127.0.0.1:${process.env.LOCAL_PORT}/`),
  "pi localhost by name": await go(
    `http://localhost:${process.env.LOCAL_PORT}/`
  ),
})
console.log(JSON.stringify(out, null, 1))
