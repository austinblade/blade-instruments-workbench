import { Link, Outlet, createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { bridge } from "../bridge"
import { useConnection } from "../connection"

export const Route = createFileRoute("/_app")({ component: App })

function App() {
  const c = useConnection()
  const b = bridge()
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <main>
      <nav style={{ display: "flex", gap: 12 }}>
        <Link to="/" data-testid="nav-home">home</Link>
        <Link to="/sessions/$id" params={{ id: "abc" }} data-testid="nav-abc">session abc</Link>
        <Link to="/sessions/$id" params={{ id: "xyz" }} data-testid="nav-xyz">session xyz</Link>
      </nav>
      <p data-testid="status">
        status: <b>{c.status}</b> · epoch {c.epoch ?? "-"} · seq <b data-testid="seq">{c.lastSeq}</b> ·
        tick {c.lastTick?.at ?? "-"} · opens {c.opens} · replayed {c.replayed} · resets {c.resets} · gaps {c.gaps}
      </p>
      <p data-testid="bridge">
        {b ? (
          <>
            desktop bridge v{b.version}{" "}
            <button onClick={async () => setPicked(await b.pickDirectory())}>pick directory</button>{" "}
            <button onClick={() => b.notify(`seq ${c.lastSeq}`)}>notify</button> {picked}
          </>
        ) : (
          "no desktop bridge"
        )}
      </p>
      <Outlet />
      <pre style={{ fontSize: 11, color: "#666" }}>{c.log.join("\n")}</pre>
    </main>
  )
}
