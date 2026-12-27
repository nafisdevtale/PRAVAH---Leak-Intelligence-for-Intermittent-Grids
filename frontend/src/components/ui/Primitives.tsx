import { useEffect, useId, useState, type ReactNode } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import * as Slider from '@radix-ui/react-slider'
import * as Tooltip from '@radix-ui/react-tooltip'
import { motion, useSpring, useTransform } from 'framer-motion'
import { ChevronDown, Info } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { HydraulicPhase } from '../../types/pravah'

/** Architectural water-drop + conduit civic emblem. */
export function BrandLogo({
  className = 'h-8 w-8',
  variant = 'navy',
}: {
  className?: string
  variant?: 'navy' | 'light'
}) {
  const isNavy = variant === 'navy'
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        width="36"
        height="36"
        rx="10"
        fill={isNavy ? 'rgba(14, 165, 233, 0.16)' : '#E0F2FE'}
        stroke={isNavy ? 'rgba(56, 189, 248, 0.35)' : '#BAE6FD'}
        strokeWidth="1"
      />
      <path
        d="M6 22.5H12.2M23.8 22.5H30"
        stroke={isNavy ? '#38BDF8' : '#0369A1'}
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M18 8.2C18 8.2 12 15.6 12 20.1C12 23.4 14.7 26.2 18 26.2C21.3 26.2 24 23.4 24 20.1C24 15.6 18 8.2 18 8.2Z"
        fill={isNavy ? '#F8FAFC' : '#0369A1'}
      />
      <path
        d="M15.4 20.4C15.4 21.9 16.5 23.1 18 23.3"
        stroke={isNavy ? '#0EA5E9' : '#E0F2FE'}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Smooth spring-animated tabular numeric counter for KPIs, sliders, and stress scenarios. */
export function AnimatedNumber({
  value,
  decimals = 1,
  prefix = '',
  suffix = '',
  locale = false,
  className,
}: {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
  locale?: boolean
  className?: string
}) {
  const spring = useSpring(value, { stiffness: 170, damping: 24, mass: 0.65 })
  const display = useTransform(spring, (latest) => {
    const safe = Number.isFinite(latest) ? latest : 0
    const formatted = locale
      ? Math.round(safe).toLocaleString()
      : safe.toFixed(decimals)
    return `${prefix}${formatted}${suffix}`
  })

  useEffect(() => {
    spring.set(value)
  }, [spring, value])

  return <motion.span className={cn('font-mono-num', className)}>{display}</motion.span>
}

/** Shared-element Framer Motion segmented pill switcher (Stripe / Linear / Raycast tactile feel). */
export function SegmentedPills<T extends string | number>({
  options,
  value,
  onChange,
  layoutId,
  size = 'sm',
  className,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (next: T) => void
  layoutId: string
  size?: 'xs' | 'sm'
  className?: string
}) {
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full border border-slate-900/[0.06] bg-slate-100/90 p-1',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              'relative rounded-full font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40',
              size === 'xs' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1 text-xs',
              active ? 'text-white' : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-full bg-[#0C2340] shadow-[0_2px_8px_rgba(12,35,64,0.28)]"
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Tasteful semantic status chip (muted tinted fill + 1px ring). */
export function StatusBadge({
  tone,
  children,
  dot = false,
  pulse = false,
  className,
}: {
  tone: 'healthy' | 'caution' | 'alert' | 'info' | 'neutral'
  children: ReactNode
  dot?: boolean
  pulse?: boolean
  className?: string
}) {
  const styles: Record<typeof tone, string> = {
    healthy: 'bg-emerald-500/10 text-emerald-800 ring-1 ring-emerald-500/20',
    caution: 'bg-amber-500/10 text-amber-800 ring-1 ring-amber-500/25',
    alert: 'bg-rose-500/10 text-rose-700 ring-1 ring-rose-500/25',
    info: 'bg-sky-500/10 text-[#0369A1] ring-1 ring-sky-500/20',
    neutral: 'bg-slate-900/[0.05] text-slate-700 ring-1 ring-slate-900/[0.08]',
  }
  const dotColors: Record<typeof tone, string> = {
    healthy: 'bg-emerald-500',
    caution: 'bg-amber-500',
    alert: 'bg-rose-500',
    info: 'bg-sky-500',
    neutral: 'bg-slate-400',
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
        styles[tone],
        className
      )}
    >
      {dot && (
        <span className="relative flex h-2 w-2">
          {pulse && (
            <span
              className={cn(
                'absolute inline-flex h-full w-full animate-ping rounded-full opacity-70',
                dotColors[tone]
              )}
            />
          )}
          <span className={cn('relative inline-flex h-2 w-2 rounded-full', dotColors[tone])} />
        </span>
      )}
      {children}
    </span>
  )
}

/** Accessible light-mode Radix tooltip for plain-English engineering definitions. */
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
        <span className="inline-flex cursor-help items-center gap-1 border-b border-dotted border-slate-400 text-inherit hover:border-[#0369A1] hover:text-[#0369A1]">
          {label ?? title}
          <Info className="h-3.5 w-3.5 text-slate-400" />
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={6}
          className="z-[100] max-w-xs rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 shadow-lg"
        >
          <div className="mb-0.5 text-xs font-bold text-slate-900">{title}</div>
          {explanation}
          <Tooltip.Arrow className="fill-white" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** Precision Radix Slider supporting 0.01 m PRV adjustments and scrubber control. */
export function DaylightSlider({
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
  tone?: 'water' | 'safe' | 'caution' | 'alert'
}) {
  const fillClass =
    tone === 'alert'
      ? 'bg-gradient-to-r from-rose-500 to-rose-600'
      : tone === 'caution'
        ? 'bg-gradient-to-r from-amber-500 to-orange-500'
        : tone === 'safe'
          ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
          : 'bg-gradient-to-r from-[#0369A1] to-[#0EA5E9]'

  const thumbRing =
    tone === 'alert'
      ? 'border-rose-600 focus:ring-rose-500/30'
      : tone === 'caution'
        ? 'border-amber-500 focus:ring-amber-500/30'
        : 'border-[#0369A1] focus:ring-sky-500/30'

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
      <Slider.Track className="relative h-2 grow overflow-hidden rounded-full bg-slate-200/85">
        <Slider.Range className={cn('absolute h-full rounded-full', fillClass)} />
      </Slider.Track>
      <Slider.Thumb
        className={cn(
          'block h-5 w-5 cursor-pointer rounded-full border-2 bg-white shadow-[0_2px_8px_rgba(12,35,64,0.22)] transition hover:scale-110 focus:outline-none focus:ring-4',
          thumbRing
        )}
      />
    </Slider.Root>
  )
}

/** Precision glass Liquid Tank Level Visualizer synced to the 4 hydraulic cycle stages. */
export function LiquidTankGauge({
  phase,
  size = 82,
}: {
  phase: HydraulicPhase
  size?: number
}) {
  const clipId = useId()
  const gradId = useId()

  const cfg =
    phase === 'PRESSURIZED'
      ? { pct: 84, topColor: '#38BDF8', bottomColor: '#0369A1', backColor: '#7DD3FC', label: '84%', fast: false }
      : phase === 'FILLING_SURGE'
        ? { pct: 58, topColor: '#38BDF8', bottomColor: '#0284C7', backColor: '#FDE68A', label: 'Fill', fast: true }
        : phase === 'DRAINING'
          ? { pct: 30, topColor: '#7DD3FC', bottomColor: '#0284C7', backColor: '#BAE6FD', label: 'Drain', fast: false }
          : { pct: 8, topColor: '#CBD5E1', bottomColor: '#94A3B8', backColor: '#E2E8F0', label: 'Off', fast: false }

  const waterY = 88 - (cfg.pct / 100) * 76

  return (
    <div className="relative shrink-0" style={{ width: size, height: Math.round(size * 1.12) }}>
      <svg viewBox="0 0 84 96" className="h-full w-full" aria-label={`Supply tank level: ${cfg.label}`}>
        <defs>
          <clipPath id={clipId}>
            <rect x="7" y="8" width="70" height="80" rx="18" />
          </clipPath>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={cfg.topColor} />
            <stop offset="100%" stopColor={cfg.bottomColor} />
          </linearGradient>
        </defs>

        <rect
          x="5"
          y="6"
          width="74"
          height="84"
          rx="20"
          fill="#F4F8FC"
          stroke="#CBD5E1"
          strokeWidth="1.6"
        />

        <g clipPath={`url(#${clipId})`}>
          <g
            style={{
              transform: `translateY(${waterY.toFixed(1)}px)`,
              transition: 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <path
              className="liquid-wave-back"
              d="M0 4 Q21 -3 42 4 T84 4 T126 4 T168 4 V100 H0 Z"
              fill={cfg.backColor}
              fillOpacity="0.62"
            />
            <path
              className={cfg.fast ? 'liquid-wave-fast' : 'liquid-wave-front'}
              d="M0 5 Q21 12 42 5 T84 5 T126 5 T168 5 V100 H0 Z"
              fill={`url(#${gradId})`}
              fillOpacity="0.94"
            />
          </g>
        </g>

        <path
          d="M65 28 H72 M67 48 H72 M65 68 H72"
          stroke="#64748B"
          strokeOpacity="0.45"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        <path
          d="M15 20 V68"
          stroke="#FFFFFF"
          strokeOpacity="0.58"
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        <text
          x="42"
          y="53"
          textAnchor="middle"
          fill={cfg.pct >= 45 ? '#FFFFFF' : '#0F172A'}
          fontSize="13"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {cfg.label}
        </text>
      </svg>
    </div>
  )
}

/** Compact animated circular water-level indicator for the 3-Zone Live Status Matrix. */
export function MiniWaveBadge({ hasLeak }: { hasLeak: boolean }) {
  const clipId = useId()
  const fillFront = hasLeak ? '#E11D48' : '#0EA5E9'
  const fillBack = hasLeak ? '#FDA4AF' : '#7DD3FC'
  const ring = hasLeak ? '#FECDD3' : '#BAE6FD'
  const bg = hasLeak ? '#FFF1F2' : '#F0F9FF'

  return (
    <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <circle cx="18" cy="18" r="15" />
        </clipPath>
      </defs>
      <circle cx="18" cy="18" r="16" fill={bg} stroke={ring} strokeWidth="1.4" />
      <g clipPath={`url(#${clipId})`}>
        <g transform="translate(0, 17)">
          <path
            className="liquid-wave-back"
            d="M0 2 Q9 -2 18 2 T36 2 T54 2 T72 2 V24 H0 Z"
            fill={fillBack}
            fillOpacity="0.65"
          />
          <path
            className="liquid-wave-front"
            d="M0 3 Q9 7 18 3 T36 3 T54 3 T72 3 V24 H0 Z"
            fill={fillFront}
            fillOpacity="0.9"
          />
        </g>
      </g>
    </svg>
  )
}

/** Collapsible "Technical details" bento panel keeping everyday screens calm while exposing full engineering math on click. */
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
    <Collapsible.Root open={open} onOpenChange={setOpen} className="bento-card overflow-hidden">
      <Collapsible.Trigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 bg-slate-50/75 px-6 py-4 text-left transition hover:bg-slate-50"
        >
          <div>
            <div className="text-sm font-bold text-slate-900">{title}</div>
            {subtitle && <div className="text-xs text-slate-500">{subtitle}</div>}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-2xs">
            {open ? 'Hide' : 'Inspect'}
            <ChevronDown
              className={cn('h-3.5 w-3.5 transition-transform duration-200', open && 'rotate-180')}
            />
          </span>
        </button>
      </Collapsible.Trigger>
      <Collapsible.Content className="border-t border-slate-100 bg-white px-6 py-5">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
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
