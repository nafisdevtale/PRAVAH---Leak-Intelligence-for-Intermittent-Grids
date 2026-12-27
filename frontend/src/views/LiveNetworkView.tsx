import { useEffect, useMemo } from 'react'
import type * as echarts from 'echarts'
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { EntityInspectorDrawer } from '../components/EntityInspectorDrawer'
import { NetworkTwinMap } from '../components/NetworkTwinMap'
import { RadixSlider, TermHint } from '../components/ui/Primitives'
import { getMidPressurizedStep, usePravahStore } from '../store/usePravahStore'
import type { CycleWaveform, DemoBundle, HydraulicPhase } from '../types/pravah'

interface LiveNetworkViewProps {
  bundle: DemoBundle
}

const PHASE_META: Record<
  HydraulicPhase,
  { short: string; label: string; badge: string; bar: string; shade: string }
> = {
  OFF_EMPTY: {
    short: 'OFF',
    label: 'OFF · Empty Pipe',
    badge: 'border-white/12 bg-white/5 text-[#A3B1C6]',
    bar: '#334155',
    shade: 'rgba(100, 116, 139, 0.08)',
  },
  FILLING_SURGE: {
    short: 'FILL SURGE',
    label: 'FILLING SURGE (Guard)',
    badge: 'border-[#FBBF24]/45 bg-[#FBBF24]/15 text-[#FBBF24]',
    bar: '#FBBF24',
    shade: 'rgba(251, 191, 36, 0.12)',
  },
  PRESSURIZED: {
    short: 'PRESSURIZED',
    label: 'PRESSURIZED · Active',
    badge: 'border-[#22D3EE]/45 bg-[#22D3EE]/15 text-[#22D3EE]',
    bar: '#22D3EE',
    shade: 'rgba(34, 211, 238, 0.06)',
  },
  DRAINING: {
    short: 'DRAINING',
    label: 'DRAINING · Valve Closing',
    badge: 'border-amber-500/40 bg-amber-500/12 text-amber-300',
    bar: '#D97706',
    shade: 'rgba(217, 119, 6, 0.10)',
  },
}

function formatClock(iso: string): string {
  const parts = iso.split('T')
  return parts.length > 1 ? parts[1].slice(0, 5) : iso
}

export function LiveNetworkView({ bundle }: LiveNetworkViewProps) {
  const {
    dmaScope,
    activeDma,
    selectedDay,
    mapEngine,
    inspectedEntity,
    replayStep,
    isPlaying,
    pausedMidReplay,
    replaySpeedMs,
    setActiveDma,
    setMapEngine,
    setInspectedEntity,
    setReplayStep,
    setIsPlaying,
    setPausedMidReplay,
    setReplaySpeedMs,
    focusCycle,
  } = usePravahStore()

  const waveform: CycleWaveform = useMemo(() => {
    return (
      bundle.test_cycle_waveforms.find(
        (w) => w.dma_id === activeDma && w.day_index === selectedDay
      ) ?? bundle.test_cycle_waveforms[0]
    )
  }, [bundle.test_cycle_waveforms, activeDma, selectedDay])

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

  // Default initial cursor to representative mid-PRESSURIZED step (~60%) when DMA or Day changes
  useEffect(() => {
    setIsPlaying(false)
    setPausedMidReplay(false)
    setReplayStep(getMidPressurizedStep(waveform), false)
  }, [waveform, setIsPlaying, setPausedMidReplay, setReplayStep])

  // Smooth replay timer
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
  const currentTime = formatClock(waveform.timestamps[currentIdx] ?? '')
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

  const mnfAlertActive = waveform.mnf_pred_leak && currentIdx >= Math.floor(totalSteps * 0.5)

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

  // Build phase spans for both the scrubber color track and ECharts shaded bands
  const phaseSpans = useMemo(() => {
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

  // Apache ECharts Dual-Axis SCADA Waveform
  const chartOption: echarts.EChartsOption = useMemo(() => {
    const labels = waveform.timestamps.map(formatClock)
    const revealedFlow = waveform.flow_inlet_lps.map((v, i) => (i <= currentIdx ? v : null))
    const revealedBase = waveform.pravah_baseline_lps.map((v, i) => (i <= currentIdx ? v : null))
    const revealedInletP = waveform.inlet_pressure_m.map((v, i) => (i <= currentIdx ? v : null))
    const revealedTailP = waveform.tail_pressure_m.map((v, i) => (i <= currentIdx ? v : null))

    const markAreaData = phaseSpans.map((sp) => [
      {
        xAxis: labels[sp.startIdx],
        itemStyle: { color: PHASE_META[sp.phase].shade },
        name: PHASE_META[sp.phase].short,
      },
      { xAxis: labels[sp.endIdx] },
    ])

    return {
      animation: false,
      backgroundColor: 'transparent',
      grid: { top: 44, left: 56, right: 58, bottom: 58 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#101522',
        borderColor: 'rgba(255,255,255,0.14)',
        textStyle: { color: '#F8FAFC', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
        axisPointer: {
          type: 'cross',
          lineStyle: { color: 'rgba(34,211,238,0.5)', type: 'dashed' },
          label: { backgroundColor: '#171E30', color: '#F8FAFC' },
        },
      },
      legend: {
        top: 6,
        left: 0,
        textStyle: { color: '#A3B1C6', fontSize: 12, fontFamily: 'Inter, sans-serif' },
        itemWidth: 16,
        itemHeight: 8,
      },
      xAxis: {
        type: 'category',
        data: labels,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
        axisLabel: { color: '#A3B1C6', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          name: 'Flow (L/s)',
          nameTextStyle: { color: '#22D3EE', fontSize: 12, padding: [0, 0, 4, 8] },
          axisLabel: { color: '#A3B1C6', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
          splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
        },
        {
          type: 'value',
          name: 'Pressure (m)',
          min: 0,
          max: 40,
          nameTextStyle: { color: '#FBBF24', fontSize: 12, padding: [0, 8, 4, 0] },
          axisLabel: { color: '#A3B1C6', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
          splitLine: { show: false },
        },
      ],
      dataZoom: [
        { type: 'inside', start: 0, end: 100 },
        {
          type: 'slider',
          height: 18,
          bottom: 10,
          borderColor: 'rgba(255,255,255,0.08)',
          backgroundColor: '#090C12',
          fillerColor: 'rgba(34,211,238,0.16)',
          handleStyle: { color: '#22D3EE', borderColor: '#090C12' },
          textStyle: { color: '#A3B1C6', fontSize: 11 },
        },
      ],
      series: [
        {
          name: 'Observed Inlet Flow (L/s)',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.15,
          showSymbol: false,
          lineStyle: { color: '#22D3EE', width: 2.5 },
          itemStyle: { color: '#22D3EE' },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(34, 211, 238, 0.18)' },
                { offset: 1, color: 'rgba(34, 211, 238, 0.00)' },
              ],
            },
          },
          data: revealedFlow,
          markArea: {
            silent: true,
            label: {
              show: true,
              position: 'insideTop',
              color: '#94A3B8',
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
            },
            data: markAreaData as never,
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: 'rgba(248, 250, 252, 0.55)', type: 'dashed', width: 1.2 },
            label: {
              formatter: currentTime,
              color: '#F8FAFC',
              backgroundColor: '#171E30',
              padding: [3, 6],
              borderRadius: 4,
              fontSize: 11,
              fontFamily: 'JetBrains Mono, monospace',
            },
            data: [{ xAxis: currentTime }],
          },
        },
        {
          name: 'PRAVAH Clean Tank-Fill Baseline (L/s)',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.15,
          showSymbol: false,
          lineStyle: { color: '#34D399', width: 2, type: 'dashed' },
          itemStyle: { color: '#34D399' },
          data: revealedBase,
        },
        {
          name: 'Inlet PRV Pressure (m)',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.15,
          showSymbol: false,
          lineStyle: { color: '#94A3B8', width: 1.5 },
          itemStyle: { color: '#94A3B8' },
          data: revealedInletP,
        },
        {
          name: 'Critical Tail Pressure (m)',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.15,
          showSymbol: false,
          lineStyle: { color: '#FBBF24', width: 2 },
          itemStyle: { color: '#FBBF24' },
          data: revealedTailP,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: 'rgba(52, 211, 153, 0.5)', type: 'dotted', width: 1.5 },
            label: {
              formatter: '12m Safe Floor',
              position: 'insideEndTop',
              color: '#34D399',
              fontSize: 10,
            },
            data: [{ yAxis: 12 }],
          },
        },
      ],
    }
  }, [waveform, currentIdx, currentTime, phaseSpans])

  return (
    <div className="space-y-5">
      {/* Main 70 / 30 Spacious Operations Split */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left 70%: HiDPI Dual-Engine Map */}
        <div className="xl:col-span-8">
          <div className="h-[520px] xl:h-[580px]">
            <NetworkTwinMap
              bundle={bundle}
              dmaScope={dmaScope}
              activeDma={waveform.dma_id}
              mapEngine={mapEngine}
              onMapEngineChange={setMapEngine}
              onSelectDma={(dma) => setActiveDma(dma)}
              onInspect={(entity) => setInspectedEntity(entity)}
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
        </div>

        {/* Right 30%: Supply Cycle Verdict Stack */}
        <div className="flex flex-col gap-4 xl:col-span-4">
          {/* Active Regime & Telemetry Readout */}
          <div className="rounded-2xl border border-white/8 bg-[#101522] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[#A3B1C6]">
                <TermHint term="FSM">Hydraulic Regime</TermHint>
              </span>
              <span
                className={`rounded-lg border px-2.5 py-1 font-mono-num text-xs font-semibold ${PHASE_META[currentPhase].badge}`}
              >
                {PHASE_META[currentPhase].label}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">Flow</div>
                <div className="mt-1 font-mono-num text-lg font-bold text-[#22D3EE]">
                  {currentFlow.toFixed(1)}
                  <span className="ml-0.5 text-xs font-normal text-[#A3B1C6]">L/s</span>
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">Inlet / Tail</div>
                <div className="mt-1 font-mono-num text-base font-bold text-[#F8FAFC]">
                  {currentInletP.toFixed(1)}/{currentTailP.toFixed(1)}
                  <span className="text-xs font-normal text-[#A3B1C6]">m</span>
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">
                  <TermHint term="CUSUM" />
                </div>
                <div
                  className={`mt-1 font-mono-num text-lg font-bold ${
                    (currentCusum ?? 0) >= 4 ? 'text-[#F43F5E]' : 'text-[#34D399]'
                  }`}
                >
                  {currentCusum !== null ? currentCusum.toFixed(1) : '—'}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5 text-xs text-[#A3B1C6]">
              <span>
                Tank Depletion:{' '}
                <strong className="font-mono-num text-[#F8FAFC]">
                  {waveform.depletion_factor.toFixed(2)}×
                </strong>
              </span>
              <span>
                Valve Drift:{' '}
                <strong className="font-mono-num text-[#F8FAFC]">
                  {waveform.drift_open_min >= 0 ? `+${waveform.drift_open_min}` : waveform.drift_open_min}{' '}
                  min
                </strong>
              </span>
              <span>
                Clock: <strong className="font-mono-num text-[#F8FAFC]">{currentTime}</strong>
              </span>
            </div>
          </div>

          {/* Side-by-Side MNF vs PRAVAH Verdict Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            <div
              className={`rounded-2xl border p-4 ${
                mnfAlertActive
                  ? waveform.has_leak
                    ? 'border-[#FBBF24]/50 bg-[#FBBF24]/10'
                    : 'border-[#F43F5E]/60 bg-[#F43F5E]/12'
                  : 'border-white/8 bg-[#101522]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#A3B1C6]">
                  <TermHint term="MNF">Single-Day MNF</TermHint>
                </span>
                {mnfAlertActive ? (
                  <AlertTriangle className="h-4 w-4 text-[#FBBF24]" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-[#34D399]" />
                )}
              </div>
              <div className="mt-2 font-mono-num text-base font-bold text-[#F8FAFC]">
                {mnfAlertActive
                  ? waveform.has_leak
                    ? 'LEAK FLAGGED'
                    : 'FALSE ALARM'
                  : 'NOMINAL'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#A3B1C6]">
                {mnfAlertActive && !waveform.has_leak
                  ? `Min flow ${waveform.mnf_lps.toFixed(2)} L/s fooled MNF on a clean high-depletion weekend.`
                  : mnfAlertActive
                    ? 'Zone alarm only — cannot locate which street branch is leaking.'
                    : `Lowest flow (${waveform.mnf_lps.toFixed(2)} L/s) stayed under static limit.`}
              </p>
            </div>

            <div
              className={`rounded-2xl border p-4 ${
                leakRevealed
                  ? 'border-[#F43F5E]/70 bg-[#F43F5E]/14'
                  : 'border-[#34D399]/45 bg-[#34D399]/10'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]">
                  PRAVAH Verdict
                </span>
                {leakRevealed ? (
                  <ShieldAlert className="h-4 w-4 text-[#F43F5E]" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[#34D399]" />
                )}
              </div>
              <div className="mt-2 font-mono-num text-base font-bold text-[#F8FAFC]">
                {leakRevealed ? 'LEAK CONFIRMED' : 'CLEAN · NOMINAL'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#E2E8F0]">
                {leakRevealed && cycleRecord ? (
                  <>
                    Confidence{' '}
                    <span className="font-mono-num font-bold">
                      {(waveform.pravah_confidence * 100).toFixed(1)}%
                    </span>{' '}
                    · Est.{' '}
                    <span className="font-mono-num font-bold">
                      {Math.round(cycleRecord.pravah_est_leak_volume_l_day).toLocaleString()} L/d
                    </span>
                  </>
                ) : (
                  `Clean tank-fill curve matches prior depletion (${(waveform.pravah_confidence * 100).toFixed(1)}% leak prob).`
                )}
              </p>
            </div>
          </div>

          {/* Top-2 Suspect Similarity Bars */}
          <div className="flex-1 rounded-2xl border border-white/8 bg-[#101522] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#F8FAFC]">
                <Crosshair className="h-4 w-4 text-[#22D3EE]" />
                Suspect Sector Ranking
              </div>
              <span className="font-mono-num text-xs text-[#A3B1C6]">
                Truth: {waveform.has_leak ? waveform.true_area_id.split('-').slice(-1)[0] : 'Clean'}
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
                      className={`rounded-xl border px-3.5 py-2.5 ${
                        isTop1
                          ? 'border-[#F43F5E]/50 bg-[#F43F5E]/10'
                          : isTop2
                            ? 'border-[#FBBF24]/45 bg-[#FBBF24]/10'
                            : 'border-white/8 bg-[#090C12]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="font-medium text-[#F8FAFC]">
                          <span
                            className={`mr-2 font-mono-num font-bold ${
                              isTop1
                                ? 'text-[#F43F5E]'
                                : isTop2
                                  ? 'text-[#FBBF24]'
                                  : 'text-[#A3B1C6]'
                            }`}
                          >
                            TOP-{area.rank}
                          </span>
                          {area.area_id}
                        </span>
                        <span className="font-mono-num text-xs font-semibold text-[#F8FAFC]">
                          cos {area.cosine_similarity.toFixed(3)}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#090C12]">
                        <div
                          className={`h-full rounded-full ${
                            isTop1
                              ? 'bg-[#F43F5E]'
                              : isTop2
                                ? 'bg-[#FBBF24]'
                                : 'bg-slate-600'
                          }`}
                          style={{ width: `${Math.max(10, area.cosine_similarity * 100)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="mt-3 rounded-xl border border-white/8 bg-[#090C12] p-3.5 text-[13px] leading-relaxed text-[#A3B1C6]">
                {waveform.has_leak
                  ? 'Press Play Cycle or drag the timeline into PRESSURIZED to watch CUSUM cross threshold and isolate Top-1 & Top-2 branches.'
                  : 'All 4 sparse pressure loggers follow distributed household demand — zero localized pipe pressure-drop anomaly.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Floating Cycle Playback Bar with Phase-Colored Timeline */}
      <div className="rounded-2xl border border-white/10 bg-[#101522] p-4 shadow-lg">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] px-4 py-2 text-[13px] font-semibold text-[#090C12] transition hover:bg-[#67E8F9]"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isPlaying ? 'Pause' : pausedMidReplay ? 'Resume' : 'Play Cycle'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false)
                setPausedMidReplay(false)
                setReplayStep(0, false)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#090C12] px-3 py-2 text-[13px] text-[#A3B1C6] transition hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>

            <div className="flex rounded-xl border border-white/10 bg-[#090C12] p-0.5 font-mono-num text-xs">
              {[
                { label: '1×', ms: 320 },
                { label: '2×', ms: 160 },
                { label: '4×', ms: 75 },
              ].map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setReplaySpeedMs(s.ms)}
                  className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                    replaySpeedMs === s.ms
                      ? 'bg-[#171E30] text-[#F8FAFC]'
                      : 'text-[#A3B1C6] hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Instant Story Preset Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => focusCycle('DMA-1', 20)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                waveform.dma_id === 'DMA-1' && waveform.day_index === 20
                  ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#34D399]'
                  : 'border-white/10 bg-[#090C12] text-[#A3B1C6] hover:text-white'
              }`}
            >
              Normal Surge · No Leak (DMA-1 D20)
            </button>
            <button
              type="button"
              onClick={() => focusCycle('DMA-2', 18)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                waveform.dma_id === 'DMA-2' && waveform.day_index === 18
                  ? 'border-[#F43F5E]/60 bg-[#F43F5E]/15 text-[#F43F5E]'
                  : 'border-white/10 bg-[#090C12] text-[#A3B1C6] hover:text-white'
              }`}
            >
              Active Leak · Top-2 (DMA-2 D18)
            </button>
          </div>
        </div>

        {/* Phase-Colored Scrubber */}
        <div className="mt-4 flex items-center gap-3.5">
          <span className="w-20 shrink-0 font-mono-num text-xs text-[#A3B1C6]">
            Step {currentIdx + 1}/{totalSteps}
          </span>
          <div className="relative flex-1">
            {/* Colored phase background bar */}
            <div className="pointer-events-none absolute left-0 right-0 top-1/2 flex h-1.5 -translate-y-1/2 overflow-hidden rounded-full opacity-65">
              {phaseSpans.map((sp, i) => {
                const widthPct =
                  ((sp.endIdx - sp.startIdx + (i === phaseSpans.length - 1 ? 1 : 0)) /
                    Math.max(totalSteps, 1)) *
                  100
                return (
                  <div
                    key={`${sp.phase}-${i}`}
                    style={{ width: `${widthPct}%`, backgroundColor: PHASE_META[sp.phase].bar }}
                  />
                )
              })}
            </div>
            <RadixSlider
              value={currentIdx}
              min={0}
              max={Math.max(0, totalSteps - 1)}
              step={1}
              onValueChange={(next) => {
                setIsPlaying(false)
                setReplayStep(next, true)
              }}
              ariaLabel="Supply cycle replay scrubber"
              accent={leakRevealed ? 'rose' : 'cyan'}
            />
          </div>
          <span className="w-14 shrink-0 text-right font-mono-num text-sm font-semibold text-[#F8FAFC]">
            {currentTime}
          </span>
        </div>
      </div>

      {/* Full-Width Apache ECharts Dual-Axis SCADA Waveform */}
      <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
        <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Flow Decomposition vs. Head & Tail Pressure — {waveform.dma_id} (Day{' '}
              {waveform.day_index})
            </h2>
            <p className="text-[13px] text-[#A3B1C6]">
              Gap between solid cyan Observed Flow and dashed emerald Clean Tank-Fill Baseline
              isolates true excess leak outflow. Scroll or drag slider to zoom.
            </p>
          </div>
        </div>
        <EChartBox option={chartOption} height={330} />
      </div>

      {/* Slide-Over Entity Inspection Drawer */}
      <EntityInspectorDrawer
        entity={inspectedEntity}
        onClose={() => setInspectedEntity(null)}
        activeRecord={cycleRecord}
        localizedEvent={localizedEvent}
        leakActive={leakRevealed}
      />
    </div>
  )
}
