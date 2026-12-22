/** Thin indeterminate line with the live status under it. */
export default function Working({ title, status }: { title: string; status?: string }) {
  return (
    <div role="status" className="w-full max-w-64">
      <p className="text-[17px] font-medium">{title}</p>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-border" aria-hidden>
        <div className="sweep h-full rounded-full bg-accent" />
      </div>
      <p className="mt-3 min-h-5 text-sm text-text-muted">{status}</p>
    </div>
  )
}
