import * as React from 'react'
import { cn } from '@/lib/utils'

import { ScrollArea } from '@/components/ui/scroll-area'

/**
 * The wide half of a workbench side: the selected view under a title row. It
 * fills the `ResizablePanel` it sits in and draws only the edge facing its
 * rail — the resize handle draws the other. `WorkbenchPanel` renders one.
 */
function SidePanel({
  side = 'left',
  className,
  ...props
}: React.ComponentProps<'aside'> & { side?: 'left' | 'right' }) {
  return (
    <aside
      data-slot="side-panel"
      data-side={side}
      className={cn(
        'flex h-full min-w-0 flex-col bg-sidebar text-sidebar-foreground',
        side === 'left' ? 'border-l' : 'border-r',
        className,
      )}
      {...props}
    />
  )
}

/**
 * The view's title row, with room for icon buttons after the title.
 * `subtitle` follows the title after a dot, in sentence case rather than the
 * title's capitals — a scope or a filter, often a menu trigger that changes it.
 */
function SidePanelHeader({
  title,
  subtitle,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'header'>, 'title'> & {
  title: string
  subtitle?: React.ReactNode
}) {
  return (
    <header
      data-slot="side-panel-header"
      className={cn('flex h-10 shrink-0 items-center gap-1 pr-2 pl-4', className)}
      {...props}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <h2 className="truncate font-pixel text-pixel-label text-muted-foreground uppercase">{title}</h2>
        {subtitle && (
          <>
            <span aria-hidden className="text-small text-muted-foreground">
              ·
            </span>
            <div data-slot="side-panel-subtitle" className="flex min-w-0 items-center text-small text-muted-foreground">
              {subtitle}
            </div>
          </>
        )}
      </div>
      {children}
    </header>
  )
}

/** The view's body. Scrolls, and takes the height the header leaves. */
function SidePanelContent({ className, children, ...props }: React.ComponentProps<typeof ScrollArea>) {
  return (
    <ScrollArea data-slot="side-panel-content" className={cn('min-h-0 flex-1', className)} {...props}>
      {children}
    </ScrollArea>
  )
}

export { SidePanel, SidePanelContent, SidePanelHeader }
