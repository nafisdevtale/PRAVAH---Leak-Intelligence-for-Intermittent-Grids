import { useEffect, useMemo, useState } from 'react'
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Waves,
} from 'lucide-react'
import { NetworkMap } from '../components/NetworkMap'
import type { CycleWaveform, DemoBundle, HydraulicPhase } from '../types/pravah'

interface LiveMapReplayViewProps {
  bundle: DemoBundle
  selectedDma: string
  selectedDay: number
  onSelectCycle: (dmaId: string, dayIndex: number) => void
}

const PHASE_STYLES: Record<
  HydraulicPhase,
  { label: string; badgeBg: string; badgeText: string; chartFill: string }
> = {
  OFF_EMPTY: {
    label: 'OFF_EMPTY',
    badgeBg: 'bg-slate-800/90 border-slate-600/60',
    badgeText: 'text-slate-300',
    chartFill: 'rgba(71, 85, 105, 0.16)',
  },
  FILLING_SURGE: {
    label: 'FILLING_SURGE (Guard)',
    badgeBg: 'bg-[#C9A227]/15 border-[#C9A227]/50',
    badgeText: 'text-[#F5C443]',
    chartFill: 'rgba(201, 162, 39, 0.17)',
  },
  PRESSURIZED: {
    label: 'PRESSURIZED',
    badgeBg: 'bg-[#1E9FBF]/15 border-[#1E9FBF]/50',
    badgeText: 'text-[#38BDF8]',
    chartFill: 'rgba(30, 159, 191, 0.10)',
  },
  DRAINING: {
    label: 'DRAINING',
    badgeBg: 'bg-amber-900/30 border-amber-500/40',
    badgeText: 'text-amber-300',
    chartFill: 'rgba(245, 158, 11, 0.15)',
  },
}

function formatHHMM(iso: string): string {
  const parts = iso.split('T')
  return parts.length > 1 ? parts[1].slice(0, 5) : iso
}

/** Pick a representative mid-PRESSURIZED step (~60% into pressurized window) for live initial display. */
function getMidPressurizedStep(wf: CycleWaveform): number {
  const pressIndices: number[] = []
  for (let i = 0; i < wf.phases.length; i++) {
    if (wf.phases[i] === 'PRESSURIZED') {
      pressIndices.push(i)
    }
  }
  if (pressIndices.length > 0) {
    return pressIndices[Math.min(pressIndices.length - 1, Math.floor(pressIndices.length * 0.6))]
  }
  return Math.max(0, wf.timestamps.length - 1)
}

export function LiveMapReplayView({
  bundle,
  selectedDma,
  selectedDay,
  onSelectCycle,
}: LiveMapReplayViewProps) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [speedMs, setSpeedMs] = useState(220)
  const [fitAllTrigger, setFitAllTrigger] = useState(0)

  const waveform: CycleWaveform = useMemo(() => {
    return (
      bundle.test_cycle_waveforms.find(
        (w) => w.dma_id === selectedDma && w.day_index === selectedDay
      ) ?? bundle.test_cycle_waveforms[0]
    )
  }, [bundle.test_cycle_waveforms, selectedDma, selectedDay])

  const cycleRecord = useMemo(() => {
    return bundle.mnf_vs_pravah_test_cycles.find(
      (c) => c.dma_id === waveform.dma_id && c.day_index === waveform.day_index
    )
  }, [bundle.mnf_vs_pravah_test_cycles, waveform.dma_id, waveform.day_index])

  const localizedEvent = useMemo(() => {
    return bundle.localized_events.find(
      (e) => e.dma_id === waveform.dma_id && e.day_index === waveform.day_index
    )
  }, [bundle.localized_events, waveform.dma_id, waveform.day_index])

  const totalSteps = waveform.timestamps.length
  const [cursorStep, setCursorStep] = useState<number>(() => getMidPressurizedStep(waveform))
  const [pausedMidReplay, setPausedMidReplay] = useState<boolean>(false)

  // Initialize cursor to representative mid-PRESSURIZED step whenever DMA or Day changes
  useEffect(() => {
    setIsPlaying(false)
    setPausedMidReplay(false)
    setCursorStep(getMidPressurizedStep(waveform))
  }, [waveform])

  // Playback timer
  useEffect(() => {
    if (!isPlaying) return
    const timer = window.setInterval(() => {
      setCursorStep((prev) => {
        if (prev >= totalSteps - 1) {
          setIsPlaying(false)
          setPausedMidReplay(false)
          return totalSteps - 1
        }
        return prev + 1
      })
    }, speedMs)
    return () => window.clearInterval(timer)
  }, [isPlaying, speedMs, totalSteps])

  // Build Recharts data points & contiguous phase shaded spans
  const { chartData, phaseSpans } = useMemo(() => {
    const data = waveform.timestamps.map((ts, idx) => {
      const timeLabel = formatHHMM(ts)
      const revealed = idx <= cursorStep
      return {
        idx,
        time: timeLabel,
        phase: waveform.phases[idx],
        flow: revealed ? waveform.flow_inlet_lps[idx] : null,
        baseline: revealed ? waveform.pravah_baseline_lps[idx] : null,
        inletP: revealed ? waveform.inlet_pressure_m[idx] : null,
        tailP: revealed ? waveform.tail_pressure_m[idx] : null,
        cusum: revealed ? waveform.cusum_trace[idx] : null,
      }
    })

    const spans: { start: string; end: string; phase: HydraulicPhase }[] = []
    if (data.length > 0) {
      let curPhase = data[0].phase
      let startLabel = data[0].time
      for (let i = 1; i < data.length; i++) {
        if (data[i].phase !== curPhase) {
          spans.push({ start: startLabel, end: data[i].time, phase: curPhase })
          curPhase = data[i].phase
          startLabel = data[i].time
        }
      }
      spans.push({
        start: startLabel,
        end: data[data.length - 1].time,
        phase: curPhase,
      })
    }

    return { chartData: data, phaseSpans: spans }
  }, [waveform, cursorStep])

  const currentIdx = Math.min(cursorStep, totalSteps - 1)
  const currentPhase = waveform.phases[currentIdx] ?? 'OFF_EMPTY'
  const currentTime = formatHHMM(waveform.timestamps[currentIdx] ?? '')
  const currentFlow = waveform.flow_inlet_lps[currentIdx] ?? 0
  const currentInletP = waveform.inlet_pressure_m[currentIdx] ?? 0
  const currentTailP = waveform.tail_pressure_m[currentIdx] ?? 0
  const currentCusum = waveform.cusum_trace[currentIdx]

  // During replay, reveal PRAVAH alert once CUSUM crosses alarm threshold (>= 4.0)
  const leakRevealed = useMemo(() => {
    if (!waveform.pravah_pred_leak) return false
    if (cursorStep >= totalSteps - 1) return true
    for (let i = 0; i <= currentIdx; i++) {
      const c = waveform.cusum_trace[i]
      if (c !== null && c >= 4.0) return true
    }
    return false
  }, [waveform, cursorStep, totalSteps, currentIdx])

  const mnfAlertActive = waveform.mnf_pred_leak && currentIdx >= Math.floor(totalSteps * 0.5)
  const dmaList = Object.keys(bundle.dma_zones).sort()
  const availableDays = useMemo(() => {
    return bundle.test_cycle_waveforms
      .filter((w) => w.dma_id === waveform.dma_id)
      .map((w) => w.day_index)
      .sort((a, b) => a - b)
  }, [bundle.test_cycle_waveforms, waveform.dma_id])

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false)
      setPausedMidReplay(true)
    } else {
      // Starting fresh from default mid-pressurized preview or end resets to step 0 for full-cycle animation
      if (!pausedMidReplay || cursorStep >= totalSteps - 1) {
        setCursorStep(0)
      }
      setPausedMidReplay(false)
      setIsPlaying(true)
    }
  }

  return (
    <div className="space-y-5">
      {/* Quick-Jump Story Presets + Cycle Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#1F2942] bg-[#12172B] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Demo Presets
          </span>
          <button
            type="button"
            onClick={() => onSelectCycle('DMA-1', 20)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              waveform.dma_id === 'DMA-1' && waveform.day_index === 20
                ? 'border-[#1F8A3F] bg-[#1F8A3F]/20 text-emerald-300'
                : 'border-[#253354] bg-[#0B1120] text-slate-300 hover:border-[#1E9FBF]/60'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Normal Tank-Fill Surge (MNF False Alarm vs. PRAVAH Clean)
          </button>
          <button
            type="button"
            onClick={() => onSelectCycle('DMA-2', 18)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              waveform.dma_id === 'DMA-2' && waveform.day_index === 18
                ? 'border-[#D9402B] bg-[#D9402B]/20 text-red-200'
                : 'border-[#253354] bg-[#0B1120] text-slate-300 hover:border-[#D9402B]/60'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[#D9402B]" />
            Active Leak Day (PRAVAH Detection + Top-2 Localization)
          </button>
        </div>

        {/* DMA & Test Day Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-[#253354] bg-[#0B1120] p-0.5">
            {dmaList.map((dmaId) => (
              <button
                key={dmaId}
                type="button"
                onClick={() => onSelectCycle(dmaId, waveform.day_index)}
                className={`rounded-md px-2.5 py-1 font-mono-num text-xs font-semibold transition ${
                  waveform.dma_id === dmaId
                    ? 'bg-[#1E9FBF] text-[#0B1120]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {dmaId}
              </button>
            ))}
          </div>

          <div className="flex rounded-lg border border-[#253354] bg-[#0B1120] p-0.5">
            {availableDays.map((day) => {
              const rec = bundle.mnf_vs_pravah_test_cycles.find(
                (c) => c.dma_id === waveform.dma_id && c.day_index === day
              )
              const dotColor = rec?.has_leak
                ? 'bg-[#D9402B]'
                : rec?.mnf_pred_leak
                  ? 'bg-[#C9A227]'
                  : 'bg-emerald-400'
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => onSelectCycle(waveform.dma_id, day)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono-num text-xs font-medium transition ${
                    waveform.day_index === day
                      ? 'bg-[#1E2942] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                  D{day}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Main Split: Geospatial Map (Left) + Live Verdict & Localization Panel (Right) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="flex flex-col gap-3 xl:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {waveform.dma_id} · {waveform.dma_name} — Unseen Test Day {waveform.day_index}
              </h2>
              <p className="text-xs text-slate-400">
                Prior tank depletion factor{' '}
                <span className="font-mono-num text-slate-200">
                  {waveform.depletion_factor.toFixed(2)}×
                </span>{' '}
                · Valve open drift{' '}
                <span className="font-mono-num text-slate-200">
                  {waveform.drift_open_min >= 0 ? `+${waveform.drift_open_min}` : waveform.drift_open_min}{' '}
                  min
                </span>{' '}
                · Drain duration{' '}
                <span className="font-mono-num text-slate-200">
                  {waveform.cycle_summary.low_pressure_drain_minutes} min
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFitAllTrigger((v) => v + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#253354] bg-[#12172B] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-[#1E9FBF] hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              All 3 DMAs
            </button>
          </div>

          <div className="h-[430px]">
            <NetworkMap
              geojson={bundle.network_geojson}
              selectedDma={waveform.dma_id}
              fitAllTrigger={fitAllTrigger}
              leakActive={leakRevealed}
              top1AreaId={waveform.top1_area_id}
              top2AreaId={waveform.top2_area_id}
              top1PipeId={cycleRecord?.pravah_top1_pipe_id ?? ''}
              top2PipeId={cycleRecord?.pravah_top2_pipe_id ?? ''}
              sensorDrops={waveform.sensor_pressure_drops_m}
              onSelectDma={(dmaId) => onSelectCycle(dmaId, waveform.day_index)}
            />
          </div>
        </div>

        {/* Right Side: MNF vs PRAVAH Live Verdict + Top-2 Localization Breakdown */}
        <div className="flex flex-col gap-4 xl:col-span-5">
          {/* Live Telemetry State Header */}
          <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Waves className="h-4 w-4 text-[#1E9FBF]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  4-Phase Hydraulic FSM
                </span>
              </div>
              <span
                className={`rounded-md border px-2.5 py-0.5 font-mono-num text-xs font-semibold ${PHASE_STYLES[currentPhase].badgeBg} ${PHASE_STYLES[currentPhase].badgeText}`}
              >
                {PHASE_STYLES[currentPhase].label}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2.5">
              <div className="rounded-lg border border-[#1E2942] bg-[#0B1120] p-2.5">
                <div className="text-[11px] text-slate-400">Clock</div>
                <div className="mt-0.5 font-mono-num text-base font-bold text-white">
                  {currentTime}
                </div>
              </div>
              <div className="rounded-lg border border-[#1E9FBF]/30 bg-[#0B1120] p-2.5">
                <div className="text-[11px] text-slate-400">Inlet Flow</div>
                <div className="mt-0.5 font-mono-num text-base font-bold text-[#38BDF8]">
                  {currentFlow.toFixed(1)} <span className="text-[10px] font-normal">L/s</span>
                </div>
              </div>
              <div className="rounded-lg border border-[#1E2942] bg-[#0B1120] p-2.5">
                <div className="text-[11px] text-slate-400">Inlet / Tail P</div>
                <div className="mt-0.5 font-mono-num text-sm font-bold text-slate-100">
                  {currentInletP.toFixed(1)}/{currentTailP.toFixed(1)}
                  <span className="text-[10px] font-normal text-slate-400">m</span>
                </div>
              </div>
              <div className="rounded-lg border border-[#1E2942] bg-[#0B1120] p-2.5">
                <div className="text-[11px] text-slate-400">CUSUM</div>
                <div
                  className={`mt-0.5 font-mono-num text-base font-bold ${
                    (currentCusum ?? 0) >= 4 ? 'text-[#F87171]' : 'text-emerald-400'
                  }`}
                >
                  {currentCusum !== null ? currentCusum.toFixed(1) : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Side-by-Side Single-Day MNF vs PRAVAH Status Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Conventional MNF Card */}
            <div
              className={`rounded-xl border p-4 ${
                mnfAlertActive
                  ? waveform.has_leak
                    ? 'border-[#C9A227]/60 bg-[#C9A227]/10'
                    : 'border-[#D9402B]/70 bg-[#D9402B]/12'
                  : 'border-[#1F2942] bg-[#12172B]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Single-Day MNF
                </span>
                {mnfAlertActive ? (
                  <AlertTriangle className="h-4 w-4 text-[#F5C443]" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                )}
              </div>
              <div className="mt-2 font-mono-num text-base font-bold text-white">
                {mnfAlertActive
                  ? waveform.has_leak
                    ? 'LEAK FLAGGED'
                    : 'FALSE ALARM'
                  : 'NOMINAL'}
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Min flow:{' '}
                <span className="font-mono-num font-semibold">{waveform.mnf_lps.toFixed(2)} L/s</span>{' '}
                (z={cycleRecord ? cycleRecord.mnf_z_score.toFixed(2) : '0.00'})
              </p>
              <p className="mt-1.5 text-[11px] text-slate-400">
                {mnfAlertActive && !waveform.has_leak
                  ? 'Triggered falsely by high weekend tank depletion.'
                  : mnfAlertActive
                    ? 'Zone-level only — cannot localize sub-area.'
                    : 'Below static DMA minimum-flow threshold.'}
              </p>
            </div>

            {/* PRAVAH Engine Card */}
            <div
              className={`rounded-xl border p-4 ${
                leakRevealed
                  ? 'border-[#D9402B] bg-[#D9402B]/15'
                  : 'border-[#1F8A3F]/60 bg-[#1F8A3F]/10'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  PRAVAH Engine
                </span>
                {leakRevealed ? (
                  <ShieldAlert className="h-4 w-4 text-[#D9402B]" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                )}
              </div>
              <div className="mt-2 font-mono-num text-base font-bold text-white">
                {leakRevealed ? 'LEAK CONFIRMED' : 'CLEAN · NOMINAL'}
              </div>
              <p className="mt-1 text-xs text-slate-200">
                Confidence:{' '}
                <span className="font-mono-num font-semibold">
                  {(waveform.pravah_confidence * 100).toFixed(1)}%
                </span>
              </p>
              <p className="mt-1.5 text-[11px] text-slate-300">
                {leakRevealed && cycleRecord
                  ? `Est. loss: ${Math.round(cycleRecord.pravah_est_leak_volume_l_day).toLocaleString()} L/day (${cycleRecord.pravah_est_nrw_percent.toFixed(1)}% NRW)`
                  : 'Tank-fill decay curve accounts for prior depletion.'}
              </p>
            </div>
          </div>

          {/* Sparse-Sensor Top-1 & Top-2 Localization Card */}
          <div className="flex-1 rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crosshair className="h-4 w-4 text-[#1E9FBF]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Sparse-Sensor Cosine Localization
                </span>
              </div>
              <span className="font-mono-num text-[11px] text-slate-400">
                Ground Truth: {waveform.has_leak ? waveform.true_area_id : 'No Leak'}
              </span>
            </div>

            {leakRevealed && localizedEvent ? (
              <div className="mt-3 space-y-2.5">
                {localizedEvent.ranked_areas.slice(0, 3).map((area) => {
                  const isTop1 = area.rank === 1
                  const isTop2 = area.rank === 2
                  return (
                    <div
                      key={area.area_id}
                      className={`rounded-lg border px-3 py-2 ${
                        isTop1
                          ? 'border-[#D9402B]/70 bg-[#D9402B]/12'
                          : isTop2
                            ? 'border-[#C9A227]/60 bg-[#C9A227]/10'
                            : 'border-[#1E2942] bg-[#0B1120]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">
                          <span
                            className={`mr-2 font-mono-num ${
                              isTop1
                                ? 'text-[#F87171]'
                                : isTop2
                                  ? 'text-[#F5C443]'
                                  : 'text-slate-400'
                            }`}
                          >
                            TOP-{area.rank}
                          </span>
                          {area.area_id}
                        </span>
                        <span className="font-mono-num font-semibold text-slate-200">
                          cos = {area.cosine_similarity.toFixed(3)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0B1120]">
                        <div
                          className={`h-full rounded-full ${
                            isTop1
                              ? 'bg-[#D9402B]'
                              : isTop2
                                ? 'bg-[#C9A227]'
                                : 'bg-slate-600'
                          }`}
                          style={{ width: `${Math.max(8, area.cosine_similarity * 100)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="mt-4 rounded-lg border border-[#1E2942] bg-[#0B1120] p-4 text-xs text-slate-400">
                {waveform.has_leak
                  ? 'Press Play or scrub into the PRESSURIZED window to observe real-time CUSUM triggering and Top-1 / Top-2 localization.'
                  : 'No localized pipe pressure anomaly detected across the 4 sparse pressure loggers. Spatial residuals match distributed household tank-filling demand.'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Panel: Dual-Axis 4-Phase FSM Waveform & Playback Scrubber */}
      <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Live Cycle Telemetry Replay — Flow Decomposition & Pressure Phases
            </h3>
            <p className="text-xs text-slate-400">
              Shaded by telemetry-detected FSM regimes: OFF_EMPTY · FILLING_SURGE guard ·
              PRESSURIZED · DRAINING
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E9FBF] px-3.5 py-1.5 text-xs font-semibold text-[#0B1120] transition hover:bg-[#38BDF8]"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play Cycle'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false)
                setPausedMidReplay(false)
                setCursorStep(0)
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#253354] bg-[#0B1120] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <div className="flex rounded-lg border border-[#253354] bg-[#0B1120] p-0.5 font-mono-num text-[11px]">
              {[
                { label: '1×', ms: 320 },
                { label: '2×', ms: 160 },
                { label: '4×', ms: 80 },
              ].map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setSpeedMs(s.ms)}
                  className={`rounded px-2 py-1 ${
                    speedMs === s.ms ? 'bg-[#1E2942] text-white' : 'text-slate-400'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scrubber */}
        <div className="mb-3 flex items-center gap-3">
          <span className="font-mono-num text-xs text-slate-400">
            Step {currentIdx + 1}/{totalSteps}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalSteps - 1)}
            value={currentIdx}
            onChange={(e) => {
              setIsPlaying(false)
              setPausedMidReplay(true)
              setCursorStep(Number(e.target.value))
            }}
            className="pravah-slider flex-1"
            aria-label="Replay timestep scrubber"
          />
          <span className="font-mono-num text-xs text-slate-200">{currentTime}</span>
        </div>

        {/* Recharts Dual-Axis Waveform */}
        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E2942" />
              {phaseSpans.map((span, i) => (
                <ReferenceArea
                  key={`${span.phase}-${i}`}
                  yAxisId="flow"
                  x1={span.start}
                  x2={span.end}
                  fill={PHASE_STYLES[span.phase].chartFill}
                  ifOverflow="extendDomain"
                />
              ))}
              <XAxis
                dataKey="time"
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                minTickGap={22}
              />
              <YAxis
                yAxisId="flow"
                stroke="#1E9FBF"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                label={{
                  value: 'Flow (L/s)',
                  angle: -90,
                  position: 'insideLeft',
                  fill: '#1E9FBF',
                  fontSize: 11,
                }}
              />
              <YAxis
                yAxisId="pressure"
                orientation="right"
                stroke="#94A3B8"
                domain={[0, 40]}
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                label={{
                  value: 'Pressure (m)',
                  angle: 90,
                  position: 'insideRight',
                  fill: '#94A3B8',
                  fontSize: 11,
                }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1120',
                  borderColor: '#263354',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
                labelStyle={{ color: '#F8FAFC', fontWeight: 700, marginBottom: 4 }}
              />
              <ReferenceLine
                yAxisId="pressure"
                y={12}
                stroke="#1F8A3F"
                strokeDasharray="4 4"
                strokeOpacity={0.65}
              />
              <ReferenceLine
                yAxisId="flow"
                x={currentTime}
                stroke="#F8FAFC"
                strokeOpacity={0.35}
                strokeDasharray="2 2"
              />
              <Line
                yAxisId="flow"
                type="monotone"
                dataKey="flow"
                name="Observed Inlet Flow (L/s)"
                stroke="#1E9FBF"
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="flow"
                type="monotone"
                dataKey="baseline"
                name="PRAVAH Clean Tank-Fill Baseline (L/s)"
                stroke="#34D399"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="pressure"
                type="monotone"
                dataKey="inletP"
                name="Inlet PRV Pressure (m)"
                stroke="#94A3B8"
                strokeWidth={1.6}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="pressure"
                type="monotone"
                dataKey="tailP"
                name="Critical Tail Pressure (m)"
                stroke="#C9A227"
                strokeWidth={1.8}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Chart Phase Legend */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2942] pt-2.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-[#1E9FBF]" /> Observed Flow (L/s)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-emerald-400" /> PRAVAH
              Clean Decay Baseline
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-[#C9A227]" /> Critical Tail Pressure (m)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#C9A227]/40" /> FILLING_SURGE
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1E9FBF]/30" /> PRESSURIZED
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/30" /> DRAINING
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
