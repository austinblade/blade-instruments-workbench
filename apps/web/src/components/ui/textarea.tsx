import * as React from 'react'
import { cn } from '@/lib/utils'

// Multi-line text, styled as Input. Its height is its rows: size it to the
// answer you expect. Docs: ui.bladeinstruments.com/components/textarea
function Textarea({ className, rows = 3, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      rows={rows}
      className={cn(
        'flex w-full border border-graphite bg-background px-3 py-2 text-body text-foreground outline-offset-2 transition-colors',
        'placeholder:text-muted-foreground hover:border-ink focus-visible:outline focus-visible:outline-ring',
        'disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper-well disabled:text-graphite',
        'aria-invalid:border-destructive [&[readonly]]:border-rule',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
