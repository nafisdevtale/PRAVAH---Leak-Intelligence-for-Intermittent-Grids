import { useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Compass, RotateCcw, X } from 'lucide-react'
import { usePravahStore, type ConcreteZone } from '../store/usePravahStore'
import type { DemoBundle } from '../types/pravah'

interface GuidedDemoBarProps {
  bundle: DemoBundle
}

interface TourStep {
  id: string
  label: string
  title: string
  body: string
  metricHighlight: string
  route: string
  zone?: ConcreteZone
  day?: number
}

export function GuidedDemoBar({ bundle }: GuidedDemoBarProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { demoOpen, demoStep, goToDemoStep, closeDemo, focusZoneDay } = usePravahStore()

  const steps: TourStep[] = useMemo(() => {
    const cleanFalseAlarm =
      bundle.mnf_vs_pravah_test_cycles.find((c) => !c.has_leak && c.mnf_pred_leak) ??
      bundle.mnf_vs_pravah_test_cycles.find((c) => !c.has_leak)
    const activeLeak =
      bundle.mnf_vs_pravah_test_cycles.find(
        (c) => c.dma_id === 'DMA-2' && c.day_index === 18
      ) ?? bundle.mnf_vs_pravah_test_cycles.find((c) => c.has_leak)

    const leakEvent = bundle.localized_events.find(
      (e) => e.dma_id === activeLeak?.dma_id && e.day_index === activeLeak?.day_index
    )

    const queue = bundle.ranked_inspection_list
    const totalLossLDay = queue.reduce((s, i) => s + i.est_leak_volume_l_day, 0)
    const totalSavedLDay = bundle.prv_recommendations.reduce(
      (s, r) => s + r.estimated_water_saved_l_day,
      0
    )
    const totalSavedM3 = bundle.prv_recommendations.reduce(
      (s, r) => s + r.estimated_water_saved_m3_month,
      0
    )

    const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
    const prv = bundle.benchmark_comparison.pravah_engine
    const loc = prv.localization

    return [
      {
        id: 'normal-cycle',
        label: '1 · Normal Cycle',
        title: 'Normal Tank-Fill Surge Without False Alarms',
        body: `On ${cleanFalseAlarm?.dma_id ?? 'DMA-1'} Day ${cleanFalseAlarm?.day_index ?? 20}, heavy household tank filling elevates minimum flow (MNF z=${cleanFalseAlarm?.mnf_z_score.toFixed(2) ?? '2.03'}) and triggers a false alarm under single-day MNF. PRAVAH tracks the expected fill-decay curve and remains All Clear.`,
        metricHighlight: `MNF: False Alarm · PRAVAH: All Clear (CUSUM ${cleanFalseAlarm?.pravah_cusum_peak.toFixed(1) ?? '1.0'})`,
        route: '/map',
        zone: (cleanFalseAlarm?.dma_id as ConcreteZone) ?? 'DMA-1',
        day: cleanFalseAlarm?.day_index ?? 20,
      },
      {
        id: 'leak-evidence',
        label: '2 · Leak Evidence',
        title: 'Sustained Excess Inflow During Pressurized Supply',
        body: `On ${activeLeak?.dma_id ?? 'DMA-2'} Day ${activeLeak?.day_index ?? 18}, measured inflow stays persistently above the clean tank-fill baseline (+${activeLeak?.pravah_excess_flow_lps.toFixed(2) ?? '4.15'} L/s). CUSUM accumulates through steady supply, confirming an active leak.`,
        metricHighlight: `Confidence ${((activeLeak?.pravah_confidence ?? 0.892) * 100).toFixed(1)}% · Est. ${Math.round(activeLeak?.pravah_est_leak_volume_l_day ?? 60847).toLocaleString()} L/day`,
        route: '/map',
        zone: (activeLeak?.dma_id as ConcreteZone) ?? 'DMA-2',
        day: activeLeak?.day_index ?? 18,
      },
      {
        id: 'localization',
        label: '3 · Localization',
        title: 'Sparse-Sensor Cosine Pinpointing (4 Loggers / DMA)',
        body: `Pressure drops at the ${bundle.dma_zones[activeLeak?.dma_id ?? 'DMA-2']?.sensor_node_ids.length ?? 4} sparse loggers in ${activeLeak?.dma_id ?? 'DMA-2'} match the WNTR sensitivity signature for ${leakEvent?.ranked_areas[0]?.area_id ?? 'DMA-2-A2-East'} (#1) and ${leakEvent?.ranked_areas[1]?.area_id ?? 'DMA-2-A4-SouthTail'} (#2). Click any highlighted pipe or logger to inspect asset details.`,
        metricHighlight: `#1 match ${Math.round((leakEvent?.ranked_areas[0]?.cosine_similarity ?? 0.996) * 100)}% · #2 match ${Math.round((leakEvent?.ranked_areas[1]?.cosine_similarity ?? 0.971) * 100)}%`,
        route: '/map',
        zone: (activeLeak?.dma_id as ConcreteZone) ?? 'DMA-2',
        day: activeLeak?.day_index ?? 18,
      },
      {
        id: 'inspection-queue',
        label: '4 · Inspection Queue',
        title: 'Prioritized Field Crew Dispatch Queue',
        body: `All ${queue.length} detected unseen-test leaks are ranked by severity, calibrated confidence, and daily loss volume. Filter by zone or severity, jump straight to the map, or export CSV for field teams.`,
        metricHighlight: `${queue.length} alerts · ${Math.round(totalLossLDay).toLocaleString()} L/day combined exposure`,
        route: '/repairs',
      },
      {
        id: 'pressure-sim',
        label: '5 · Pressure Control',
        title: 'Safe FAVAD Pressure Management Advisory',
        body: `Lower district PRV inlet pressure cautiously to cut leakage while keeping distant tail taps above the 12.0 m minimum service floor. Drag any slider to run a debounced simulation against the backend endpoint.`,
        metricHighlight: `Safe optimal recovery: ${Math.round(totalSavedLDay).toLocaleString()} L/day (${Math.round(totalSavedM3).toLocaleString()} m³/mo)`,
        route: '/pressure',
      },
      {
        id: 'benchmarks',
        label: '6 · Benchmarks',
        title: 'Chronological Split Proof vs. Single-Day MNF',
        body: `Evaluated strictly on unseen synthetic test Days 17–21 (${bundle.mnf_vs_pravah_test_cycles.length} cycles: ${loc.num_true_leaks} leaks, ${bundle.mnf_vs_pravah_test_cycles.length - loc.num_true_leaks} clean). Sector Top-2 reaches ${(loc.area_top2_accuracy * 100).toFixed(1)}% while exact pipe-segment Top-2 is ${(loc.pipe_top2_accuracy * 100).toFixed(1)}%.`,
        metricHighlight: `Precision ${(prv.detection_precision * 100).toFixed(1)}% vs ${(mnf.detection_precision * 100).toFixed(1)}% MNF · MAPE ${prv.water_loss_error.leak_events_mape_pct.toFixed(1)}% vs ${mnf.water_loss_error.leak_events_mape_pct.toFixed(1)}%`,
        route: '/accuracy',
      },
    ]
  }, [bundle])

  const step = steps[demoStep] ?? steps[0]

  // Synchronize route + DMA/day state whenever guided tour opens or advances
  useEffect(() => {
    if (!demoOpen) return
    if (step.zone && step.day !== undefined) {
      focusZoneDay(step.zone, step.day)
    }
    if (location.pathname !== step.route) {
      navigate(step.route)
    }
  }, [demoOpen, demoStep, step.route, step.zone, step.day, focusZoneDay, navigate, location.pathname])

  if (!demoOpen) return null

  const isFirst = demoStep === 0
  const isLast = demoStep === steps.length - 1

  return (
    <section
      role="region"
      aria-label="Guided 6-step walkthrough"
      className="fixed bottom-3 left-3 right-3 z-40 rounded-xl border border-[#CBD5E1] bg-white shadow-[0_12px_32px_rgba(11,31,58,0.16)] sm:bottom-5 sm:left-auto sm:right-5 sm:w-[440px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 rounded-t-xl">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
          <Compass className="h-4 w-4 text-[#0369A1]" />
          <span>Guided Walkthrough</span>
          <span className="font-mono-num text-[#64748B]">
            ({demoStep + 1}/{steps.length})
          </span>
        </div>
        <button
          type="button"
          onClick={closeDemo}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#64748B] transition-colors hover:bg-[#E2E8F0]/60 hover:text-[#0B1F3A]"
          aria-label="Skip guided walkthrough"
        >
          Skip
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="px-4 py-3.5">
        <div className="text-xs font-semibold uppercase tracking-wide text-[#0369A1]">
          {step.label}
        </div>
        <h2 className="mt-0.5 text-sm font-bold text-[#0B1F3A]">{step.title}</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">{step.body}</p>
        <div className="mt-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 font-mono-num text-xs font-semibold text-[#0B1F3A]">
          {step.metricHighlight}
        </div>
      </div>

      {/* Stepper + Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] px-4 py-2.5">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Walkthrough steps">
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={idx === demoStep}
              aria-label={`Go to step ${idx + 1}: ${s.title}`}
              onClick={() => goToDemoStep(idx)}
              className={`h-2 rounded-full transition-all ${
                idx === demoStep
                  ? 'w-5 bg-[#0369A1]'
                  : idx < demoStep
                    ? 'w-2 bg-[#0891B2]/50 hover:bg-[#0891B2]'
                    : 'w-2 bg-[#CBD5E1] hover:bg-[#94A3B8]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => goToDemoStep(demoStep - 1)}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          {isLast ? (
            <>
              <button
                type="button"
                onClick={() => goToDemoStep(0)}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#0369A1] transition-colors hover:bg-[#F0F9FF]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Replay
              </button>
              <button
                type="button"
                onClick={closeDemo}
                className="rounded-md bg-[#0B1F3A] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#132F54]"
              >
                Done
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => goToDemoStep(demoStep + 1)}
              className="inline-flex items-center gap-1 rounded-md bg-[#0369A1] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#075985]"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
