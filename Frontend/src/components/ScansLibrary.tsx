import { useMemo, useState } from 'react'
import EmptyState from './EmptyState'
import IconButton from './ui/IconButton'
import { MagnifyingGlass, X } from './icons'
import { defaultScanName, fmtDate, fmtTime, groupScansByDay } from '../lib/scanFormat'
import type { ScanRecord } from '../lib/api'

export type LoadState = 'loading' | 'ready' | 'error'

interface ScansLibraryProps {
  scans: ScanRecord[]
  state: LoadState
  onRetry: () => void
  onSelect: (scan: ScanRecord) => void
  onNewScan: () => void
}

type Filter = 'all' | 'filled' | 'unfilled' | 'pdf'

const FILTERS: Array<{ value: Filter; label: string; test: (s: ScanRecord) => boolean }> = [
  { value: 'all', label: 'All', test: () => true },
  { value: 'filled', label: 'Filled', test: (s) => !!s.filled_at },
  { value: 'unfilled', label: 'Not filled', test: (s) => !s.filled_at },
  { value: 'pdf', label: 'PDFs', test: (s) => s.scan_type === 'pdf' },
]

function meta(s: ScanRecord, group: string): string {
  const bits = [group === 'Last 7 days' ? `${fmtDate(s.created_at)}, ${fmtTime(s.created_at)}` : fmtTime(s.created_at)]
  if (s.scan_type === 'pdf') bits.push(s.pages > 1 ? `PDF, ${s.pages} pages` : 'PDF')
  return bits.join(' · ')
}

function Rows() {
  return (
    <div role="status" aria-label="Loading your scans" className="mt-4 animate-pulse">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-4 py-3">
          <div className="h-16 w-12 rounded-sm bg-surface-sunken" />
          <div className="flex-1">
            <div className="h-4 w-3/5 rounded bg-surface-sunken" />
            <div className="mt-2.5 h-3 w-1/3 rounded bg-surface-sunken" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function ScansLibrary({ scans, state, onRetry, onSelect, onNewScan }: ScansLibraryProps) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase()
    const test = FILTERS.find((f) => f.value === filter)!.test
    return groupScansByDay(
      scans.filter(
        (s) => test(s) && (!q || s.name.toLowerCase().includes(q) || s.ocr_text.toLowerCase().includes(q))
      )
    )
  }, [scans, search, filter])

  if (scans.length === 0) {
    if (state === 'loading') return <Rows />
    if (state === 'error') {
      return (
        <EmptyState
          title="Couldn't load your scans"
          body="They're safe on the server. Check your connection and try again."
          actionLabel="Try again"
          onAction={onRetry}
        />
      )
    }
    return (
      <EmptyState
        title="No scans yet"
        body="Forms you read or fill are kept here, so you can find, share or print them later."
        actionLabel="Scan a form"
        onAction={onNewScan}
      />
    )
  }

  return (
    <div className="pb-6">
      <div className="relative">
        <MagnifyingGlass size={20} className="pointer-events-none absolute left-4 top-3.5 text-text-muted" />
        <input
          type="search"
          enterKeyHint="search"
          className="h-12 w-full rounded-full bg-surface-sunken pl-12 pr-12 text-base placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search names and text"
          aria-label="Search names and text"
        />
        {search && (
          <IconButton label="Clear search" className="absolute right-0 top-0" onClick={() => setSearch('')}>
            <X size={18} />
          </IconButton>
        )}
      </div>

      <div role="radiogroup" aria-label="Show" className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none]">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            role="radio"
            aria-checked={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={`relative h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] ${
              filter === f.value
                ? 'border-transparent bg-accent-soft text-accent-hover'
                : 'border-border-strong text-text-muted'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {groups.length === 0 && (
        <p role="status" className="mt-10 text-[15px] text-text-muted">
          {search.trim() ? `Nothing matches “${search.trim()}”.` : 'No scans of this kind yet.'}
        </p>
      )}

      {groups.map((g) => (
        <section key={g.label} className="mt-5">
          <h2 className="text-sm font-medium text-text-muted">{g.label}</h2>
          <ul className="mt-1">
            {g.items.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => onSelect(s)}
                  className="-mx-3 flex w-[calc(100%+24px)] items-center gap-4 rounded-2xl px-3 py-2.5 text-left active:bg-surface-sunken"
                >
                  {s.preview_image ? (
                    <img
                      className="h-16 w-12 shrink-0 rounded-sm border border-border bg-white object-cover object-top"
                      src={s.preview_image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className="h-16 w-12 shrink-0 rounded-sm border border-border bg-surface-sunken" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-base font-medium leading-snug">
                      {s.name || defaultScanName(s.created_at)}
                    </span>
                    <span className="mt-0.5 block text-sm text-text-muted">{meta(s, g.label)}</span>
                  </span>
                  {s.filled_at && <span className="shrink-0 text-sm font-medium text-accent">Filled</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
