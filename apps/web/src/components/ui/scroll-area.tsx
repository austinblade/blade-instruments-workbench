import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { ScrollArea as ScrollAreaPrimitive } from 'radix-ui'

// Native scrolling with one scrollbar everywhere: a square thumb in a hairline
// gutter. Whether the region is framed is the page's call, but it is always
// the same frame. Docs: ui.bladeinstruments.com/components/scroll-area
const scrollAreaVariants = cva('relative', {
  variants: {
    variant: {
      default: '',
      outline: 'border',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
})

function ScrollArea({
  className,
  children,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.Root> & VariantProps<typeof scrollAreaVariants>) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      data-variant={variant}
      className={cn(scrollAreaVariants({ variant, className }))}
      {...props}
    >
      {/* The root clips, so the focus ring is drawn just inside the edge. */}
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        className="size-full focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-ring"
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({
  className,
  orientation = 'vertical',
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>) {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        'flex touch-none p-px select-none',
        'data-[orientation=horizontal]:h-2 data-[orientation=horizontal]:flex-col data-[orientation=horizontal]:border-t data-[orientation=horizontal]:border-t-transparent',
        'data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2 data-[orientation=vertical]:border-l data-[orientation=vertical]:border-l-transparent',
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.ScrollAreaThumb
        data-slot="scroll-area-thumb"
        className="relative flex-1 bg-rule hover:bg-graphite"
      />
    </ScrollAreaPrimitive.ScrollAreaScrollbar>
  )
}

export { ScrollArea, ScrollBar }
