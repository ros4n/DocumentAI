import type { ScanRecord } from './api'

export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function fmtDate(iso: string): string {
  const d = new Date(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  })
}

export function dayLabel(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.floor((start(now) - start(d)) / 86400000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'Last 7 days'
  return fmtDate(iso)
}

export function defaultScanName(iso: string): string {
  return `Scan ${fmtDate(iso)}, ${fmtTime(iso)}`
}

export function groupScansByDay(items: ScanRecord[]): Array<{ label: string; items: ScanRecord[] }> {
  // `items` arrive newest first, so insertion order is already chronological.
  const groups = new Map<string, ScanRecord[]>()
  for (const s of items) {
    const key = dayLabel(s.created_at)
    const arr = groups.get(key)
    if (arr) arr.push(s)
    else groups.set(key, [s])
  }
  return [...groups].map(([label, items]) => ({ label, items }))
}
