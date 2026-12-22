import { Button } from './ui/button'

interface EmptyStateProps {
  title: string
  body: string
  actionLabel?: string
  onAction?: () => void
}

export default function EmptyState({ title, body, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="flex flex-1 flex-col items-start justify-center px-1 pb-24">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mt-2 max-w-[34ch] text-[15px] leading-relaxed text-text-muted">{body}</p>
      {actionLabel && onAction && (
        <Button className="mt-6" onClick={onAction}>{actionLabel}</Button>
      )}
    </div>
  )
}
