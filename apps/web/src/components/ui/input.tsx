import * as React from 'react'
import { cn } from '@/lib/utils'

// A text field: 40px, the height of a default Button, so they line up in a row.
// The edge is graphite, like an outline Button; invalid turns it vermilion.
// Disabled is the well fill and graphite text, never opacity.
// Docs: ui.bladeinstruments.com/components/input
function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-10 w-full min-w-0 border border-graphite bg-background px-3 text-body text-foreground outline-offset-2 transition-colors',
        'placeholder:text-muted-foreground hover:border-ink focus-visible:outline focus-visible:outline-ring',
        'file:mr-3 file:inline-flex file:h-full file:border-0 file:bg-transparent file:text-small file:font-medium file:text-foreground',
        'disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper-well disabled:text-graphite',
        'aria-invalid:border-destructive [&[readonly]]:border-rule',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
