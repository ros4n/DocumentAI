import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'

/** 48dp icon-only button. `label` is required: it is the only name it has. */
export default function IconButton({
  label,
  className,
  ...props
}: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        'grid size-12 shrink-0 place-items-center rounded-full text-text-muted transition-colors hover:bg-surface-sunken active:bg-surface-sunken disabled:opacity-45',
        className
      )}
      {...props}
    />
  )
}
