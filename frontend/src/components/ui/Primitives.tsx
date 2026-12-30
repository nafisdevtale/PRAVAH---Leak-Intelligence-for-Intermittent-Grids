import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as Collapsible from '@radix-ui/react-collapsible'
import * as Select from '@radix-ui/react-select'
import * as Slider from '@radix-ui/react-slider'
import * as Tooltip from '@radix-ui/react-tooltip'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronDown, Info } from 'lucide-react'
import { cn } from '../../lib/cn'

export type Tone = 'neutral' | 'water' | 'ok' | 'warn' | 'crit'

/**
 * PRAVAH Brand Mark — crisp electric cobalt water-drop emblem inspired by modern smart-water UIs.
 */
export function BrandLogo({
  compact = false,
}: {
  compact?: boolean
}) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl shadow-md"
        style={{
          background: 'linear-gradient(135deg, #1479FF 0%, #00B8F4 100%)',
          boxShadow: '0 8px 18px -6px rgba(20, 121, 255, 0.52)',
        }}
      >
        <svg viewBox="0 0 28 28" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M14 3.5C14 3.5 7 11.4 7 16.4C7 20.3 10.1 23.5 14 23.5C17.9 23.5 21 20.3 21 16.4C21 11.4 14 3.5 14 3.5Z"
            fill="#FFFFFF"
          />
          <circle cx="14" cy="16.8" r="2.7" fill="#1479FF" />
          <path
            d="M11 19.8C11.8 20.6 12.8 21.1 14 21.1"
            stroke="#00B8F4"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0 leading-none">
          <div className="font-display text-[17px] font-extrabold tracking-tight text-[#0F1B33]">
            PRAVAH
          </div>
          <div className="mt-1 text-[11px] font-semibold text-[#1479FF]">
            Smart Water Grid
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Reduced-motion-safe numeric transition for live KPI & simulation updates.
 */
export function AnimatedMetric({
  value,
  decimals = 0,
  locale = false,
  prefix = '',
  suffix = '',
  className,
}: {
  value: number
  decimals?: number
  locale?: boolean
  prefix?: string
  suffix?: string
  className?: string
}) {
  const reduced = useReducedMotion()
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const startVal = prevRef.current
    prevRef.current = value
    if (reduced || startVal === value) {
      setDisplay(value)
      return
    }
    const duration = 360
    const startTime = performance.now()
    let rafId = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(startVal + (value - startVal) * eased)
      if (t < 1) rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [value, reduced])

  const formatted = locale
    ? Math.round(display).toLocaleString()
    : decimals > 0
      ? display.toFixed(decimals)
      : String(Math.round(display))

  return (
    <span className={cn('font-mono-num', className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}

const BADGE_LIGHT: Record<Tone, string> = {
  neutral: 'bg-[#EEF3FA] text-[#425470]',
  water: 'bg-[#EAF3FF] text-[#005CE6]',
  ok: 'bg-[#E8FBF3] text-[#059669]',
  warn: 'bg-[#FFF6E6] text-[#C26A00]',
  crit: 'bg-[#FFEDF1] text-[#E11D48]',
}

const BADGE_DARK: Record<Tone, string> = {
  neutral: 'bg-white/15 text-white',
  water: 'bg-white/20 text-white',
  ok: 'bg-[#10B981]/25 text-[#D1FAE5]',
  warn: 'bg-[#F59E0B]/25 text-[#FEF3C7]',
  crit: 'bg-[#F43F5E]/25 text-[#FFE4E6]',
}

const DOT_STYLES: Record<Tone, string> = {
  neutral: 'bg-[#788AA4]',
  water: 'bg-[#1479FF]',
  ok: 'bg-[#10B981]',
  warn: 'bg-[#F59E0B]',
  crit: 'bg-[#F43F5E]',
}

export function StatusBadge({
  tone = 'neutral',
  dot = false,
  dark = false,
  pulse = false,
  children,
  className,
}: {
  tone?: Tone
  dot?: boolean
  dark?: boolean
  pulse?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold leading-none whitespace-nowrap',
        dark ? BADGE_DARK[tone] : BADGE_LIGHT[tone],
        className
      )}
    >
      {dot && (
        <span className="relative flex h-2 w-2 shrink-0">
          {pulse && (
            <span
              className={cn(
                'absolute inline-flex h-full w-full animate-ping rounded-full opacity-60',
                DOT_STYLES[tone]
              )}
            />
          )}
          <span className={cn('relative inline-flex h-2 w-2 rounded-full', DOT_STYLES[tone])} />
        </span>
      )}
      {children}
    </span>
  )
}

/**
 * Framer-Motion spring-animated pill segmented control.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  layoutGroup,
  size = 'md',
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (val: T) => void
  ariaLabel: string
  layoutGroup: string
  size?: 'sm' | 'md'
}) {
  const reduced = useReducedMotion()
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#EDF3FB] p-1"
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'relative rounded-full font-semibold transition-colors whitespace-nowrap',
              size === 'sm' ? 'px-3 py-1 text-xs' : 'px-3.5 py-1.5 text-xs',
              active ? 'text-white' : 'text-[#425470] hover:text-[#0F1B33]'
            )}
          >
            {active && (
              <motion.span
                layoutId={reduced ? undefined : layoutGroup}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-full bg-[#1479FF] shadow-sm"
                style={{ boxShadow: '0 4px 12px -3px rgba(20, 121, 255, 0.45)' }}
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#1479FF]">
            {eyebrow}
          </div>
        )}
        <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-[#0F1B33] sm:text-[26px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-[#526582]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export interface SelectOption {
  value: string
  label: string
}

/**
 * Accessible Radix Select Dropdown replacing raw OS <select> controls.
 */
export function DropdownSelect({
  value,
  onValueChange,
  options,
  ariaLabel,
  className,
}: {
  value: string
  onValueChange: (val: string) => void
  options: SelectOption[]
  ariaLabel: string
  className?: string
}) {
  return (
    <Select.Root value={value} onValueChange={onValueChange}>
      <Select.Trigger
        aria-label={ariaLabel}
        className={cn(
          'inline-flex h-9 items-center justify-between gap-2 rounded-full border border-[#DCE7F7] bg-[#F7FAFF] px-3.5 text-xs font-bold text-[#0F1B33] transition-colors hover:border-[#BFD7FA] hover:bg-[#EDF4FE] focus:border-[#1479FF] focus:outline-none data-[state=open]:border-[#1479FF] data-[state=open]:bg-white',
          className
        )}
      >
        <Select.Value />
        <Select.Icon className="text-[#647896]">
          <ChevronDown className="h-3.5 w-3.5" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          align="end"
          className="z-[60] min-w-[205px] overflow-hidden rounded-2xl border border-[#DCE7F7] bg-white p-1.5 shadow-xl"
          style={{ boxShadow: '0 18px 40px -12px rgba(15, 27, 51, 0.2)' }}
        >
          <Select.Viewport className="space-y-0.5">
            {options.map((opt) => (
              <Select.Item
                key={opt.value}
                value={opt.value}
                className="relative flex cursor-pointer select-none items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs font-semibold text-[#334663] outline-none transition-colors data-[highlighted]:bg-[#EAF3FF] data-[highlighted]:text-[#1479FF] data-[state=checked]:font-bold data-[state=checked]:text-[#1479FF]"
              >
                <Select.ItemText>{opt.label}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check className="h-3.5 w-3.5 text-[#1479FF]" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}

export function InfoTip({ text }: { text: string }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#788AA4] transition-colors hover:bg-[#EAF3FF] hover:text-[#1479FF]"
          aria-label={text}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          className="z-50 max-w-xs rounded-xl bg-[#0F1B33] px-3 py-2 text-xs leading-relaxed text-white shadow-xl"
        >
          {text}
          <Tooltip.Arrow className="fill-[#0F1B33]" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/**
 * Tactile Cobalt / Semantic Ruler Slider inspired by Reference Image 1 (`Purchase gallons` slider).
 */
export function PrecisionSlider({
  value,
  min,
  max,
  step = 1,
  onValueChange,
  ariaLabel,
  tone = 'water',
  ticks,
  disabled = false,
}: {
  value: number
  min: number
  max: number
  step?: number
  onValueChange: (val: number) => void
  ariaLabel: string
  tone?: 'water' | 'ok' | 'crit'
  ticks?: number[]
  disabled?: boolean
}) {
  const rangeColor =
    tone === 'crit'
      ? 'bg-gradient-to-r from-[#FF4D6D] to-[#E11D48]'
      : tone === 'ok'
        ? 'bg-gradient-to-r from-[#10B981] to-[#059669]'
        : 'bg-gradient-to-r from-[#00B8F4] to-[#1479FF]'

  const thumbBorder =
    tone === 'crit'
      ? 'border-[#E11D48]'
      : tone === 'ok'
        ? 'border-[#059669]'
        : 'border-[#1479FF]'

  return (
    <div className="w-full">
      <Slider.Root
        className="relative flex h-6 w-full touch-none select-none items-center"
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={(arr) => {
          if (typeof arr[0] === 'number') onValueChange(arr[0])
        }}
        aria-label={ariaLabel}
      >
        <Slider.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-[#E5EFFB]">
          <Slider.Range className={cn('absolute h-full rounded-full', rangeColor)} />
        </Slider.Track>
        <Slider.Thumb
          className={cn(
            'block h-5 w-5 cursor-grab rounded-full border-[3px] bg-white shadow-md transition-transform hover:scale-110 active:cursor-grabbing focus:outline-none focus:ring-4 focus:ring-[#1479FF]/25',
            thumbBorder
          )}
        />
      </Slider.Root>

      {ticks && ticks.length > 0 && (
        <div className="mt-1 flex items-center justify-between px-0.5">
          {ticks.map((t) => (
            <div key={t} className="flex flex-col items-center gap-0.5">
              <span className="h-1.5 w-[1.5px] rounded-full bg-[#C7D8EE]" />
              <span className="font-mono-num text-[10px] font-medium text-[#788AA4]">{t}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function TechnicalDetails({
  title = 'Engineering & Mathematical Details',
  summary,
  children,
}: {
  title?: string
  summary?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="aqua-card overflow-hidden">
      <Collapsible.Trigger className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[#F7FAFF]">
        <div className="min-w-0">
          <div className="text-[13.5px] font-bold text-[#0F1B33]">{title}</div>
          {summary && <div className="mt-0.5 text-xs text-[#647896]">{summary}</div>}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EAF3FF] px-3 py-1 text-xs font-bold text-[#1479FF]">
          {open ? 'Hide' : 'Details'}
          <ChevronDown
            className={cn('h-3.5 w-3.5 transition-transform duration-150', open && 'rotate-180')}
          />
        </span>
      </Collapsible.Trigger>
      <Collapsible.Content className="border-t border-[#E3ECF7] bg-[#F8FBFF] px-5 py-4 text-xs leading-relaxed text-[#425470]">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#C7D8EE] bg-[#F7FAFF] px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF3FF] text-[#1479FF]">
        {icon}
      </div>
      <div className="mt-3 text-sm font-bold text-[#0F1B33]">{title}</div>
      <p className="mt-1 max-w-sm text-xs text-[#647896]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/**
 * Staggered entrance card wrapper (respects prefers-reduced-motion).
 */
export function MotionCard({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  const reduced = useReducedMotion()
  if (reduced) {
    return <div className={className}>{children}</div>
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

export function formatAreaLabel(areaId: string | null | undefined): string {
  if (!areaId) return '—'
  const upper = areaId.toUpperCase()
  if (upper.includes('A1') || upper.includes('NORTH')) return 'North Sector (A1)'
  if (upper.includes('A2') || upper.includes('EAST')) return 'East Sector (A2)'
  if (upper.includes('A3') || upper.includes('WEST')) return 'West Sector (A3)'
  if (upper.includes('A4') || upper.includes('SOUTH')) return 'South Tail (A4)'
  return areaId
}
