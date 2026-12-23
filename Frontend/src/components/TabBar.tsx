import type { Icon } from '@phosphor-icons/react'
import { Scan, Files, User } from './icons'

export type Tab = 'scan' | 'scans' | 'details'

const TABS: Array<{ key: Tab; label: string; Glyph: Icon }> = [
  { key: 'scan', label: 'Scan', Glyph: Scan },
  { key: 'scans', label: 'My scans', Glyph: Files },
  { key: 'details', label: 'My details', Glyph: User },
]

interface TabBarProps {
  tab: Tab
  onTabChange: (tab: Tab) => void
}

/** Material 3 navigation bar: pill behind the active icon, label always shown. */
export default function TabBar({ tab, onTabChange }: TabBarProps) {
  return (
    <nav
      aria-label="Main"
      className="flex shrink-0 border-t border-border bg-surface-page pb-[env(safe-area-inset-bottom)]"
    >
      {TABS.map(({ key, label, Glyph }) => {
        const active = tab === key
        return (
          <button
            key={key}
            onClick={() => onTabChange(key)}
            aria-current={active ? 'page' : undefined}
            className={`flex h-[72px] flex-1 flex-col items-center justify-center gap-1 -outline-offset-4 ${
              active ? 'text-text' : 'text-text-muted'
            }`}
          >
            <span
              className={`grid h-8 w-16 place-items-center rounded-full transition-colors duration-100 ${
                active ? 'bg-accent-soft text-accent-hover' : ''
              }`}
            >
              <Glyph size={24} weight={active ? 'fill' : 'regular'} />
            </span>
            <span className={`text-xs ${active ? 'font-semibold' : 'font-medium'}`}>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
