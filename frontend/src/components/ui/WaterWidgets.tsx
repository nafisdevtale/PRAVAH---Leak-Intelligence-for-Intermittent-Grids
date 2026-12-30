import { useEffect, useId, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, Calendar, CheckCircle2, Clock } from 'lucide-react'
import { cn } from '../../lib/cn'
import { formatLiveWallClock, getSimulationDate } from '../../lib/datetime'
import { AnimatedMetric } from './Primitives'

/**
 * 1. Animated Liquid Water Tank Cylinder (Inspired by Reference Image 5 — Balance Water Control).
 * Displays a rounded glass-like cylinder filled with smoothly swaying dual-layer SVG water waves.
 */
export function LiquidTankCylinder({
  percent,
  label,
  sublabel,
  tone = 'water',
  height = 156,
  compact = false,
  onClick,
  active = false,
}: {
  percent: number
  label: string
  sublabel?: string
  tone?: 'water' | 'ok' | 'warn' | 'crit'
  height?: number
  compact?: boolean
  onClick?: () => void
  active?: boolean
}) {
  const uid = useId().replace(/:/g, '')
  const clamped = Math.max(4, Math.min(96, percent))
  // Y level inside 0..160 SVG coordinate box (higher percent => lower y)
  const fillTopY = 160 - (clamped / 100) * 144

  const palette = {
    water: { top: '#38BDF8', bottom: '#0D6EFD', back: '#7DD3FC', badge: '#005CE6' },
    ok: { top: '#34D399', bottom: '#059669', back: '#6EE7B7', badge: '#047857' },
    warn: { top: '#FBBF24', bottom: '#D97706', back: '#FDE68A', badge: '#B45309' },
    crit: { top: '#FB7185', bottom: '#E11D48', back: '#FDA4AF', badge: '#BE123C' },
  }[tone]

  const Wrapper = onClick ? 'button' : 'div'

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'group flex flex-col items-center text-center transition-all',
        onClick && 'cursor-pointer rounded-2xl p-2 hover:bg-[#F2F7FF]',
        active && 'bg-[#EAF3FF] ring-1 ring-[#1479FF]/40'
      )}
    >
      <div
        className="relative w-full overflow-hidden rounded-[22px] border border-[#DCE8F8] bg-gradient-to-b from-[#F4F8FE] to-[#EAF2FC] shadow-inner"
        style={{ height, maxWidth: compact ? 92 : 120 }}
      >
        {/* Neck notch subtle highlight at top */}
        <div className="pointer-events-none absolute left-1/2 top-1.5 z-10 h-1.5 w-8 -translate-x-1/2 rounded-full bg-white/80" />

        <svg
          viewBox="0 0 120 160"
          preserveAspectRatio="none"
          className="h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`liq-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.top} />
              <stop offset="100%" stopColor={palette.bottom} />
            </linearGradient>
            <clipPath id={`clip-${uid}`}>
              <rect x="0" y="0" width="120" height="160" rx="20" />
            </clipPath>
          </defs>

          <g clipPath={`url(#clip-${uid})`}>
            {/* Back translucent wave */}
            <g className="liquid-wave-back">
              <path
                d={`M 0 ${fillTopY + 3} Q 30 ${fillTopY - 7} 60 ${fillTopY + 3} T 120 ${fillTopY + 3} T 180 ${fillTopY + 3} T 240 ${fillTopY + 3} L 240 200 L 0 200 Z`}
                fill={palette.back}
                fillOpacity="0.55"
              />
            </g>

            {/* Front rich gradient wave */}
            <g className="liquid-wave-front">
              <path
                d={`M 0 ${fillTopY} Q 30 ${fillTopY + 9} 60 ${fillTopY} T 120 ${fillTopY} T 180 ${fillTopY} T 240 ${fillTopY} L 240 200 L 0 200 Z`}
                fill={`url(#liq-${uid})`}
              />
            </g>

            {/* Glass reflection sheen */}
            <rect x="10" y="14" width="12" height="132" rx="6" fill="#FFFFFF" fillOpacity="0.18" />
          </g>
        </svg>

        {/* Crisp pill readout inside the cylinder */}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <span
            className="rounded-lg px-2 py-0.5 font-mono-num text-[12px] font-bold text-white shadow-sm"
            style={{ backgroundColor: 'rgba(15, 27, 51, 0.34)', backdropFilter: 'blur(4px)' }}
          >
            {Math.round(percent)}%
          </span>
        </div>
      </div>

      <div className="mt-2.5 text-xs font-bold text-[#0F1B33]">{label}</div>
      {sublabel && (
        <div className="mt-0.5 font-mono-num text-[11px] font-medium text-[#647896]">
          {sublabel}
        </div>
      )}
    </Wrapper>
  )
}

/**
 * 2. Iconic Cobalt-Blue / Semantic Hero Arc Gauge Card (Inspired by Reference Image 1 — Water pH Card).
 */
export function CobaltHeroArcCard({
  title,
  pillText,
  subtitle,
  valueText,
  unitText,
  percent,
  tone = 'cobalt',
  footer,
}: {
  title: string
  pillText: string
  subtitle: string
  valueText: string
  unitText?: string
  percent: number
  tone?: 'cobalt' | 'coral' | 'emerald'
  footer?: ReactNode
}) {
  const clamped = Math.max(0, Math.min(100, percent))
  // Semi-circle radius=66 centered at (90, 92) -> arc length = PI * 66 ≈ 207.35
  const r = 66
  const arcLen = Math.PI * r
  const dashOffset = arcLen * (1 - clamped / 100)

  const cardClass =
    tone === 'coral'
      ? 'coral-hero-card'
      : tone === 'emerald'
        ? 'emerald-hero-card'
        : 'cobalt-hero-card'

  const pillColor =
    tone === 'coral'
      ? 'text-[#E11D48]'
      : tone === 'emerald'
        ? 'text-[#059669]'
        : 'text-[#0D6EFD]'

  return (
    <div className={cn(cardClass, 'relative overflow-hidden p-5')}>
      {/* Subtle decorative radial light */}
      <div
        className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 70%)' }}
      />

      <div className="relative z-10 flex items-center justify-center gap-2.5">
        <span className="font-display text-[17px] font-bold tracking-tight text-white">
          {title}
        </span>
        <span
          className={cn(
            'rounded-full bg-white px-2.5 py-0.5 font-mono-num text-xs font-extrabold shadow-sm',
            pillColor
          )}
        >
          {pillText}
        </span>
      </div>

      <p className="relative z-10 mx-auto mt-1.5 max-w-[240px] text-center text-xs leading-relaxed text-white/85">
        {subtitle}
      </p>

      {/* Bold Semi-Circle White Arc Gauge */}
      <div className="relative mx-auto mt-3 flex max-w-[220px] flex-col items-center">
        <svg viewBox="0 0 180 108" className="w-full overflow-visible" aria-hidden="true">
          {/* Background translucent white track */}
          <path
            d="M 24 92 A 66 66 0 0 1 156 92"
            fill="none"
            stroke="rgba(255,255,255,0.26)"
            strokeWidth="22"
            strokeLinecap="butt"
          />
          {/* Pure white active progress arc */}
          <path
            d="M 24 92 A 66 66 0 0 1 156 92"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="22"
            strokeLinecap="butt"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        </svg>

        <div className="-mt-11 text-center">
          <div className="font-mono-num text-[28px] font-extrabold leading-none tracking-tight text-white">
            {valueText}
          </div>
          {unitText && (
            <div className="mt-1.5 text-[12px] font-medium text-white/90">{unitText}</div>
          )}
        </div>
      </div>

      {footer && <div className="relative z-10 mt-4">{footer}</div>}
    </div>
  )
}

/**
 * 3. Tactile Radial Tick-Marked Dial Gauge (Inspired by Reference Image 1 `Pressure 1012` + Image 5 `Pressure 16/122`).
 */
export function RadialDialGauge({
  value,
  min,
  max,
  decimals = 2,
  unit,
  label,
  tone = 'water',
  size = 154,
}: {
  value: number
  min: number
  max: number
  decimals?: number
  unit: string
  label?: string
  tone?: 'water' | 'ok' | 'warn' | 'crit'
  size?: number
}) {
  const uid = useId().replace(/:/g, '')
  const ratio = Math.max(0, Math.min(1, (value - min) / Math.max(0.001, max - min)))

  // 260-degree sweep from 140deg to 400deg
  const startDeg = 140
  const sweepDeg = 260
  const endDeg = startDeg + sweepDeg * ratio

  const cx = 80
  const cy = 80
  const r = 56
  const polar = (deg: number, rad: number) => {
    const rads = ((deg - 90) * Math.PI) / 180
    return { x: cx + rad * Math.cos(rads), y: cy + rad * Math.sin(rads) }
  }

  const arcPath = (fromDeg: number, toDeg: number, rad: number) => {
    const start = polar(fromDeg, rad)
    const end = polar(toDeg, rad)
    const largeArc = toDeg - fromDeg > 180 ? 1 : 0
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${rad} ${rad} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
  }

  const colors = {
    water: { start: '#00B8F4', end: '#1479FF', text: '#0F1B33', glow: '#1479FF' },
    ok: { start: '#34D399', end: '#059669', text: '#059669', glow: '#10B981' },
    warn: { start: '#FBBF24', end: '#D97706', text: '#C26A00', glow: '#F59E0B' },
    crit: { start: '#FB7185', end: '#E11D48', text: '#E11D48', glow: '#F43F5E' },
  }[tone]

  // 36 radial perimeter ticks (Reference Image 1 style)
  const ticks = Array.from({ length: 37 }, (_, i) => {
    const deg = startDeg + (i / 36) * sweepDeg
    const active = deg <= endDeg + 0.5
    const inner = polar(deg, 65)
    const outer = polar(deg, i % 6 === 0 ? 73 : 70)
    return { inner, outer, active, major: i % 6 === 0 }
  })

  const knob = polar(endDeg, r)

  return (
    <div className="relative inline-flex flex-col items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 160 160" className="h-full w-full">
        <defs>
          <linearGradient id={`dial-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={colors.start} />
            <stop offset="100%" stopColor={colors.end} />
          </linearGradient>
        </defs>

        {/* Radial tick marks */}
        {ticks.map((t, idx) => (
          <line
            key={idx}
            x1={t.inner.x}
            y1={t.inner.y}
            x2={t.outer.x}
            y2={t.outer.y}
            stroke={t.active ? colors.end : '#D6E2F2'}
            strokeWidth={t.major ? 2 : 1.3}
            strokeLinecap="round"
          />
        ))}

        {/* Track arc */}
        <path
          d={arcPath(startDeg, startDeg + sweepDeg, r)}
          fill="none"
          stroke="#EAF1FA"
          strokeWidth="10"
          strokeLinecap="round"
        />

        {/* Active colored gradient arc */}
        {ratio > 0.01 && (
          <path
            d={arcPath(startDeg, endDeg, r)}
            fill="none"
            stroke={`url(#dial-${uid})`}
            strokeWidth="10"
            strokeLinecap="round"
          />
        )}

        {/* Luminous endpoint knob */}
        <circle
          cx={knob.x}
          cy={knob.y}
          r="6"
          fill="#FFFFFF"
          stroke={colors.end}
          strokeWidth="3"
        />
      </svg>

      {/* Center Readout */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-2.5 text-center">
        <AnimatedMetric
          value={value}
          decimals={decimals}
          className="text-[24px] font-extrabold leading-none tracking-tight text-[#0F1B33]"
        />
        <span className="mt-1 text-[10.5px] font-medium text-[#647896]">{unit}</span>
      </div>
      {label && (
        <div className="pointer-events-none absolute bottom-1 left-0 right-0 flex justify-center">
          <span
            className="rounded-full bg-[#F6F9FE] px-2 py-0.5 text-[10.5px] font-extrabold tracking-tight ring-1 ring-[#E3ECF7]"
            style={{ color: colors.text }}
          >
            {label}
          </span>
        </div>
      )}
    </div>
  )
}

/**
 * 4. Thick Rounded Circular Donut Metric Card (Inspired by Reference Image 2 & Image 4).
 */
export function CircularDonutMetric({
  percent,
  title,
  subtitle,
  tone = 'water',
}: {
  percent: number
  title: string
  subtitle?: string
  tone?: 'water' | 'ok' | 'warn' | 'crit'
}) {
  const clamped = Math.max(0, Math.min(100, percent))
  const r = 42
  const c = 2 * Math.PI * r
  const offset = c * (1 - clamped / 100)

  const colorMap = {
    water: { stroke: '#1479FF', text: '#005CE6', bg: '#EAF3FF' },
    ok: { stroke: '#10B981', text: '#059669', bg: '#E8FBF3' },
    warn: { stroke: '#F59E0B', text: '#C26A00', bg: '#FFF6E6' },
    crit: { stroke: '#F43F5E', text: '#E11D48', bg: '#FFEDF1' },
  }[tone]

  return (
    <div className="aqua-card-hover flex flex-col items-center p-5 text-center">
      <div className="relative h-28 w-28">
        <svg viewBox="0 0 104 104" className="h-full w-full -rotate-90">
          <circle cx="52" cy="52" r={r} fill="none" stroke="#EDF3FA" strokeWidth="11" />
          <circle
            cx="52"
            cy="52"
            r={r}
            fill="none"
            stroke={colorMap.stroke}
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-mono-num text-xl font-extrabold" style={{ color: colorMap.text }}>
            {percent.toFixed(percent % 1 === 0 ? 0 : 1)}%
          </span>
        </div>
      </div>
      <div className="mt-3 text-[13.5px] font-bold text-[#0F1B33]">{title}</div>
      {subtitle && <div className="mt-0.5 text-xs text-[#647896]">{subtitle}</div>}
    </div>
  )
}

/**
 * 5. Crisp Inline KPI Sparkline (Curve or Mini Pill Bars — Inspired by Reference Image 2).
 */
export function MiniSparkline({
  values,
  kind = 'line',
  color = '#1479FF',
}: {
  values: number[]
  kind?: 'line' | 'bars'
  color?: string
}) {
  if (values.length === 0) return null
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const span = Math.max(max - min, 0.001)

  if (kind === 'bars') {
    return (
      <svg viewBox="0 0 64 26" className="h-6 w-16 shrink-0" aria-hidden="true">
        {values.map((v, idx) => {
          const norm = Math.max(0.18, (v - min) / span)
          const h = norm * 22
          const x = idx * (64 / values.length) + 2
          const w = Math.max(4, 64 / values.length - 4)
          return (
            <rect
              key={idx}
              x={x}
              y={25 - h}
              width={w}
              height={h}
              rx={w / 2}
              fill={color}
              fillOpacity={idx === values.length - 1 ? 1 : 0.45 + (idx / values.length) * 0.45}
            />
          )
        })}
      </svg>
    )
  }

  const pts = values.map((v, idx) => {
    const x = values.length === 1 ? 32 : 3 + (idx / (values.length - 1)) * 58
    const y = 23 - ((v - min) / span) * 19
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const lastPt = pts[pts.length - 1].split(',')

  return (
    <svg viewBox="0 0 64 26" className="h-6 w-16 shrink-0 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(' ')}
      />
      <circle cx={lastPt[0]} cy={lastPt[1]} r="3" fill="#FFFFFF" stroke={color} strokeWidth="2" />
    </svg>
  )
}

/**
 * 6. Interactive Horizontal Day Strip (Inspired by Reference Image 5 Calendar Bar).
 * Lets any user tap seamlessly between unseen test days (Days 17–21) with instant visual status.
 */
export interface DayStripItem {
  day: number
  leakCount: number
  totalLossLDay: number
  activeLeak: boolean
}

export function DayStripBar({
  items,
  selectedDay,
  onSelectDay,
  contextLabel,
  trainStartIso,
}: {
  items: DayStripItem[]
  selectedDay: number
  onSelectDay: (day: number) => void
  contextLabel?: string
  trainStartIso?: string
}) {
  const reduced = useReducedMotion()

  return (
    <div className="aqua-card flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1B33]">
          <Calendar className="h-3.5 w-3.5 text-[#1479FF]" />
          Test Schedule
        </span>
        <span className="rounded-full bg-[#EAF3FF] px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#1479FF]">
          {contextLabel ?? 'Unseen Days 17–21'}
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Select unseen test day"
        className="grid grid-cols-5 gap-1.5 sm:flex sm:items-center sm:gap-2"
      >
        {items.map((item) => {
          const selected = item.day === selectedDay
          const simDate = getSimulationDate(item.day, trainStartIso)
          return (
            <button
              key={item.day}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onSelectDay(item.day)}
              className={cn(
                'relative flex flex-col items-center justify-center rounded-2xl px-2 py-2 text-center transition-colors sm:min-w-[104px] sm:px-3.5',
                selected
                  ? 'text-white'
                  : 'bg-[#F6F9FE] text-[#425470] hover:bg-[#EAF3FF] hover:text-[#0F1B33]'
              )}
            >
              {selected && (
                <motion.span
                  layoutId={reduced ? undefined : 'day-strip-pill'}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[#1479FF] to-[#005CE6]"
                  style={{ boxShadow: '0 8px 18px -6px rgba(20, 121, 255, 0.55)' }}
                />
              )}
              <span
                className={cn(
                  'relative z-10 text-[10px] font-bold uppercase tracking-wider',
                  selected ? 'text-white/80' : 'text-[#788AA4]'
                )}
              >
                {simDate.weekdayShort} · {simDate.monthDay}
              </span>
              <span className="relative z-10 mt-0.5 flex items-center gap-1 font-mono-num text-xs font-extrabold">
                Day {item.day}
              </span>
              <span
                className={cn(
                  'relative z-10 mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold',
                  selected
                    ? 'text-white/90'
                    : item.activeLeak
                      ? 'text-[#E11D48]'
                      : 'text-[#059669]'
                )}
              >
                {item.activeLeak ? (
                  <>
                    <AlertTriangle className="h-2.5 w-2.5" />
                    <span className="hidden sm:inline">
                      {item.leakCount} {item.leakCount === 1 ? 'leak' : 'leaks'}
                    </span>
                    <span className="sm:hidden">{item.leakCount}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span>Clear</span>
                  </>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * 7. Structured 12-hour AM/PM Live Operator Console Clock.
 */
export function LiveSystemClock({ className }: { className?: string }) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const fmt = formatLiveWallClock(now)

  return (
    <div
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-[#E3ECF7] bg-[#F6FAFF] px-3 text-[11.5px] whitespace-nowrap',
        className
      )}
      title={`Local operator clock (${fmt.dateShort} · ${fmt.timeWithSeconds} ${fmt.tzShort})`}
      aria-label={`Current time ${fmt.timeWithSeconds}, ${fmt.dateShort}`}
    >
      <Clock className="h-3.5 w-3.5 shrink-0 text-[#1479FF]" />
      <span className="font-mono-num font-extrabold text-[#0F1B33]">{fmt.timeWithSeconds}</span>
      <span className="h-3 w-px bg-[#DCE7F7]" aria-hidden="true" />
      <span className="font-semibold text-[#526582]">{fmt.dateShort}</span>
    </div>
  )
}
