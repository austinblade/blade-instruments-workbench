// node:https, not fetch: does the env proxy reach it too?
import https from "node:https"
const get = (u) =>
  new Promise((ok) =>
    https
      .get(u, (r) => {
        r.resume()
        ok(r.statusCode)
      })
      .on("error", (e) => ok("ERR " + e.code))
  )
console.log(
  "https allowed",
  await get("https://api.anthropic.com/v1/models"),
  "| https denied",
  await get("https://example.com/")
)
