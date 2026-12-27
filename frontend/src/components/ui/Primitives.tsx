import { useState, type ReactNode } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import * as Slider from '@radix-ui/react-slider'
import * as Tooltip from '@radix-ui/react-tooltip'
import { ChevronDown, Info } from 'lucide-react'
import { cn } from '../../lib/cn'

/** Crisp geometric water-drop + conduit utility mark. */
export function BrandLogo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="8" fill="#0B1F3A" />
      <path
        d="M5.5 22.5H12.2M23.8 22.5H30.5"
        stroke="#38BDF8"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M18 8.2C18 8.2 12 15.6 12 20.1C12 23.4 14.7 26.2 18 26.2C21.3 26.2 24 23.4 24 20.1C24 15.6 18 8.2 18 8.2Z"
        fill="#FFFFFF"
      />
      <path
        d="M15.4 20.4C15.4 21.9 16.5 23.1 18 23.3"
        stroke="#0369A1"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Restrained industrial status pill: red only for critical, amber for warnings, emerald for verified OK. */
export function StatusBadge({
  tone,
  children,
  dot = false,
  className,
}: {
  tone: 'ok' | 'warn' | 'crit' | 'info' | 'neutral'
  children: ReactNode
  dot?: boolean
  className?: string
}) {
  const styles: Record<typeof tone, string> = {
    ok: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    warn: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    crit: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    info: 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]',
    neutral: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
  }
  const dots: Record<typeof tone, string> = {
    ok: 'bg-[#059669]',
    warn: 'bg-[#D97706]',
    crit: 'bg-[#DC2626]',
    info: 'bg-[#0284C7]',
    neutral: 'bg-[#64748B]',
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold',
        styles[tone],
        className
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dots[tone])} />}
      {children}
    </span>
  )
}

/** Accessible keyboard-friendly segmented control (clean industrial chrome, zero layout jank). */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: { value: T; label: string; disabled?: boolean }[]
  value: T
  onChange: (next: T) => void
  ariaLabel: string
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex flex-wrap items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            disabled={opt.disabled}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors',
              active
                ? 'bg-[#0B1F3A] text-white shadow-2xs'
                : 'text-[#475569] hover:text-[#0B1F3A]',
              opt.disabled && 'cursor-not-allowed opacity-40'
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

/** Compact KPI card with explicit label, numeric value + unit, and evaluation context. */
export function KpiTile({
  label,
  value,
  unit,
  context,
  tone = 'neutral',
}: {
  label: string
  value: string
  unit?: string
  context: string
  tone?: 'neutral' | 'ok' | 'warn' | 'crit' | 'info'
}) {
  const valueTone =
    tone === 'crit'
      ? 'text-[#B91C1C]'
      : tone === 'warn'
        ? 'text-[#B45309]'
        : tone === 'ok'
          ? 'text-[#047857]'
          : tone === 'info'
            ? 'text-[#0369A1]'
            : 'text-[#0B1F3A]'

  return (
    <div className="panel min-w-0 px-4 py-3.5">
      <div className="truncate text-xs font-medium text-[#64748B]">{label}</div>
      <div className={cn('mt-1 flex items-baseline gap-1 font-mono-num text-2xl font-bold tracking-tight', valueTone)}>
        <span>{value}</span>
        {unit && <span className="text-xs font-medium text-[#64748B]">{unit}</span>}
      </div>
      <div className="mt-1 truncate text-xs text-[#64748B]">{context}</div>
    </div>
  )
}

/** Accessible Radix tooltip for technical terms. */
export function InfoTip({
  label,
  title,
  explanation,
}: {
  label?: ReactNode
  title: string
  explanation: string
}) {
  return (
    <Tooltip.Root delayDuration={150}>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className="inline-flex cursor-help items-center gap-1 border-b border-dotted border-[#94A3B8] text-inherit hover:border-[#0369A1] hover:text-[#0369A1]"
        >
          {label ?? title}
          <Info className="h-3.5 w-3.5 text-[#64748B]" />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={6}
          className="z-[100] max-w-xs rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs leading-relaxed text-[#334155] shadow-md"
        >
          <div className="mb-0.5 font-semibold text-[#0B1F3A]">{title}</div>
          {explanation}
          <Tooltip.Arrow className="fill-white" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Precision Radix Slider for PRV setpoints (0.01 m) and timeline scrubbing. */
export function PrecisionSlider({
  value,
  min,
  max,
  step,
  onValueChange,
  ariaLabel,
  tone = 'water',
}: {
  value: number
  min: number
  max: number
  step: number
  onValueChange: (val: number) => void
  ariaLabel: string
  tone?: 'water' | 'ok' | 'warn' | 'crit'
}) {
  const fillClass =
    tone === 'crit'
      ? 'bg-[#DC2626]'
      : tone === 'warn'
        ? 'bg-[#D97706]'
        : tone === 'ok'
          ? 'bg-[#059669]'
          : 'bg-[#0369A1]'

  const thumbBorder =
    tone === 'crit'
      ? 'border-[#DC2626]'
      : tone === 'warn'
        ? 'border-[#D97706]'
        : 'border-[#0369A1]'

  return (
    <Slider.Root
      className="relative flex h-6 w-full touch-none select-none items-center"
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={(vals) => onValueChange(vals[0])}
      aria-label={ariaLabel}
    >
      <Slider.Track className="relative h-2 grow overflow-hidden rounded-full bg-[#E2E8F0]">
        <Slider.Range className={cn('absolute h-full rounded-full', fillClass)} />
      </Slider.Track>
      <Slider.Thumb
        className={cn(
          'block h-4.5 w-4.5 cursor-pointer rounded-full border-2 bg-white shadow-sm transition-transform hover:scale-105',
          thumbBorder
        )}
      />
    </Slider.Root>
  )
}

/** Collapsible technical disclosure section for underlying hydraulic/ML parameters. */
export function TechnicalDetails({
  title = 'Technical details',
  subtitle,
  defaultOpen = false,
  children,
}: {
  title?: string
  subtitle?: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="panel overflow-hidden">
      <Collapsible.Trigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 bg-[#F8FAFC] px-5 py-3.5 text-left transition-colors hover:bg-[#F1F5F9]"
        >
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#0B1F3A]">{title}</div>
            {subtitle && <div className="truncate text-xs text-[#64748B]">{subtitle}</div>}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155]">
            {open ? 'Hide' : 'Expand'}
            <ChevronDown
              className={cn('h-3.5 w-3.5 transition-transform duration-150', open && 'rotate-180')}
            />
          </span>
        </button>
      </Collapsible.Trigger>
      <Collapsible.Content className="border-t border-[#E2E8F0] bg-white px-5 py-4">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  )
}

/** Consistent empty-state block with optional reset CTA. */
export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="text-sm font-semibold text-[#0B1F3A]">{title}</div>
      <p className="mt-1 max-w-md text-xs text-[#64748B]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0369A1] transition-colors hover:bg-[#F0F9FF]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

/** Human-friendly area label helper turning e.g. "DMA-2-A2-East" into "East Sector (A2)". */
export function formatAreaLabel(areaId: string): string {
  if (!areaId) return '—'
  const match = areaId.match(/(A\d+)-(.+)$/)
  if (!match) return areaId
  const [, code, rawName] = match
  const spaced = rawName.replace(/([a-z])([A-Z])/g, '$1 $2')
  return `${spaced} Sector (${code})`
}
