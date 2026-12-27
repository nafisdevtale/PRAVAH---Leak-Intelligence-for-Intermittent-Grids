import { useEffect, useMemo } from 'react'
import * as echarts from 'echarts'
import { motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Pause, Play, RotateCcw } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { ItemInspectorCard } from '../components/ItemInspectorCard'
import { WaterGridMap } from '../components/WaterGridMap'
import {
  DaylightSlider,
  LiquidTankGauge,
  StatusBadge,
  TechnicalDetails,
  formatAreaLabel,
} from '../components/ui/Primitives'
import { cn } from '../lib/cn'
import { getMidSteadySupplyStep, usePravahStore } from '../store/usePravahStore'
import type { CycleWaveform, DemoBundle, HydraulicPhase } from '../types/pravah'

interface WaterMapViewProps {
  bundle: DemoBundle
}

const STAGES: { phase: HydraulicPhase; short: string; track: string; shade: string }[] = [
  { phase: 'OFF_EMPTY', short: 'Off', track: '#CBD5E1', shade: 'rgba(241, 245, 249, 0.55)' },
  { phase: 'FILLING_SURGE', short: 'Fill', track: '#D97706', shade: 'rgba(254, 243, 199, 0.48)' },
  { phase: 'PRESSURIZED', short: 'Steady', track: '#0EA5E9', shade: 'rgba(224, 242, 254, 0.48)' },
  { phase: 'DRAINING', short: 'Drain', track: '#64748B', shade: 'rgba(241, 245, 249, 0.65)' },
]

const STAGE_MAP = Object.fromEntries(STAGES.map((s) => [s.phase, s])) as Record<
  HydraulicPhase,
  (typeof STAGES)[number]
>

function formatTime(iso: string): string {
  const parts = iso.split('T')
  return parts.length > 1 ? parts[1].slice(0, 5) : iso
}

export function WaterMapView({ bundle }: WaterMapViewProps) {
  const {
    zoneScope,
    activeZone,
    selectedDay,
    replayStep,
    isPlaying,
    pausedMidReplay,
    replaySpeedMs,
    inspectedItem,
    setActiveZone,
    setReplayStep,
    setIsPlaying,
    setPausedMidReplay,
    setReplaySpeedMs,
    setInspectedItem,
    focusZoneDay,
  } = usePravahStore()

  const waveform: CycleWaveform = useMemo(
    () =>
      bundle.test_cycle_waveforms.find(
        (w) => w.dma_id === activeZone && w.day_index === selectedDay
      ) ?? bundle.test_cycle_waveforms[0],
    [bundle.test_cycle_waveforms, activeZone, selectedDay]
  )

  const cycleRecord = useMemo(
    () =>
      bundle.mnf_vs_pravah_test_cycles.find(
        (c) => c.dma_id === waveform.dma_id && c.day_index === waveform.day_index
      ),
    [bundle.mnf_vs_pravah_test_cycles, waveform.dma_id, waveform.day_index]
  )

  const localizedEvent = useMemo(
    () =>
      bundle.localized_events.find(
        (e) => e.dma_id === waveform.dma_id && e.day_index === waveform.day_index
      ),
    [bundle.localized_events, waveform.dma_id, waveform.day_index]
  )

  const totalSteps = waveform.timestamps.length

  useEffect(() => {
    setIsPlaying(false)
    setPausedMidReplay(false)
    setReplayStep(getMidSteadySupplyStep(waveform), false)
  }, [waveform, setIsPlaying, setPausedMidReplay, setReplayStep])

  useEffect(() => {
    if (!isPlaying) return
    const timer = window.setInterval(() => {
      const cur = usePravahStore.getState().replayStep
      if (cur >= totalSteps - 1) {
        setIsPlaying(false)
        setPausedMidReplay(false)
      } else {
        setReplayStep(cur + 1, false)
      }
    }, replaySpeedMs)
    return () => window.clearInterval(timer)
  }, [isPlaying, replaySpeedMs, totalSteps, setIsPlaying, setPausedMidReplay, setReplayStep])

  const currentIdx = Math.max(0, Math.min(replayStep, totalSteps - 1))
  const currentPhase = waveform.phases[currentIdx] ?? 'OFF_EMPTY'
  const currentTime = formatTime(waveform.timestamps[currentIdx] ?? '')
  const currentFlow = waveform.flow_inlet_lps[currentIdx] ?? 0
  const currentInletP = waveform.inlet_pressure_m[currentIdx] ?? 0
  const currentTailP = waveform.tail_pressure_m[currentIdx] ?? 0
  const currentCusum = waveform.cusum_trace[currentIdx]

  const leakRevealed = useMemo(() => {
    if (!waveform.pravah_pred_leak) return false
    if (currentIdx >= totalSteps - 1) return true
    for (let i = 0; i <= currentIdx; i++) {
      const c = waveform.cusum_trace[i]
      if (c !== null && c >= 4.0) return true
    }
    return false
  }, [waveform, currentIdx, totalSteps])

  const mnfFlagged = waveform.mnf_pred_leak && currentIdx >= Math.floor(totalSteps * 0.5)

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false)
      setPausedMidReplay(true)
    } else {
      if (!pausedMidReplay || currentIdx >= totalSteps - 1) {
        setReplayStep(0, false)
      }
      setPausedMidReplay(false)
      setIsPlaying(true)
    }
  }

  const stageSpans = useMemo(() => {
    const spans: { startIdx: number; endIdx: number; phase: HydraulicPhase }[] = []
    if (waveform.phases.length === 0) return spans
    let cur = waveform.phases[0]
    let startIdx = 0
    for (let i = 1; i < waveform.phases.length; i++) {
      if (waveform.phases[i] !== cur) {
        spans.push({ startIdx, endIdx: i, phase: cur })
        cur = waveform.phases[i]
        startIdx = i
      }
    }
    spans.push({ startIdx, endIdx: waveform.phases.length - 1, phase: cur })
    return spans
  }, [waveform.phases])

  const flowChartOption: echarts.EChartsOption = useMemo(() => {
    const times = waveform.timestamps.map(formatTime)
    const measuredFlow = waveform.flow_inlet_lps.map((v, i) => (i <= currentIdx ? v : null))
    const expectedFlow = waveform.pravah_baseline_lps.map((v, i) => (i <= currentIdx ? v : null))
    const endPressure = waveform.tail_pressure_m.map((v, i) => (i <= currentIdx ? v : null))

    const markAreaData = stageSpans
      .filter((sp) => sp.phase !== 'OFF_EMPTY')
      .map((sp) => [
        { xAxis: times[sp.startIdx], itemStyle: { color: STAGE_MAP[sp.phase].shade } },
        { xAxis: times[sp.endIdx] },
      ])

    return {
      animation: false,
      backgroundColor: '#FFFFFF',
      grid: { top: 44, left: 52, right: 52, bottom: 32 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8F0',
        textStyle: { color: '#0F172A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: '#475569', fontSize: 12, fontWeight: 600 },
        itemWidth: 16,
        itemHeight: 8,
      },
      xAxis: {
        type: 'category',
        data: times,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#E2E8F0' } },
        axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          axisLabel: {
            color: '#64748B',
            formatter: '{value} L/s',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 11,
          },
          splitLine: { lineStyle: { color: '#F1F5F9' } },
        },
        {
          type: 'value',
          min: 0,
          max: 36,
          axisLabel: {
            color: '#D97706',
            formatter: '{value} m',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 11,
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: 'Measured Flow',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.24,
          showSymbol: false,
          lineStyle: { color: '#0369A1', width: 2.6 },
          itemStyle: { color: '#0369A1' },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(14, 165, 233, 0.28)' },
              { offset: 1, color: 'rgba(14, 165, 233, 0.01)' },
            ]),
          },
          data: measuredFlow,
          markArea: { silent: true, data: markAreaData as never },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#0C2340', type: 'dashed', width: 1.3 },
            label: { show: false },
            data: [{ xAxis: currentTime }],
          },
        },
        {
          name: 'Expected Tank-Fill Baseline',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.24,
          showSymbol: false,
          lineStyle: { color: '#64748B', width: 1.9, type: 'dashed' },
          itemStyle: { color: '#64748B' },
          data: expectedFlow,
        },
        {
          name: 'End Pressure',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.24,
          showSymbol: false,
          lineStyle: { color: '#D97706', width: 2.1 },
          itemStyle: { color: '#D97706' },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(217, 119, 6, 0.16)' },
              { offset: 1, color: 'rgba(217, 119, 6, 0.01)' },
            ]),
          },
          data: endPressure,
        },
      ],
    }
  }, [waveform, currentIdx, currentTime, stageSpans])

  const inspectedZoneName = inspectedItem
    ? (bundle.dma_zones[inspectedItem.dmaId]?.name ?? inspectedItem.dmaId)
    : ''

  return (
    <div className="space-y-5">
      {/* Primary Split: Precision Vector Map + Decision & Cycle Bento Panel */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_336px]">
        <div className="h-[550px]">
          <WaterGridMap
            bundle={bundle}
            zoneScope={zoneScope}
            activeZone={activeZone}
            onSelectZone={(z) => setActiveZone(z)}
            onInspect={(item) => setInspectedItem(item)}
            currentPhase={currentPhase}
            leakActive={leakRevealed}
            top1AreaId={waveform.top1_area_id}
            top2AreaId={waveform.top2_area_id}
            top1PipeId={cycleRecord?.pravah_top1_pipe_id ?? ''}
            top2PipeId={cycleRecord?.pravah_top2_pipe_id ?? ''}
            sensorDrops={waveform.sensor_pressure_drops_m}
            currentInletP={currentInletP}
            currentTailP={currentTailP}
          />
        </div>

        {/* Single Sleek Decision & Cycle Panel */}
        <aside className="bento-card flex flex-col overflow-hidden">
          {/* Refined Deep-Semantic Status Header */}
          <div
            className={cn(
              'px-5 py-4 text-white transition-colors duration-300',
              leakRevealed
                ? 'bg-gradient-to-br from-[#9F1239] via-[#BE123C] to-[#E11D48]'
                : 'bg-gradient-to-br from-[#0B3B49] via-[#0D6E6E] to-[#059669]'
            )}
          >
            <div className="flex items-center justify-between text-xs text-white/80">
              <span className="font-medium">
                {waveform.dma_id} · {waveform.dma_name}
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono-num font-semibold">
                Day {waveform.day_index}
              </span>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {leakRevealed ? (
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                )}
                <span className="text-lg font-extrabold tracking-tight">
                  {leakRevealed ? 'Leak Detected' : 'All Clear'}
                </span>
              </div>
              {leakRevealed && (
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-mono-num text-xs font-bold backdrop-blur-xs">
                  {(waveform.pravah_confidence * 100).toFixed(0)}% conf
                </span>
              )}
            </div>
            <div className="mt-1.5 font-mono-num text-xs text-white/90">
              {leakRevealed && cycleRecord
                ? `Estimated loss · ${Math.round(cycleRecord.pravah_est_leak_volume_l_day).toLocaleString()} L/day`
                : 'Normal morning tank-filling signature'}
            </div>
          </div>

          <div className="flex flex-1 flex-col divide-y divide-slate-100 px-5">
            {/* Side-by-Side MNF vs PRAVAH Verdict */}
            <div className="grid grid-cols-2 gap-3 py-4">
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="text-xs font-medium text-slate-500">Standard MNF</div>
                <div className="mt-1">
                  <StatusBadge
                    tone={mnfFlagged ? (waveform.has_leak ? 'caution' : 'alert') : 'healthy'}
                  >
                    {mnfFlagged ? (waveform.has_leak ? 'Flagged' : 'False Alarm') : 'No Alert'}
                  </StatusBadge>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="text-xs font-medium text-slate-500">PRAVAH</div>
                <div className="mt-1">
                  <StatusBadge tone={leakRevealed ? 'alert' : 'healthy'}>
                    {leakRevealed ? 'Confirmed' : 'All Clear'}
                  </StatusBadge>
                </div>
              </div>
            </div>

            {/* Liquid Tank Level Visualizer + Live Flow & Pressure */}
            <div className="py-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#0C2340]">Supply Cycle</span>
                <span className="font-mono-num font-semibold text-[#0369A1]">{currentTime}</span>
              </div>

              <div className="mt-3 flex items-center gap-4">
                <LiquidTankGauge phase={currentPhase} size={78} />
                <div className="flex-1 space-y-2.5">
                  <div>
                    <div className="text-xs font-medium text-slate-500">Zone Inflow</div>
                    <div className="font-mono-num text-xl font-bold text-[#0C2340]">
                      {currentFlow.toFixed(1)}{' '}
                      <span className="text-xs font-normal text-slate-500">L/s</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Head (In / Tail)</div>
                    <div className="font-mono-num text-sm font-bold text-[#0369A1]">
                      {currentInletP.toFixed(1)} / {currentTailP.toFixed(1)} m
                    </div>
                  </div>
                </div>
              </div>

              {/* 4-Stage Progress Bar */}
              <div className="mt-3.5 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                {STAGES.map((st) => {
                  const active = st.phase === currentPhase
                  return (
                    <div key={st.phase} className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full transition-colors',
                          active
                            ? st.phase === 'FILLING_SURGE'
                              ? 'bg-amber-500 shadow-[0_0_6px_#F59E0B]'
                              : st.phase === 'PRESSURIZED'
                                ? 'bg-[#0EA5E9] shadow-[0_0_6px_#0EA5E9]'
                                : 'bg-[#0C2340]'
                            : 'bg-slate-300'
                        )}
                      />
                      <span
                        className={cn(
                          'text-xs',
                          active ? 'font-bold text-[#0C2340]' : 'text-slate-500'
                        )}
                      >
                        {st.short}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* #1 / #2 Ranked Suspect Sectors */}
            <div className="py-4">
              <div className="text-xs font-bold text-[#0C2340]">Check First</div>
              {leakRevealed && localizedEvent ? (
                <div className="mt-2.5 space-y-3">
                  {localizedEvent.ranked_areas.slice(0, 2).map((area) => {
                    const first = area.rank === 1
                    return (
                      <div key={area.area_id}>
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="flex items-center gap-2 font-semibold text-slate-900">
                            <span
                              className={cn(
                                'inline-flex h-5 w-5 items-center justify-center rounded-full font-mono-num text-[11px] font-bold text-white',
                                first ? 'bg-rose-600' : 'bg-amber-500'
                              )}
                            >
                              {area.rank}
                            </span>
                            {formatAreaLabel(area.area_id).replace(' Sector', '')}
                          </span>
                          <span className="font-mono-num text-xs font-semibold text-slate-600">
                            {Math.round(area.cosine_similarity * 100)}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.max(14, area.cosine_similarity * 100)}%` }}
                            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                            className={cn(
                              'h-full rounded-full',
                              first
                                ? 'bg-gradient-to-r from-rose-500 to-rose-600'
                                : 'bg-gradient-to-r from-amber-400 to-amber-600'
                            )}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No abnormal pressure-drop cluster detected today.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Floating Rounded Cycle Playback Dock */}
      <div className="bento-card flex flex-wrap items-center gap-3 px-4 py-3 sm:rounded-full sm:px-5">
        <button
          type="button"
          onClick={handleTogglePlay}
          className="btn-aquatic inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {isPlaying ? 'Pause' : 'Play Cycle'}
        </button>

        <button
          type="button"
          onClick={() => {
            setIsPlaying(false)
            setPausedMidReplay(false)
            setReplayStep(0, false)
          }}
          className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-[#0C2340]"
          title="Restart cycle"
          aria-label="Restart cycle"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <div className="relative min-w-[180px] flex-1">
          <div className="pointer-events-none absolute left-0 right-0 top-1/2 flex h-2 -translate-y-1/2 overflow-hidden rounded-full opacity-45">
            {stageSpans.map((sp, i) => {
              const widthPct =
                ((sp.endIdx - sp.startIdx + (i === stageSpans.length - 1 ? 1 : 0)) /
                  Math.max(totalSteps, 1)) *
                100
              return (
                <div
                  key={`${sp.phase}-${i}`}
                  style={{ width: `${widthPct}%`, backgroundColor: STAGE_MAP[sp.phase].track }}
                />
              )
            })}
          </div>
          <DaylightSlider
            value={currentIdx}
            min={0}
            max={Math.max(0, totalSteps - 1)}
            step={1}
            onValueChange={(next) => {
              setIsPlaying(false)
              setReplayStep(next, true)
            }}
            ariaLabel="Replay timeline"
            tone={leakRevealed ? 'alert' : 'water'}
          />
        </div>

        <span className="font-mono-num text-xs font-bold text-[#0C2340]">{currentTime}</span>

        <button
          type="button"
          onClick={() => setReplaySpeedMs(replaySpeedMs === 260 ? 130 : 260)}
          className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono-num text-xs font-semibold text-slate-700 transition hover:border-sky-400 hover:text-[#0369A1]"
        >
          {replaySpeedMs === 260 ? '1×' : '2×'}
        </button>

        <div className="hidden h-4 w-px bg-slate-200 sm:block" />

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => focusZoneDay('DMA-1', 20)}
            className={cn(
              'rounded-full px-3 py-1.5 font-semibold transition',
              waveform.dma_id === 'DMA-1' && waveform.day_index === 20
                ? 'bg-[#0C2340] text-white shadow-xs'
                : 'bg-amber-500/10 text-amber-800 hover:bg-amber-500/20'
            )}
          >
            Normal Day
          </button>
          <button
            type="button"
            onClick={() => focusZoneDay('DMA-2', 18)}
            className={cn(
              'rounded-full px-3 py-1.5 font-semibold transition',
              waveform.dma_id === 'DMA-2' && waveform.day_index === 18
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-rose-500/10 text-rose-700 hover:bg-rose-500/20'
            )}
          >
            Leak Day
          </button>
        </div>
      </div>

      {/* Spacious Gradient-Area SCADA Telemetry Waveform */}
      <div className="bento-card p-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#0C2340]">
            Flow vs. Expected Tank-Fill Curve & Tail Pressure
          </h2>
          <span className="font-mono-num text-xs text-slate-500">
            5-min SCADA telemetry · Shaded by supply stage
          </span>
        </div>
        <EChartBox option={flowChartOption} height={296} />
      </div>

      {/* Collapsible Technical Details */}
      <TechnicalDetails title="Technical details" subtitle="FSM timing, CUSUM score, and logger ΔP">
        <div className="grid grid-cols-1 gap-6 font-mono-num text-xs text-slate-600 md:grid-cols-3">
          <div className="space-y-1.5">
            <div className="font-sans text-xs font-bold text-slate-900">Phase FSM</div>
            <div>State: {currentPhase}</div>
            <div>Guard window: {waveform.cycle_summary.guard_window_minutes} min</div>
            <div>Pressurized: {waveform.cycle_summary.pressurized_duration_minutes} min</div>
            <div>Drain: {waveform.cycle_summary.low_pressure_drain_minutes} min</div>
            <div>
              Drift:{' '}
              {waveform.drift_open_min >= 0
                ? `+${waveform.drift_open_min}`
                : waveform.drift_open_min}{' '}
              min
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-sans text-xs font-bold text-slate-900">Detection</div>
            <div>Depletion factor: {waveform.depletion_factor.toFixed(2)}×</div>
            <div>Live CUSUM: {currentCusum !== null ? currentCusum.toFixed(2) : '—'}</div>
            <div>Peak CUSUM: {cycleRecord ? cycleRecord.pravah_cusum_peak.toFixed(1) : '—'}</div>
            <div>
              MNF flow: {waveform.mnf_lps.toFixed(2)} L/s (z=
              {cycleRecord ? cycleRecord.mnf_z_score.toFixed(2) : '0.00'})
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-sans text-xs font-bold text-slate-900">Logger ΔP (m)</div>
            {Object.entries(waveform.sensor_pressure_drops_m).map(([sid, drop]) => (
              <div key={sid}>
                {sid}: {drop >= 0 ? '+' : ''}
                {drop.toFixed(2)} m
              </div>
            ))}
          </div>
        </div>
      </TechnicalDetails>

      <ItemInspectorCard
        item={inspectedItem}
        zoneName={inspectedZoneName}
        onClose={() => setInspectedItem(null)}
        activeRecord={cycleRecord}
        localizedEvent={localizedEvent}
        leakActive={leakRevealed}
      />
    </div>
  )
}
