import * as React from 'react'
import { Switch as SwitchPrimitive } from 'radix-ui'

import { cn } from '../../lib/utils'

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        // the ::after extends the touch target to 48px without moving layout
        "group relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 px-0.5 transition-colors after:absolute after:-inset-2.5 after:content-[''] disabled:opacity-50",
        'data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=unchecked]:border-text-faint data-[state=unchecked]:bg-surface-sunken',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-4 rounded-full bg-text-faint transition-transform data-[state=checked]:translate-x-6 data-[state=checked]:scale-110 data-[state=checked]:bg-text-on-accent" />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
