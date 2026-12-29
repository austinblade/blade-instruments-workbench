// What a child reaches: run under nono with and without --allow-domain.
import net from "node:net"
import dns from "node:dns/promises"
import { execFileSync } from "node:child_process"
const t = (p) =>
  Promise.race([
    p,
    new Promise((_, j) => setTimeout(() => j(new Error("timeout")), 6000)),
  ])
const out = {}
const r = async (name, f) => {
  try {
    out[name] = "ok " + String(await t(f())).slice(0, 60)
  } catch (e) {
    out[name] =
      "ERR " + (e.cause?.code ?? e.code ?? e.message).toString().slice(0, 90)
  }
}
await r(
  "fetch allowed",
  async () => (await fetch("https://api.anthropic.com/v1/models")).status
)
await r(
  "fetch denied",
  async () => (await fetch("https://example.com/")).status
)
await r(
  "fetch http denied",
  async () => (await fetch("http://example.com/")).status
)
await r("dns lookup", async () => (await dns.lookup("example.com")).address)
await r(
  "direct tcp 443",
  () =>
    new Promise((ok, no) => {
      const s = net.connect(443, "93.184.215.14", () => {
        s.destroy()
        ok("connected")
      })
      s.on("error", no)
    })
)
await r(
  "direct tcp 1.1.1.1:53",
  () =>
    new Promise((ok, no) => {
      const s = net.connect(53, "1.1.1.1", () => {
        s.destroy()
        ok("connected")
      })
      s.on("error", no)
    })
)
await r(
  "localhost port",
  () =>
    new Promise((ok, no) => {
      const s = net.connect(Number(process.env.LOCAL_PORT), "127.0.0.1", () => {
        s.destroy()
        ok("connected")
      })
      s.on("error", no)
    })
)
await r(
  "fetch localhost",
  async () =>
    (await fetch(`http://localhost:${process.env.LOCAL_PORT}/`)).status
)
await r("curl allowed", async () =>
  execFileSync(
    "curl",
    [
      "-sS",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "https://api.anthropic.com/v1/models",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  )
)
await r("curl denied", async () =>
  execFileSync(
    "curl",
    ["-sS", "-o", "/dev/null", "-w", "%{http_code}", "https://example.com/"],
    { stdio: ["ignore", "pipe", "pipe"] }
  )
)
await r("curl --noproxy", async () =>
  execFileSync(
    "curl",
    [
      "-sS",
      "--noproxy",
      "*",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "https://example.com/",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  )
)
console.log(JSON.stringify(out, null, 1))
