import { useEffect, useMemo } from 'react'
import * as echarts from 'echarts'
import { AlertTriangle, CheckCircle2, Pause, Play, RotateCcw } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { ItemInspectorCard } from '../components/ItemInspectorCard'
import { WaterGridMap } from '../components/WaterGridMap'
import {
  PrecisionSlider,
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
  { phase: 'OFF_EMPTY', short: 'Off', track: '#CBD5E1', shade: 'rgba(241, 245, 249, 0.5)' },
  { phase: 'FILLING_SURGE', short: 'Filling', track: '#D97706', shade: 'rgba(254, 243, 199, 0.5)' },
  { phase: 'PRESSURIZED', short: 'Pressurized', track: '#0369A1', shade: 'rgba(224, 242, 254, 0.45)' },
  { phase: 'DRAINING', short: 'Draining', track: '#64748B', shade: 'rgba(241, 245, 249, 0.65)' },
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
  const currentBaseline = waveform.pravah_baseline_lps[currentIdx]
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
      grid: { top: 44, left: 48, right: 44, bottom: 28 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        textStyle: { color: '#0B1F3A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: '#475569', fontSize: 12, fontWeight: 500 },
        itemWidth: 16,
        itemHeight: 8,
      },
      xAxis: {
        type: 'category',
        data: times,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#CBD5E1' } },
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
            color: '#0891B2',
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
          smooth: 0.18,
          showSymbol: false,
          lineStyle: { color: '#0369A1', width: 2.2 },
          itemStyle: { color: '#0369A1' },
          areaStyle: { color: 'rgba(3, 105, 161, 0.08)' },
          data: measuredFlow,
          markArea: { silent: true, data: markAreaData as never },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#0B1F3A', type: 'dashed', width: 1.2 },
            label: { show: false },
            data: [{ xAxis: currentTime }],
          },
        },
        {
          name: 'Expected Tank-Fill',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.18,
          showSymbol: false,
          lineStyle: { color: '#64748B', width: 1.8, type: 'dashed' },
          itemStyle: { color: '#64748B' },
          data: expectedFlow,
        },
        {
          name: 'Tail Head',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.18,
          showSymbol: false,
          lineStyle: { color: '#0891B2', width: 1.8 },
          itemStyle: { color: '#0891B2' },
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
      {/* Map + Contextual Telemetry & Verdict Panel */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_344px]">
        <div className="min-w-0">
          <WaterGridMap
            bundle={bundle}
            zoneScope={zoneScope}
            activeZone={activeZone}
            onSelectZone={(z) => setActiveZone(z)}
            onInspect={(item) => setInspectedItem(item)}
            selectedAssetId={inspectedItem?.id}
            currentPhase={currentPhase}
            leakActive={leakRevealed}
            top1AreaId={waveform.top1_area_id}
            top2AreaId={waveform.top2_area_id}
            top1PipeId={cycleRecord?.pravah_top1_pipe_id ?? ''}
            top2PipeId={cycleRecord?.pravah_top2_pipe_id ?? ''}
            sensorDrops={waveform.sensor_pressure_drops_m}
            currentInletP={currentInletP}
            currentTailP={currentTailP}
            heightClassName="h-[370px] sm:h-[465px]"
          />
        </div>

        {/* Clean Industrial Decision & Telemetry Panel */}
        <aside className="panel flex min-w-0 flex-col overflow-hidden">
          {/* Status Banner — Crisp Restrained Left Accent + Soft Tinted Surface */}
          <div
            className={cn(
              'border-b border-[#E2E8F0] border-l-4 px-4 py-3.5',
              leakRevealed
                ? 'border-l-[#DC2626] bg-[#FEF2F2]/70'
                : 'border-l-[#059669] bg-[#ECFDF5]/65'
            )}
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[#475569]">
              <span className="truncate font-semibold text-[#0B1F3A]">
                {waveform.dma_id} · {waveform.dma_name}
              </span>
              <span className="shrink-0 font-mono-num">Day {waveform.day_index}</span>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {leakRevealed ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#B91C1C]" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#047857]" />
                )}
                <span
                  className={cn(
                    'text-base font-bold',
                    leakRevealed ? 'text-[#B91C1C]' : 'text-[#047857]'
                  )}
                >
                  {leakRevealed ? 'Leak Detected' : 'All Clear'}
                </span>
              </div>
              {leakRevealed && (
                <StatusBadge tone="crit" className="font-mono-num">
                  {(waveform.pravah_confidence * 100).toFixed(1)}% conf
                </StatusBadge>
              )}
            </div>

            <div className="mt-1 font-mono-num text-xs text-[#475569]">
              {leakRevealed && cycleRecord
                ? `Est. loss: ${Math.round(cycleRecord.pravah_est_leak_volume_l_day).toLocaleString()} L/day (${Math.round(cycleRecord.pravah_est_leak_rate_lph).toLocaleString()} L/hr)`
                : 'Measured inflow matches normal tank-fill decay'}
            </div>
          </div>

          <div className="flex flex-1 flex-col divide-y divide-[#E2E8F0] px-4">
            {/* MNF vs PRAVAH Verdict Strip */}
            <div className="grid grid-cols-2 gap-2.5 py-3.5">
              <div className="panel-subtle px-3 py-2">
                <div className="text-[11px] font-medium text-[#64748B]">Single-Day MNF</div>
                <div className="mt-1">
                  <StatusBadge
                    tone={mnfFlagged ? (waveform.has_leak ? 'warn' : 'crit') : 'ok'}
                  >
                    {mnfFlagged ? (waveform.has_leak ? 'Flagged' : 'False Alarm') : 'No Alert'}
                  </StatusBadge>
                </div>
              </div>
              <div className="panel-subtle px-3 py-2">
                <div className="text-[11px] font-medium text-[#64748B]">PRAVAH Engine</div>
                <div className="mt-1">
                  <StatusBadge tone={leakRevealed ? 'crit' : 'ok'}>
                    {leakRevealed ? 'Confirmed' : 'All Clear'}
                  </StatusBadge>
                </div>
              </div>
            </div>

            {/* Phase FSM State & Live Step Readouts */}
            <div className="py-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#0B1F3A]">Hydraulic Phase</span>
                <span className="font-mono-num font-semibold text-[#0369A1]">{currentTime}</span>
              </div>

              <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1">
                {STAGES.map((st) => {
                  const active = st.phase === currentPhase
                  return (
                    <div
                      key={st.phase}
                      className={cn(
                        'rounded px-1.5 py-1 text-center text-[11px] font-semibold',
                        active
                          ? st.phase === 'FILLING_SURGE'
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : st.phase === 'PRESSURIZED'
                              ? 'bg-[#E0F2FE] text-[#0369A1]'
                              : 'bg-[#0B1F3A] text-white'
                          : 'text-[#64748B]'
                      )}
                    >
                      {st.short}
                    </div>
                  )
                })}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="panel-subtle px-3 py-2">
                  <div className="text-[11px] text-[#64748B]">Zone Inflow</div>
                  <div className="mt-0.5 font-mono-num text-base font-bold text-[#0B1F3A]">
                    {currentFlow.toFixed(1)}{' '}
                    <span className="text-xs font-normal text-[#64748B]">L/s</span>
                  </div>
                  {currentBaseline !== null && (
                    <div className="font-mono-num text-[11px] text-[#64748B]">
                      Base {currentBaseline.toFixed(1)} L/s
                    </div>
                  )}
                </div>
                <div className="panel-subtle px-3 py-2">
                  <div className="text-[11px] text-[#64748B]">Inlet / Tail Head</div>
                  <div className="mt-0.5 font-mono-num text-base font-bold text-[#0369A1]">
                    {currentInletP.toFixed(1)} / {currentTailP.toFixed(1)} m
                  </div>
                  <div className="font-mono-num text-[11px] text-[#64748B]">
                    CUSUM {currentCusum !== null ? currentCusum.toFixed(1) : '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Top-1 & Top-2 Localized Suspects */}
            <div className="py-3.5">
              <div className="text-xs font-semibold text-[#0B1F3A]">Ranked Suspect Sectors</div>
              {leakRevealed && localizedEvent ? (
                <div className="mt-2.5 space-y-2.5">
                  {localizedEvent.ranked_areas.slice(0, 2).map((area) => {
                    const first = area.rank === 1
                    return (
                      <div key={area.area_id}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#0B1F3A]">
                            <span
                              className={cn(
                                'mr-1.5 font-mono-num font-bold',
                                first ? 'text-[#B91C1C]' : 'text-[#B45309]'
                              )}
                            >
                              #{area.rank}
                            </span>
                            {formatAreaLabel(area.area_id)}
                          </span>
                          <span className="font-mono-num font-semibold text-[#475569]">
                            {(area.cosine_similarity * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              first ? 'bg-[#DC2626]' : 'bg-[#D97706]'
                            )}
                            style={{ width: `${Math.max(12, area.cosine_similarity * 100)}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-[#64748B]">
                  No abnormal pressure-drop signature detected during this step.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Synchronized Supply-Cycle Playback Controls */}
      <div className="panel flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0369A1] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#075985]"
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
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] transition-colors hover:bg-[#F8FAFC] hover:text-[#0B1F3A]"
            title="Restart cycle"
            aria-label="Restart cycle"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="relative min-w-[160px] flex-1">
          <div className="pointer-events-none absolute left-0 right-0 top-1/2 flex h-1.5 -translate-y-1/2 overflow-hidden rounded-full opacity-45">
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
          <PrecisionSlider
            value={currentIdx}
            min={0}
            max={Math.max(0, totalSteps - 1)}
            step={1}
            onValueChange={(next) => {
              setIsPlaying(false)
              setReplayStep(next, true)
            }}
            ariaLabel="Supply cycle replay timeline"
            tone={leakRevealed ? 'crit' : 'water'}
          />
        </div>

        <span className="font-mono-num text-xs font-semibold text-[#0B1F3A]">{currentTime}</span>

        <button
          type="button"
          onClick={() => setReplaySpeedMs(replaySpeedMs === 260 ? 130 : 260)}
          className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 font-mono-num text-xs font-semibold text-[#334155] hover:border-[#0369A1]"
          title="Toggle playback speed"
        >
          {replaySpeedMs === 260 ? '1×' : '2×'}
        </button>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => focusZoneDay('DMA-1', 20)}
            className={cn(
              'rounded-md border px-2.5 py-1 font-semibold transition-colors',
              waveform.dma_id === 'DMA-1' && waveform.day_index === 20
                ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#0369A1]'
            )}
          >
            Normal Surge (D20)
          </button>
          <button
            type="button"
            onClick={() => focusZoneDay('DMA-2', 18)}
            className={cn(
              'rounded-md border px-2.5 py-1 font-semibold transition-colors',
              waveform.dma_id === 'DMA-2' && waveform.day_index === 18
                ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#B91C1C]'
            )}
          >
            Active Leak (D18)
          </button>
        </div>
      </div>

      {/* Synchronized Telemetry Waveform */}
      <div className="panel min-w-0 p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0B1F3A]">
            Inflow vs. Expected Tank-Fill Baseline & Tail Head
          </h2>
          <span className="font-mono-num text-xs text-[#64748B]">
            5-min intervals · Shaded by FSM phase
          </span>
        </div>
        <EChartBox option={flowChartOption} height={270} />
      </div>

      {/* Technical Details Disclosure */}
      <TechnicalDetails
        title="Cycle Hydraulic & Detection Details"
        subtitle="Phase FSM durations, CUSUM score, MNF z-score, and per-logger ΔP"
      >
        <div className="grid grid-cols-1 gap-5 font-mono-num text-xs text-[#334155] md:grid-cols-3">
          <div className="space-y-1.5">
            <div className="font-sans text-xs font-bold text-[#0B1F3A]">Phase FSM</div>
            <div>Current state: {currentPhase}</div>
            <div>Guard window: {waveform.cycle_summary.guard_window_minutes} min</div>
            <div>Pressurized: {waveform.cycle_summary.pressurized_duration_minutes} min</div>
            <div>Drain duration: {waveform.cycle_summary.low_pressure_drain_minutes} min</div>
            <div>
              Valve drift:{' '}
              {waveform.drift_open_min >= 0
                ? `+${waveform.drift_open_min}`
                : waveform.drift_open_min}{' '}
              min
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-sans text-xs font-bold text-[#0B1F3A]">Detection Metrics</div>
            <div>Depletion factor: {waveform.depletion_factor.toFixed(2)}×</div>
            <div>Live CUSUM: {currentCusum !== null ? currentCusum.toFixed(2) : '—'}</div>
            <div>Peak CUSUM: {cycleRecord ? cycleRecord.pravah_cusum_peak.toFixed(1) : '—'}</div>
            <div>
              MNF flow: {waveform.mnf_lps.toFixed(2)} L/s (z=
              {cycleRecord ? cycleRecord.mnf_z_score.toFixed(2) : '0.00'})
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-sans text-xs font-bold text-[#0B1F3A]">
              Sparse Logger ΔP (m)
            </div>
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
