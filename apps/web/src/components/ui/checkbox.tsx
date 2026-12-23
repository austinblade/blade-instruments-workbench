import * as React from 'react'
import { cn } from '@/lib/utils'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'
import { CheckIcon, MinusIcon } from 'lucide-react'

// A square box; checked fills it with ink and a tick. The hit area reaches past
// the 16px box (the ::after), so the control meets the 24px target on its own.
// Docs: ui.bladeinstruments.com/components/checkbox
function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer group/checkbox relative flex size-4 shrink-0 items-center justify-center border border-graphite bg-background text-primary-foreground outline-offset-2 transition-colors',
        'after:absolute after:-inset-1 hover:border-ink focus-visible:outline focus-visible:outline-ring',
        'data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary',
        'aria-invalid:border-destructive',
        'disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper-well disabled:text-graphite',
        'disabled:data-[state=checked]:border-rule disabled:data-[state=checked]:bg-paper-well disabled:data-[state=indeterminate]:border-rule disabled:data-[state=indeterminate]:bg-paper-well',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className="grid place-content-center text-current">
        {/* `checked="indeterminate"` shows the indicator too: a select-all
            over a partial selection. It draws a dash, not a tick. */}
        <CheckIcon className="size-3 group-data-[state=indeterminate]/checkbox:hidden" strokeLinecap="square" />
        <MinusIcon
          className="hidden size-3 group-data-[state=indeterminate]/checkbox:block"
          strokeLinecap="square"
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
