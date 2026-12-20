'use client'

import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import * as ResizablePrimitive from 'react-resizable-panels'

// Split panes. A group is either a framed region on the page or a bare split
// of one that is already framed; the handle is the 1px rule between panes.
// Docs: ui.bladeinstruments.com/components/resizable
const resizablePanelGroupVariants = cva('flex h-full w-full', {
  variants: {
    variant: {
      default: '',
      outline: 'overflow-hidden border',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
})

function ResizablePanelGroup({
  className,
  variant = 'default',
  ...props
}: ResizablePrimitive.GroupProps & VariantProps<typeof resizablePanelGroupVariants>) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      data-variant={variant}
      className={cn(resizablePanelGroupVariants({ variant, className }))}
      {...props}
    />
  )
}

function ResizablePanel({ ...props }: ResizablePrimitive.PanelProps) {
  return <ResizablePrimitive.Panel data-slot="resizable-panel" {...props} />
}

function ResizableHandle({
  withHandle,
  className,
  ...props
}: ResizablePrimitive.SeparatorProps & {
  withHandle?: boolean
}) {
  return (
    <ResizablePrimitive.Separator
      data-slot="resizable-handle"
      className={cn(
        // The rule is 1px; the after: strip widens what the pointer can grab.
        'relative flex w-px items-center justify-center bg-rule hover:bg-graphite outline-offset-2 focus-visible:outline focus-visible:outline-ring data-[separator=active]:bg-ink',
        'after:absolute after:inset-y-0 after:left-1/2 after:w-2 after:-translate-x-1/2',
        'aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:left-0 aria-[orientation=horizontal]:after:h-2 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:translate-x-0 aria-[orientation=horizontal]:after:-translate-y-1/2',
        '[&[aria-orientation=horizontal]>div]:rotate-90',
        className,
      )}
      {...props}
    >
      {withHandle && <div className="z-10 flex h-6 w-1 shrink-0 bg-graphite" />}
    </ResizablePrimitive.Separator>
  )
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup }
