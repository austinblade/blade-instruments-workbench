import { cn } from '@/lib/utils'

// A key cap: a hairline box in the well, set in the mono face so ⌘ and K are
// the same width. Inside a tooltip it drops the fill and takes the tooltip's colour.
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-6 w-fit min-w-6 items-center justify-center gap-1 border bg-muted px-2 font-mono text-code text-muted-foreground select-none in-data-[slot=tooltip-content]:border-current in-data-[slot=tooltip-content]:bg-transparent in-data-[slot=tooltip-content]:text-current [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  )
}

// Keys pressed together. A kbd inside a kbd is HTML's own way to write a chord.
function KbdGroup({ className, ...props }: React.ComponentProps<'kbd'>) {
  return <kbd data-slot="kbd-group" className={cn('inline-flex items-center gap-1', className)} {...props} />
}

export { Kbd, KbdGroup }
