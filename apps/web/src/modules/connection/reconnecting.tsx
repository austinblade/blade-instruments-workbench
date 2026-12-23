import { useLinkStatus } from "./host"

/**
 * Said at the top of the Document while the Host can't be reached. The
 * Sessions run on there, and the Workbench catches up when it's back.
 */
export function Reconnecting() {
  const status = useLinkStatus()
  if (status !== "lost") return null
  return (
    <div
      role="status"
      data-link="lost"
      className="shrink-0 border-b border-straw px-4 py-2 text-small text-straw"
    >
      Can’t reach the Host. Reconnecting… Sessions keep running if the Host is
      still up.
    </div>
  )
}
