import type { ReactNode } from 'react'

interface HeaderIconButtonProps {
  onClick: () => void
  label: string
  title?: string
  variant?: 'default' | 'danger'
  children: ReactNode
}

/** Tombol aksi seragam 44x44px di pojok kanan header utama aplikasi. */
export function HeaderIconButton({
  onClick,
  label,
  title,
  variant = 'default',
  children,
}: HeaderIconButtonProps) {
  const hoverClass =
    variant === 'danger' ? 'hover:bg-rose-500/80' : 'hover:bg-white/25'

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={title || label}
      className={`relative flex size-11 cursor-pointer items-center justify-center rounded-2xl bg-white/15 text-white ${hoverClass} active:scale-95 transition-colors border border-white/15 shrink-0`}
    >
      {children}
    </button>
  )
}

interface PageHeaderProps {
  title: string
  subtitle?: string
  rightSlot?: ReactNode
  children?: ReactNode
}

/** Header halaman utama yang konsisten ukuran, ritme, dan aksinya di seluruh tab. */
export function PageHeader({
  title,
  subtitle,
  rightSlot,
  children,
}: PageHeaderProps) {
  return (
    <header className="glass-blue-hero rounded-3xl px-5 py-4 sm:py-5 text-white space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="h1 text-2xl font-semibold text-white tracking-[-0.02em] leading-tight truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs font-medium text-white/85 mt-0.5 tabular-nums truncate">
              {subtitle}
            </p>
          )}
        </div>

        {rightSlot && (
          <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>
        )}
      </div>

      {children && (
        <div className="pt-3 border-t border-white/15">{children}</div>
      )}
    </header>
  )
}
