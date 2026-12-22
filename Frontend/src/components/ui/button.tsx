import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '../../lib/utils'

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[background-color,transform] duration-100 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: 'bg-accent text-text-on-accent hover:bg-accent-hover',
        tonal: 'bg-accent-soft text-accent-hover',
        outline: 'border border-border-strong text-text hover:bg-surface-sunken',
        text: 'text-accent hover:bg-accent-soft',
        danger: 'text-danger hover:bg-danger-soft',
      },
      size: {
        default: 'h-12 px-6 text-[15px]',
        sm: "relative h-10 px-4 text-sm after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  }
)

function Button({
  className,
  variant,
  size,
  loading = false,
  children,
  disabled,
  type = 'button',
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && (
        <span
          aria-hidden
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  )
}

export { Button }
