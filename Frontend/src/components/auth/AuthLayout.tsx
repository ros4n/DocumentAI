import type { ReactNode } from 'react'

interface AuthLayoutProps {
  title: string
  subtitle: string
  children: ReactNode
  footer?: ReactNode
}

export default function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="flex min-h-full flex-col px-6 pb-8 pt-16">
      <img src="/icon.svg" alt="Snappy" className="size-14" />
      <h1 className="mt-8 text-[28px] font-semibold leading-tight">{title}</h1>
      <p className="mt-2 text-[15px] text-text-muted">{subtitle}</p>
      <div className="mt-8">{children}</div>
      {footer && <p className="mt-6 text-[15px] text-text-muted">{footer}</p>}
    </div>
  )
}
