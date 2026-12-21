import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { Toggle as TogglePrimitive } from 'radix-ui'

// A button that stays pressed. On is the well with a line round it, so it
// reads apart from a hover; disabled is graphite text, never opacity. An
// icon-only toggle is square. Docs: ui.bladeinstruments.com/components/toggle
const toggleVariants = cva(
  [
    'group/toggle inline-flex shrink-0 items-center justify-center gap-2 border border-transparent font-medium whitespace-nowrap text-ink',
    'outline-offset-2 focus-visible:outline focus-visible:outline-ring',
    'enabled:hover:bg-paper-well data-[state=on]:bg-paper-well',
    'disabled:cursor-not-allowed disabled:text-graphite',
    'aria-invalid:border-destructive',
    'has-[>svg:only-child]:aspect-square has-[>svg:only-child]:px-0',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: 'data-[state=on]:border-graphite',
        outline: 'border-graphite enabled:hover:border-ink disabled:border-rule data-[state=on]:border-ink',
      },
      size: {
        sm: 'h-8 px-2 text-small',
        default: 'h-10 px-3 text-body',
        lg: 'h-12 px-4 text-body',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Toggle({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      data-variant={variant}
      data-size={size}
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
