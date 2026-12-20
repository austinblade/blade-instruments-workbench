import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { Label as LabelPrimitive } from 'radix-ui'

// Four jobs, all of which were being written out by hand at the call sites,
// which is how this set was arrived at rather than guessed.
//
// `default` names a field, and medium weight sets it apart from the value.
// `inline` sits beside a checkbox, radio or switch, where the label is the
// sentence and medium weight makes it shout. `card` frames such a row so the
// whole thing is the hit target. `choice` is a card that is itself the choice:
// an object you pick, so it carries the notch, and it is marked when it holds
// a checked control.
//
// The last two are separate because a settings row holding an on switch is not
// a chosen thing: marking it there reads as selection.
// Docs: ui.bladeinstruments.com/components/label
const LABEL_CARD = 'justify-between gap-3 border border-rule p-3 font-normal'
const labelVariants = cva(
  [
    'flex items-center gap-2 text-small select-none',
    'peer-disabled:cursor-not-allowed peer-disabled:text-graphite',
    'group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:text-graphite',
  ],
  {
    variants: {
      variant: {
        default: 'font-medium',
        inline: 'font-normal',
        card: LABEL_CARD,
        choice: `${LABEL_CARD} notch hover:border-graphite has-data-[state=checked]:border-ink has-data-[state=checked]:bg-paper-well`,
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

function Label({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & VariantProps<typeof labelVariants>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      data-variant={variant}
      className={cn(labelVariants({ variant, className }))}
      {...props}
    />
  )
}

export { Label }
