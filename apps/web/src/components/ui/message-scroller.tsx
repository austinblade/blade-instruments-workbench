import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import {
  MessageScroller as MessageScrollerPrimitive,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
} from '@shadcn/react/message-scroller'
import { cn } from '@/lib/utils'

import { Button } from '@/components/ui/button'
import { ArrowDownIcon } from 'lucide-react'

function MessageScrollerProvider(props: React.ComponentProps<typeof MessageScrollerPrimitive.Provider>) {
  return <MessageScrollerPrimitive.Provider {...props} />
}

// The scroll container a chat log needs: it follows the newest message while
// you are at the bottom and stops the moment you scroll up.
// Docs: ui.bladeinstruments.com/components/message-scroller

// A transcript is either a framed panel of its own or the whole of a surface
// that is already framed — inside a Card, say, or a chat column.
const messageScrollerVariants = cva('group/message-scroller relative flex size-full min-h-0 flex-col overflow-hidden', {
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

function MessageScroller({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Root> & VariantProps<typeof messageScrollerVariants>) {
  return (
    <MessageScrollerPrimitive.Root
      data-slot="message-scroller"
      data-variant={variant}
      className={cn(messageScrollerVariants({ variant, className }))}
      {...props}
    />
  )
}

function MessageScrollerViewport({
  className,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Viewport>) {
  return (
    <MessageScrollerPrimitive.Viewport
      data-slot="message-scroller-viewport"
      className={cn(
        // Hidden until the first scroll lands, so the transcript doesn't flash at the top.
        'size-full min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4 contain-content data-pending-scroll:invisible',
        className,
      )}
      {...props}
    />
  )
}

function MessageScrollerContent({
  className,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Content>) {
  return (
    <MessageScrollerPrimitive.Content
      data-slot="message-scroller-content"
      className={cn('flex h-max min-h-full flex-col gap-6', className)}
      {...props}
    />
  )
}

function MessageScrollerItem({
  className,
  scrollAnchor = false,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Item>) {
  return (
    <MessageScrollerPrimitive.Item
      data-slot="message-scroller-item"
      scrollAnchor={scrollAnchor}
      className={cn('min-w-0 shrink-0 content-auto', className)}
      {...props}
    />
  )
}

function MessageScrollerButton({
  direction = 'end',
  className,
  children,
  render,
  variant = 'outline',
  size = 'icon-sm',
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Button> &
  Pick<React.ComponentProps<typeof Button>, 'variant' | 'size'>) {
  return (
    <MessageScrollerPrimitive.Button
      data-slot="message-scroller-button"
      data-direction={direction}
      data-variant={variant}
      data-size={size}
      direction={direction}
      className={cn(
        // Over the transcript, so it needs a fill of its own. Off, it slides
        // out and fades rather than vanishing.
        'absolute inset-s-1/2 -translate-x-1/2 bg-background transition duration-200 data-[active=false]:pointer-events-none data-[active=false]:opacity-0 data-[active=false]:ease-in data-[active=true]:translate-y-0 data-[active=true]:opacity-100 data-[active=true]:ease-out data-[direction=end]:bottom-4 data-[direction=end]:data-[active=false]:translate-y-full data-[direction=start]:top-4 data-[direction=start]:data-[active=false]:-translate-y-full rtl:translate-x-1/2 data-[direction=start]:[&_svg]:rotate-180',
        className,
      )}
      render={render ?? <Button variant={variant} size={size} />}
      {...props}
    >
      {children ?? (
        <>
          <ArrowDownIcon />
          <span className="sr-only">{direction === 'end' ? 'Scroll to end' : 'Scroll to start'}</span>
        </>
      )}
    </MessageScrollerPrimitive.Button>
  )
}

export {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerButton,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
}
