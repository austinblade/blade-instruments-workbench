import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
import { Slot } from 'radix-ui'

// A label, not a control: square, one line, text-small. The status variants are
// fills from the brand palette (success celadon, warning straw, info indigo,
// destructive vermilion), each with the text colour that reads on it in both themes.
const badgeVariants = cva(
  [
    'group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden border border-transparent px-2 text-small font-medium whitespace-nowrap',
    'has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 aria-invalid:border-destructive',
    '[&>svg]:pointer-events-none [&>svg]:size-3!',
  ],
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground [a]:hover:bg-graphite',
        secondary: 'bg-secondary text-secondary-foreground [a]:hover:bg-rule',
        destructive: 'bg-destructive text-paper [a]:hover:bg-ink',
        success: 'bg-celadon text-ink dark:text-paper [a]:hover:bg-ink [a]:hover:text-paper',
        warning: 'bg-straw text-paper [a]:hover:bg-ink [a]:hover:text-paper',
        info: 'bg-indigo text-paper [a]:hover:bg-ink',
        outline: 'border-graphite text-foreground [a]:hover:border-ink [a]:hover:bg-paper-well',
        ghost: 'text-foreground hover:bg-paper-well',
        link: 'text-indigo underline-offset-4 hover:underline',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

function Badge({
  className,
  variant = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span'

  return (
    <Comp data-slot="badge" data-variant={variant} className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
