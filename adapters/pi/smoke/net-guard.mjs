// The smoke's network guard, preloaded into the pi child with
// `node --import`. Every socket a Node process opens goes through
// net.Socket#connect (http, https, tls, undici and fetch all do), and every
// name it resolves through dns. The guard lets loopback through, refuses
// everything else before a packet is sent, and writes one JSON line per
// attempt to $WORKBENCH_NET_GUARD_LOG, so the smoke can prove nothing left
// the machine. It is the smoke's, never the Host's.
import { appendFileSync } from "node:fs"
import dgram from "node:dgram"
import dns from "node:dns"
import net from "node:net"

const LOG = process.env.WORKBENCH_NET_GUARD_LOG
/** Which start this is: a sandbox's supervisor has the pid its starter sees. */
const CHILD = Number(process.env.WORKBENCH_NET_GUARD_CHILD)
const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost", "::ffff:127.0.0.1"])

/** @param {object} attempt */
function record(attempt) {
  if (LOG)
    appendFileSync(
      LOG,
      `${JSON.stringify({ pid: process.pid, child: CHILD, ...attempt })}\n`
    )
}

/** Where a connect() call is going, from any of its signatures. */
function targetOf(args) {
  const [first, second] = Array.isArray(args[0]) ? args[0] : args
  if (first && typeof first === "object")
    return first.path !== undefined
      ? { path: String(first.path) }
      : { host: first.host ?? "localhost", port: first.port }
  if (typeof first === "string" && Number.isNaN(Number(first)))
    return { path: first }
  return {
    host: typeof second === "string" ? second : "localhost",
    port: first,
  }
}

const connect = net.Socket.prototype.connect
net.Socket.prototype.connect = function guarded(...args) {
  const target = targetOf(args)
  if (target.path !== undefined || LOOPBACK.has(target.host)) {
    record({ kind: "connect", allowed: true, ...target })
    return connect.apply(this, args)
  }
  record({ kind: "connect", allowed: false, ...target })
  process.nextTick(() =>
    this.destroy(new Error(`net-guard: refused ${target.host}:${target.port}`))
  )
  return this
}

/** @param {Function} lookup */
const guardLookup = (lookup) =>
  function guarded(hostname, ...rest) {
    if (LOOPBACK.has(hostname)) return lookup.call(this, hostname, ...rest)
    record({ kind: "lookup", allowed: false, host: hostname })
    const callback = rest.at(-1)
    const error = Object.assign(new Error(`net-guard: refused ${hostname}`), {
      code: "ENOTFOUND",
    })
    if (typeof callback === "function") process.nextTick(() => callback(error))
    else return Promise.reject(error)
  }
dns.lookup = guardLookup(dns.lookup)
dns.promises.lookup = guardLookup(dns.promises.lookup)

for (const method of ["send", "connect"]) {
  dgram.Socket.prototype[method] = function guarded() {
    record({ kind: `udp-${method}`, allowed: false })
    throw new Error("net-guard: refused UDP")
  }
}

record({ kind: "armed" })
