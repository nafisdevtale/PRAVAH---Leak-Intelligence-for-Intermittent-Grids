import { useEffect, useLayoutEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import type { DemoBundle } from '../types/pravah'
import { usePravahStore, type ConcreteZone } from '../store/usePravahStore'
import { cn } from '../lib/cn'
import { formatAreaLabel } from './ui/Primitives'

interface TourStep {
  id: string
  route: string
  zone?: ConcreteZone
  day?: number
  targetAttr: string
  badge: string
  title: string
  message: (bundle: DemoBundle) => string
  tip: (bundle: DemoBundle) => string
  placement: 'left' | 'right'
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    route: '/',
    zone: 'DMA-2',
    day: 18,
    targetAttr: 'district-tanks',
    badge: '1 of 4 · Daily Check',
    title: 'See Every Neighborhood at a Glance',
    message: () =>
      'Each tank represents one city neighborhood. Blue or green means water is flowing normally; red warns that a hidden pipe leak is draining water.',
    tip: () => 'Tip: Click any neighborhood tank to focus it on the map.',
    placement: 'right',
  },
  {
    id: 'leak-vs-refill',
    route: '/map',
    zone: 'DMA-2',
    day: 18,
    targetAttr: 'map-verdict',
    badge: '2 of 4 · Real Leak vs. False Alarm',
    title: 'Spot Broken Pipes Without False Alarms',
    message: (bundle) => {
      const wf = bundle.test_cycle_waveforms.find(
        (w) => w.dma_id === 'DMA-2' && w.day_index === 18
      )
      return `Morning rooftop tank refills look noisy on old monitors. PRAVAH checks whether extra water keeps draining after tanks are full—pinpointing ${formatAreaLabel(wf?.top1_area_id)} in red.`
    },
    tip: () => 'Try toggling between "Normal Morning" and "Active Leak" below, or hit Animate Flow.',
    placement: 'left',
  },
  {
    id: 'fix-list',
    route: '/repairs',
    targetAttr: 'repair-top-list',
    badge: '3 of 4 · Crew Dispatch',
    title: 'Know Exactly Where to Send Crews First',
    message: (bundle) => {
      const top = bundle.ranked_inspection_list[0]
      return `All ${bundle.ranked_inspection_list.length} confirmed leaks are sorted by daily water lost. Right now #1 is ${formatAreaLabel(top?.top1_suspect_area)} (${Math.round(top?.est_leak_volume_l_day ?? 60847).toLocaleString()} L/day).`
    },
    tip: () => 'Click "Locate" on any leak row to jump directly to that street pipe.',
    placement: 'right',
  },
  {
    id: 'save-water',
    route: '/pressure',
    targetAttr: 'pressure-first-dial',
    badge: '4 of 4 · Save Water Safely',
    title: 'Cut Water Waste Before Digging',
    message: (bundle) => {
      const saved = bundle.prv_recommendations.reduce(
        (s, r) => s + r.estimated_water_saved_l_day,
        0
      )
      return `Even before repairs start, gently lowering inlet valve pressure saves ${Math.round(saved).toLocaleString()} liters every day—while keeping upstairs taps safely above 12 m.`
    },
    tip: () => 'Drag the pressure slider left or right to test water savings live!',
    placement: 'right',
  },
]

interface RectBox {
  top: number
  left: number
  width: number
  height: number
}

export function GuidedDemoBar({ bundle }: { bundle: DemoBundle }) {
  const {
    demoOpen,
    demoStep,
    goToDemoStep,
    closeDemo,
    focusZoneDay,
    activeZone,
    selectedDay,
    setIsPlaying,
    setReplayStep,
  } = usePravahStore()
  const navigate = useNavigate()
  const location = useLocation()

  const safeStep = Math.max(0, Math.min(TOUR_STEPS.length - 1, demoStep))
  const step = TOUR_STEPS[safeStep]
  const [spotRect, setSpotRect] = useState<RectBox | null>(null)

  // Synchronize route + scenario when step changes
  useEffect(() => {
    if (!demoOpen) return
    if (step.zone && step.day) focusZoneDay(step.zone, step.day)
    if (location.pathname !== step.route) navigate(step.route)
  }, [demoOpen, safeStep, step.route, step.zone, step.day, location.pathname, navigate, focusZoneDay])

  // Escape key closes tour
  useEffect(() => {
    if (!demoOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDemo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [demoOpen, closeDemo])

  // Track highlighted spotlight element position cleanly on scroll/resize/step transition
  useLayoutEffect(() => {
    if (!demoOpen) {
      setSpotRect(null)
      return
    }

    let rafId = 0
    let ro: ResizeObserver | null = null

    const measure = () => {
      const el = document.querySelector(`[data-tour-target="${step.targetAttr}"]`) as HTMLElement | null
      if (!el) {
        setSpotRect(null)
        return
      }
      const r = el.getBoundingClientRect()
      const headerSafeTop = 74
      if (r.width > 0 && r.height > 0 && r.bottom > headerSafeTop + 24 && r.top < window.innerHeight - 24) {
        const clampedTop = Math.max(headerSafeTop, r.top - 6)
        const clampedBottom = Math.min(window.innerHeight - 10, r.bottom + 6)
        setSpotRect({
          top: clampedTop,
          left: Math.max(8, r.left - 6),
          width: Math.min(window.innerWidth - 16, r.width + 12),
          height: Math.max(56, clampedBottom - clampedTop),
        })
      } else {
        setSpotRect(null)
      }
    }

    const bringTargetIntoView = () => {
      const el = document.querySelector(`[data-tour-target="${step.targetAttr}"]`) as HTMLElement | null
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.top < 80 || rect.bottom > window.innerHeight - 120) {
        const targetY = window.scrollY + rect.top - 86
        window.scrollTo({ top: Math.max(0, targetY), behavior: 'auto' })
      }
      measure()
      if (!ro && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => measure())
        ro.observe(el)
      }
    }

    const t1 = window.setTimeout(bringTargetIntoView, 60)
    const t2 = window.setTimeout(bringTargetIntoView, 280)

    const onUpdate = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(measure)
    }

    window.addEventListener('scroll', onUpdate, true)
    window.addEventListener('resize', onUpdate)

    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      ro?.disconnect()
      cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onUpdate, true)
      window.removeEventListener('resize', onUpdate)
    }
  }, [demoOpen, safeStep, step.targetAttr, location.pathname])

  if (!demoOpen) return null

  const isFirst = safeStep === 0
  const isLast = safeStep === TOUR_STEPS.length - 1
  const isViewingNormal = activeZone === 'DMA-1' && selectedDay === 20

  return (
    <>
      {/* Subtle Spotlight Ring Around the Highlighted Feature (never clips top header) */}
      {spotRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-20 rounded-[26px] border-[3px] border-[#1479FF] transition-opacity duration-150"
          style={{
            top: spotRect.top,
            left: spotRect.left,
            width: spotRect.width,
            height: spotRect.height,
            boxShadow: '0 0 0 6px rgba(20, 121, 255, 0.16), 0 18px 40px -10px rgba(20, 121, 255, 0.35)',
          }}
        />
      )}

      {/* Friendly Compact Walkthrough Coach Card — positioned opposite spotlighted element */}
      <div
        role="region"
        aria-label="Interactive product tour"
        className={cn(
          'fixed bottom-4 z-50 w-[min(calc(100vw-2rem),376px)] overflow-hidden rounded-3xl border border-[#BFD7FA] bg-white shadow-2xl',
          step.placement === 'left' ? 'left-4 lg:left-[264px]' : 'right-4'
        )}
        style={{ boxShadow: '0 22px 54px -12px rgba(15, 27, 51, 0.25)' }}
      >
        {/* Clean Friendly Top Strip */}
        <div
          className="flex items-center justify-between px-4 py-3 text-white"
          style={{ background: 'linear-gradient(135deg, #1479FF 0%, #0088FF 100%)' }}
        >
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-white" />
            <span className="text-xs font-extrabold">{step.badge}</span>
          </div>
          <button
            type="button"
            onClick={closeDemo}
            className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-white/30"
            aria-label="Close tour"
          >
            Skip
            <X className="h-3 w-3" />
          </button>
        </div>

        {/* Conversational Guidance */}
        <div className="p-4">
          <h3 className="font-display text-[16px] font-extrabold leading-snug text-[#0F1B33]">
            {step.title}
          </h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#425470]">{step.message(bundle)}</p>

          {/* Interactive Try-It Buttons Directly on Step 2! */}
          {step.id === 'leak-vs-refill' && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => focusZoneDay('DMA-1', 20)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition-colors',
                  isViewingNormal
                    ? 'bg-[#10B981] text-white'
                    : 'bg-[#E8FBF3] text-[#059669] hover:bg-[#D1FAE5]'
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Try Normal Morning
              </button>
              <button
                type="button"
                onClick={() => focusZoneDay('DMA-2', 18)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition-colors',
                  !isViewingNormal
                    ? 'bg-[#F43F5E] text-white'
                    : 'bg-[#FFEDF1] text-[#E11D48] hover:bg-[#FFE4E6]'
                )}
              >
                See Leak Day
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayStep(0)
                  setIsPlaying(true)
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#EAF3FF] px-3 py-1.5 text-[11.5px] font-bold text-[#1479FF] hover:bg-[#DCEBFF]"
              >
                <Play className="h-3 w-3" />
                Animate Flow
              </button>
            </div>
          )}

          {/* Friendly Hint Box */}
          <div className="mt-3 flex items-start gap-2 rounded-2xl bg-[#F5F9FF] px-3 py-2 text-[11.5px] font-medium text-[#385074]">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1479FF]" />
            <span>{step.tip(bundle)}</span>
          </div>

          {/* Simple Dot Progress + Back / Next */}
          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="group" aria-label="Tour steps">
              {TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => goToDemoStep(idx)}
                  aria-label={`Go to step ${idx + 1}: ${s.title}`}
                  className={cn(
                    'h-2 rounded-full transition-all',
                    idx === safeStep
                      ? 'w-6 bg-[#1479FF]'
                      : idx < safeStep
                        ? 'w-2 bg-[#7CC0FF]'
                        : 'w-2 bg-[#DCE7F7] hover:bg-[#B2CEF5]'
                  )}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => goToDemoStep(safeStep - 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DCE7F7] bg-white px-3 py-1.5 text-xs font-bold text-[#425470] hover:bg-[#F2F7FF]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              )}

              {isLast ? (
                <>
                  <button
                    type="button"
                    onClick={() => goToDemoStep(0)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DCE7F7] bg-white px-3 py-1.5 text-xs font-bold text-[#425470] hover:bg-[#F2F7FF]"
                    title="Restart tour"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={closeDemo}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#10B981] px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[#059669]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Got It!
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => goToDemoStep(safeStep + 1)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1479FF] px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[#005CE6]"
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
