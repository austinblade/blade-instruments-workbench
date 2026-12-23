import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { desktop } from "@/lib/desktop"
import { CopyButton } from "@/modules/conversation/copy"

/*
 * What the Skills and Agents sections of Settings share: a group under a
 * pixel heading, and the Host's folder they keep their files in, to copy
 * or, in Desktop, show in the Finder.
 */

export const Code = ({ children }: { children: ReactNode }) => (
  <code className="font-mono text-small">{children}</code>
)

export function Group({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3
        id={id}
        className="font-pixel text-pixel-label text-muted-foreground uppercase"
      >
        {title}
      </h3>
      {children}
    </section>
  )
}

/** The Host's `name` folder, at `folder`: copied, or shown in the Finder. */
export function HostFolder({ folder, name }: { folder: string; name: string }) {
  const bridge = desktop()
  return (
    <div
      {...{ [`data-${name}-folder`]: "" }}
      className="flex items-center gap-2 border border-rule bg-paper-well py-2 pr-2 pl-3"
    >
      {/* Right to left, so a long path loses its start, not its end. */}
      <code
        dir="rtl"
        className="min-w-0 flex-1 truncate text-left font-mono text-small"
      >
        <bdi>{folder}</bdi>
      </code>
      <CopyButton text={folder} label={`${name} folder`} />
      {bridge && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void bridge.showFolder(folder)}
        >
          Show in Finder
        </Button>
      )}
    </div>
  )
}
