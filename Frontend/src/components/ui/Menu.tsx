import type { ReactNode } from 'react'
import { DropdownMenu } from 'radix-ui'

interface MenuProps {
  trigger: ReactNode
  items: Array<{ label: string; icon?: ReactNode; danger?: boolean; onSelect: () => void }>
}

export default function Menu({ trigger, items }: MenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          sideOffset={4}
          collisionPadding={12}
          className="z-[60] min-w-48 rounded-xl border border-border bg-surface-raised py-1.5 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          {items.map((i) => (
            <DropdownMenu.Item
              key={i.label}
              onSelect={i.onSelect}
              className={`flex h-12 cursor-pointer items-center gap-3 px-4 text-[15px] outline-none data-[highlighted]:bg-surface-sunken ${
                i.danger ? 'text-danger' : 'text-text'
              }`}
            >
              {i.icon}
              {i.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
