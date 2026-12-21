'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { Switch as SwitchPrimitive } from 'radix-ui'

// A square track with a square thumb. Off is a graphite outline with the thumb
// at the start; on fills the track with ink and moves the thumb to the end.
// Docs: ui.bladeinstruments.com/components/switch
function Switch({
  className,
  size = 'default',
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & {
  size?: 'sm' | 'default'
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        'peer group/switch relative inline-flex shrink-0 items-center border border-graphite bg-background p-px outline-offset-2 transition-colors',
        'after:absolute after:-inset-1 hover:border-ink focus-visible:outline focus-visible:outline-ring',
        'data-[size=default]:h-5 data-[size=default]:w-9 data-[size=sm]:h-4 data-[size=sm]:w-7',
        'data-[state=checked]:border-primary data-[state=checked]:bg-primary aria-invalid:border-destructive',
        'disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper-well disabled:data-[state=checked]:border-rule disabled:data-[state=checked]:bg-paper-well',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block bg-graphite transition-transform group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3',
          'data-[state=checked]:bg-primary-foreground group-data-[size=default]/switch:data-[state=checked]:translate-x-4 group-data-[size=sm]/switch:data-[state=checked]:translate-x-3',
          'group-disabled/switch:bg-graphite group-disabled/switch:data-[state=checked]:bg-graphite',
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
