import * as React from 'react'
import { Slot } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

// The Blade Instruments button: shadcn's, held to the standards. Filled means
// primary: default and destructive are the only filled variants, both carry the
// notch, and a view has one. Docs: ui.bladeinstruments.com/components/button
const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-2 border border-transparent font-medium whitespace-nowrap select-none',
    'outline-offset-2 focus-visible:outline focus-visible:outline-ring',
    'active:not-disabled:not-aria-disabled:not-aria-busy:translate-y-px',
    'aria-busy:cursor-progress disabled:cursor-not-allowed aria-disabled:cursor-not-allowed',
    'disabled:text-graphite aria-disabled:text-graphite',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    // Pending: the ticker takes a leading icon's place. With no icon it covers
    // the label instead (see "pending" in the standards' index.css).
    '[&>[data-ticker]+svg]:hidden',
  ],
  {
    variants: {
      variant: {
        default:
          'notch bg-primary text-primary-foreground hover:bg-graphite disabled:bg-paper-well aria-disabled:bg-paper-well',
        destructive:
          'notch bg-destructive text-paper hover:bg-ink disabled:bg-paper-well aria-disabled:bg-paper-well',
        outline:
          'border-graphite text-ink hover:border-ink hover:bg-paper-well disabled:border-rule disabled:bg-transparent aria-disabled:border-rule aria-disabled:bg-transparent',
        ghost: 'text-ink hover:bg-paper-well disabled:bg-transparent aria-disabled:bg-transparent',
        link: 'text-indigo underline decoration-1 underline-offset-4 hover:underline-offset-2',
      },
      size: {
        sm: 'h-8 px-3 text-small',
        default: 'h-10 px-4 text-body',
        lg: 'h-12 px-6 text-body',
        'icon-sm': 'size-8 text-small',
        icon: 'size-10 text-body',
        'icon-lg': 'size-12 text-body',
      },
    },
    // A link sits in a line of text: no box of its own.
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Style the child instead, usually a link: <Button asChild><a href="…">…</a></Button>. */
    asChild?: boolean
    /** The action is running: shows the ticker, sets aria-busy, ignores clicks, keeps its colour and width. Works with asChild. */
    pending?: boolean
  }

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  pending = false,
  type,
  onClickCapture,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button'
  // aria-disabled keeps the button focusable (so its reason can be found), so it
  // has to swallow clicks itself; so does a pending button. It stops them in the
  // capture phase, before any onClick runs: the Button's, or with asChild the
  // child's own. Enter and Space on a button arrive as clicks too.
  const blocked = pending || props['aria-disabled'] === true || props['aria-disabled'] === 'true'
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      // A button in a form submits only when asked to.
      type={asChild ? type : (type ?? 'button')}
      aria-busy={pending || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
      onClickCapture={blocked ? block : onClickCapture}
    >
      {pending && (
        <span data-ticker="" aria-hidden="true" className="ticker">
          <span />
          <span />
          <span />
        </span>
      )}
      {/* With asChild, Slottable marks the child to style; the ticker goes inside it. */}
      <Slot.Slottable>{children}</Slot.Slottable>
    </Comp>
  )
}

function block(e: React.MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
}

export { Button, buttonVariants, type ButtonProps }
