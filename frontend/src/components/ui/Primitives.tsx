import type { ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Slider from '@radix-ui/react-slider'
import * as Switch from '@radix-ui/react-switch'
import * as Tabs from '@radix-ui/react-tabs'
import * as Tooltip from '@radix-ui/react-tooltip'
import { HelpCircle, X } from 'lucide-react'

/** Plain-English glossary for non-hydraulic hackathon judges. */
export const HYDRAULIC_GLOSSARY: Record<string, string> = {
  MNF: 'Minimum Night Flow — the traditional water-utility method that flags leaks whenever the day’s lowest flow crosses a fixed threshold. It fails in intermittent schedules because rooftop tank refilling shifts daily minimum flow.',
  CUSUM: 'Cumulative Sum change-point tracker — sums persistent excess inflow across the pressurized window so real leaks build a steep signal while brief household demand spikes cancel out.',
  FAVAD: 'Fixed and Variable Area Discharges (Q ∝ P^N₁) — physical law showing that lowering excess pipe pressure cuts leak outflow proportionally while keeping taps supplied.',
  FSM: '4-Phase Hydraulic Finite State Machine — detects OFF_EMPTY, FILLING_SURGE (guard window), PRESSURIZED, and DRAINING straight from telemetry, even when manual valve schedules drift ±15 min.',
  NRW: 'Non-Revenue Water — treated water pumped into a zone that is lost to pipe leakage before reaching metered customers.',
  DMA: 'District Metered Area — an isolated city neighborhood zone monitored by a single inlet flow meter and pressure-reducing valve (PRV).',
  PRV: 'Pressure Reducing Valve — regulates water head entering a DMA to reduce pipe bursts and background leakage while protecting minimum tail-end tap pressure (≥ 12 m).',
}

export function TermHint({
  term,
  explanation,
  children,
}: {
  term: string
  explanation?: string
  children?: ReactNode
}) {
  const copy = explanation ?? HYDRAULIC_GLOSSARY[term] ?? term
  return (
    <Tooltip.Root delayDuration={180}>
      <Tooltip.Trigger asChild>
        <span className="inline-flex cursor-help items-center gap-1 border-b border-dotted border-white/25 text-inherit hover:border-[#22D3EE] hover:text-white">
          {children ?? term}
          <HelpCircle className="h-3.5 w-3.5 text-[#A3B1C6]" />
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={6}
          className="z-[100] max-w-xs rounded-lg border border-white/12 bg-[#171E30] px-3 py-2 text-[13px] leading-relaxed text-[#E2E8F0] shadow-2xl"
        >
          <div className="mb-0.5 font-mono-num text-xs font-semibold text-[#22D3EE]">{term}</div>
          {copy}
          <Tooltip.Arrow className="fill-[#171E30]" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export function RadixSlider({
  value,
  min,
  max,
  step,
  onValueChange,
  ariaLabel,
  accent = 'cyan',
}: {
  value: number
  min: number
  max: number
  step: number
  onValueChange: (next: number) => void
  ariaLabel: string
  accent?: 'cyan' | 'rose' | 'amber'
}) {
  const rangeColor =
    accent === 'rose'
      ? 'bg-[#F43F5E]'
      : accent === 'amber'
        ? 'bg-[#FBBF24]'
        : 'bg-[#22D3EE]'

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
      <Slider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-white/10">
        <Slider.Range className={`absolute h-full ${rangeColor}`} />
      </Slider.Track>
      <Slider.Thumb className="block h-4.5 w-4.5 cursor-pointer rounded-full border-2 border-[#090C12] bg-[#F8FAFC] shadow-[0_0_0_3px_rgba(34,211,238,0.28)] transition hover:scale-110 focus:outline-none focus:ring-2 focus:ring-[#22D3EE]" />
    </Slider.Root>
  )
}

export function RadixSwitch({
  checked,
  onCheckedChange,
  label,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13px] text-[#A3B1C6]">
      <Switch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="relative h-5 w-9 rounded-full border border-white/10 bg-white/10 transition data-[state=checked]:bg-[#22D3EE]/85"
      >
        <Switch.Thumb className="block h-3.5 w-3.5 translate-x-0.5 rounded-full bg-white transition-transform data-[state=checked]:translate-x-[18px]" />
      </Switch.Root>
      <span>{label}</span>
    </label>
  )
}

export function SegmentedTabs<T extends string>({
  value,
  onValueChange,
  options,
}: {
  value: T
  onValueChange: (val: T) => void
  options: { value: T; label: string; icon?: ReactNode }[]
}) {
  return (
    <Tabs.Root value={value} onValueChange={(v) => onValueChange(v as T)}>
      <Tabs.List className="inline-flex rounded-lg border border-white/10 bg-[#090C12] p-0.5">
        {options.map((opt) => (
          <Tabs.Trigger
            key={opt.value}
            value={opt.value}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium text-[#A3B1C6] transition hover:text-white data-[state=active]:bg-[#171E30] data-[state=active]:text-[#F8FAFC] data-[state=active]:shadow-sm"
          >
            {opt.icon}
            {opt.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs.Root>
  )
}

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed bottom-3 right-3 top-3 z-[90] flex w-[min(420px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#101522]/96 shadow-2xl backdrop-blur-xl focus:outline-none">
          <div className="flex items-start justify-between gap-3 border-b border-white/8 px-5 py-4">
            <div>
              <Dialog.Title className="font-mono-num text-base font-semibold text-[#F8FAFC]">
                {title}
              </Dialog.Title>
              {subtitle && (
                <Dialog.Description className="mt-0.5 text-[13px] text-[#A3B1C6]">
                  {subtitle}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="rounded-lg border border-white/10 bg-[#171E30] p-1.5 text-[#A3B1C6] transition hover:text-white"
                aria-label="Close inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
