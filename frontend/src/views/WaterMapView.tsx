import { useEffect, useMemo, useState } from 'react'
import * as echarts from 'echarts'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import type { DemoBundle } from '../types/pravah'
import { getMidSteadySupplyStep, usePravahStore } from '../store/usePravahStore'
import { cn } from '../lib/cn'
import {
  formatClock12h,
  formatDurationMinutes,
  formatSimulationDateRange,
  formatSupplyWindow12h,
  getSimulationDate,
} from '../lib/datetime'
import { EChartBox } from '../components/charts/EChartBox'
import { WaterGridMap, type InspectableAsset } from '../components/WaterGridMap'
import { ItemInspectorCard } from '../components/ItemInspectorCard'
import {
  PrecisionSlider,
  StatusBadge,
  TechnicalDetails,
  formatAreaLabel,
} from '../components/ui/Primitives'
import {
  DayStripBar,
  LiquidTankCylinder,
  RadialDialGauge,
  type DayStripItem,
} from '../components/ui/WaterWidgets'

const PHASES = [
  { id: 'OFF_EMPTY', label: 'Off' },
  { id: 'FILLING_SURGE', label: 'Refilling' },
  { id: 'PRESSURIZED', label: 'Steady' },
  { id: 'DRAINING', label: 'Draining' },
]

export function WaterMapView({
  bundle,
  mode = 'snapshot',
}: {
  bundle: DemoBundle
  mode?: 'live' | 'snapshot'
}) {
  const {
    zoneScope,
    activeZone,
    selectedDay,
    replayStep,
    isPlaying,
    setZoneScope,
    setSelectedDay,
    setReplayStep,
    setIsPlaying,
    focusZoneDay,
  } = usePravahStore()

  const waveform = useMemo(() => {
    return (
      bundle.test_cycle_waveforms.find(
        (w) => w.dma_id === activeZone && w.day_index === selectedDay
      ) ??
      bundle.test_cycle_waveforms.find((w) => w.dma_id === activeZone) ??
      bundle.test_cycle_waveforms[0]
    )
  }, [bundle.test_cycle_waveforms, activeZone, selectedDay])

  const localizedEvent = useMemo(
    () =>
      bundle.localized_events.find(
        (e) => e.dma_id === waveform.dma_id && e.day_index === waveform.day_index
      ),
    [bundle.localized_events, waveform]
  )

  const cycleRecord = useMemo(
    () =>
      bundle.mnf_vs_pravah_test_cycles.find(
        (c) => c.dma_id === waveform.dma_id && c.day_index === waveform.day_index
      ),
    [bundle.mnf_vs_pravah_test_cycles, waveform]
  )

  const dayStripItems = useMemo<DayStripItem[]>(() => {
    const days = Array.from(new Set(bundle.test_cycle_waveforms.map((w) => w.day_index))).sort(
      (a, b) => a - b
    )
    return days.map((day) => {
      const rows = bundle.mnf_vs_pravah_test_cycles.filter((c) => c.day_index === day)
      const leakRows = rows.filter((c) => c.pravah_pred_leak)
      const scoped = rows.some((c) => c.dma_id === activeZone && c.pravah_pred_leak)
      return {
        day,
        leakCount: leakRows.length,
        totalLossLDay: leakRows.reduce((s, r) => s + r.pravah_est_leak_volume_l_day, 0),
        activeLeak: scoped,
      }
    })
  }, [bundle, activeZone])

  const totalSteps = waveform.timestamps.length
  const [speed, setSpeed] = useState<1 | 2 | 4>(1)
  const [inspected, setInspected] = useState<InspectableAsset | null>(null)

  useEffect(() => {
    setReplayStep(getMidSteadySupplyStep(waveform))
    setIsPlaying(false)
  }, [waveform, setReplayStep, setIsPlaying])

  useEffect(() => {
    if (!isPlaying) return
    const ms = speed === 4 ? 75 : speed === 2 ? 150 : 280

    let timerId: number | null = null
    let ws: WebSocket | null = null
    let cancelled = false

    const startLocalTimer = () => {
      if (cancelled || timerId !== null) return
      timerId = window.setInterval(() => {
        const curr = usePravahStore.getState().replayStep
        if (curr >= totalSteps - 1) {
          setIsPlaying(false)
        } else {
          setReplayStep(curr + 1)
        }
      }, ms)
    }

    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost')

    if (mode === 'live' && isLocalHost) {
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
        const wsUrl = `${proto}//${window.location.host}/ws/live/${encodeURIComponent(
          activeZone
        )}?day_index=${selectedDay}&interval_ms=${ms}`
        ws = new WebSocket(wsUrl)
        let receivedFrames = false

        ws.onmessage = (evt) => {
          if (cancelled) return
          try {
            const payload = JSON.parse(String(evt.data)) as {
              step?: number
              event?: string
            }
            if (typeof payload.step === 'number') {
              receivedFrames = true
              setReplayStep(Math.min(payload.step, Math.max(0, totalSteps - 1)))
            } else if (payload.event === 'replay_complete') {
              setIsPlaying(false)
            }
          } catch {
            // Ignore malformed message
          }
        }
        ws.onerror = () => {
          startLocalTimer()
        }
        ws.onclose = () => {
          if (!receivedFrames && !cancelled) {
            startLocalTimer()
          }
        }
      } catch {
        startLocalTimer()
      }
    } else {
      startLocalTimer()
    }

    return () => {
      cancelled = true
      if (timerId !== null) window.clearInterval(timerId)
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close()
      }
    }
  }, [isPlaying, speed, totalSteps, mode, activeZone, selectedDay, setIsPlaying, setReplayStep])

  const safeIdx = Math.min(replayStep, Math.max(0, totalSteps - 1))
  const currentTime = waveform.timestamps[safeIdx] ?? ''
  const currentPhase = waveform.phases[safeIdx] ?? 'OFF_EMPTY'
  const currentFlow = waveform.flow_inlet_lps[safeIdx] ?? 0
  const currentBaseline = waveform.pravah_baseline_lps[safeIdx]
  const currentInletP = waveform.inlet_pressure_m[safeIdx] ?? 0
  const currentTailP = waveform.tail_pressure_m[safeIdx] ?? 0
  const currentCusum = waveform.cusum_trace[safeIdx] ?? 0

  const leakDetectedAtCursor =
    waveform.pravah_pred_leak &&
    (currentPhase === 'PRESSURIZED' || currentPhase === 'DRAINING' || currentCusum > 6)
  const mnfFlaggedAtCursor =
    waveform.mnf_pred_leak &&
    (currentPhase === 'PRESSURIZED' || currentPhase === 'DRAINING' || safeIdx > totalSteps * 0.45)

  const excessFlow =
    typeof currentBaseline === 'number' && Number.isFinite(currentBaseline)
      ? currentFlow - currentBaseline
      : null

  const tankFillPct = useMemo(() => {
    if (currentPhase === 'OFF_EMPTY') return 8
    if (currentPhase === 'FILLING_SURGE') {
      const fillIndices = waveform.phases
        .map((p, i) => (p === 'FILLING_SURGE' ? i : -1))
        .filter((i) => i >= 0)
      const pos = fillIndices.indexOf(safeIdx)
      const prog = fillIndices.length > 1 ? Math.max(0, pos) / (fillIndices.length - 1) : 0.5
      return Math.round(18 + prog * 68)
    }
    if (currentPhase === 'PRESSURIZED') return leakDetectedAtCursor ? 74 : 92
    return 32
  }, [currentPhase, waveform.phases, safeIdx, leakDetectedAtCursor])

  const handlePlayToggle = () => {
    if (isPlaying) {
      setIsPlaying(false)
      return
    }
    setReplayStep(0)
    setIsPlaying(true)
  }

  const rankedAreas = localizedEvent?.ranked_areas ?? []
  const top1PipeId = localizedEvent?.pravah_top1_pipe_id ?? cycleRecord?.pravah_top1_pipe_id ?? ''
  const top2PipeId = localizedEvent?.pravah_top2_pipe_id ?? cycleRecord?.pravah_top2_pipe_id ?? ''

  const handleInspectSuspect = (rank: 1 | 2) => {
    const areaId = rank === 1 ? waveform.top1_area_id : waveform.top2_area_id
    const pipeId = rank === 1 ? top1PipeId : top2PipeId
    const feat = bundle.network_geojson.features.find(
      (f) => f.geometry.type === 'LineString' && String(f.properties.id) === pipeId
    )
    const p = feat?.properties ?? {}
    setInspected({
      kind: 'pipe',
      id: pipeId || (rank === 1 ? 'Top-1 Pipe' : 'Top-2 Pipe'),
      dmaId: waveform.dma_id,
      dmaName: waveform.dma_name,
      title: formatAreaLabel(areaId),
      subtitle: rank === 1 ? 'Most likely leaking street pipe' : 'Secondary candidate pipe',
      diameterMm: Number(p.diameter_mm ?? 100),
      lengthM: Number(p.length_m ?? 240),
      material: String(p.material ?? 'DI'),
      areaId,
      suspectRank: rank,
      estLossLDay: rank === 1 ? cycleRecord?.pravah_est_leak_volume_l_day : undefined,
      estLossLHr: rank === 1 ? cycleRecord?.pravah_est_leak_rate_lph : undefined,
      similarityPct: (rankedAreas[rank - 1]?.cosine_similarity ?? 0) * 100,
    })
  }

  const trainStartIso = bundle.dataset_summary.split_timestamp_bounds.train[0]
  const simDateInfo = useMemo(
    () => getSimulationDate(waveform.day_index, trainStartIso),
    [waveform.day_index, trainStartIso]
  )
  const dmaScheduleWindow = useMemo(() => {
    const dma = bundle.dma_zones[waveform.dma_id]
    if (!dma) return null
    return formatSupplyWindow12h(dma.nominal_start_min, dma.nominal_duration_min)
  }, [bundle.dma_zones, waveform.dma_id])

  const formattedCurrentTime = formatClock12h(currentTime)

  const chartOption: echarts.EChartsOption = useMemo(() => {
    const times = waveform.timestamps.map((t) => formatClock12h(t))
    const flowData = waveform.flow_inlet_lps.map((v, i) => (i <= safeIdx ? v : null))
    const baseData = waveform.pravah_baseline_lps.map((v, i) => (i <= safeIdx ? v : null))
    const tailData = waveform.tail_pressure_m.map((v, i) => (i <= safeIdx ? v : null))

    const phaseBands: { start: number; end: number; color: string }[] = []
    let runPhase = waveform.phases[0]
    let runStart = 0
    for (let i = 1; i <= waveform.phases.length; i++) {
      const p = waveform.phases[i]
      if (p !== runPhase) {
        if (runPhase === 'FILLING_SURGE') {
          phaseBands.push({ start: runStart, end: i - 1, color: 'rgba(245, 158, 11, 0.11)' })
        } else if (runPhase === 'PRESSURIZED') {
          phaseBands.push({ start: runStart, end: i - 1, color: 'rgba(20, 121, 255, 0.05)' })
        } else if (runPhase === 'DRAINING') {
          phaseBands.push({ start: runStart, end: i - 1, color: 'rgba(100, 116, 139, 0.08)' })
        }
        runPhase = p
        runStart = i
      }
    }

    return {
      backgroundColor: '#FFFFFF',
      animation: false,
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#FFFFFF',
        borderColor: '#DCE7F7',
        borderWidth: 1,
        padding: [10, 14],
        textStyle: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 12 },
        extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : []
          if (list.length === 0) return ''
          const idx = Number((list[0] as { dataIndex?: number }).dataIndex ?? 0)
          const tLabel = times[idx] ?? ''
          const phaseId = waveform.phases[idx] ?? 'OFF_EMPTY'
          const phaseTxt = PHASES.find((p) => p.id === phaseId)?.label ?? phaseId
          const lines = list
            .map((p) => {
              const item = p as { marker?: string; seriesName?: string; value?: number | null }
              if (item.value === null || item.value === undefined) return ''
              const unit = item.seriesName?.includes('Pressure') ? 'm' : 'L/s'
              return `<div style="display:flex;justify-content:space-between;gap:16px;margin-top:4px">
                <span>${item.marker ?? ''}${item.seriesName ?? ''}</span>
                <strong style="font-variant-numeric:tabular-nums">${Number(item.value).toFixed(1)} ${unit}</strong>
              </div>`
            })
            .filter(Boolean)
            .join('')
          return `<div>
            <div style="font-weight:800;color:#0F1B33;margin-bottom:2px">${simDateInfo.fullDate} · ${tLabel}</div>
            <div style="font-size:11px;color:#647896;margin-bottom:6px">Supply Phase: <strong>${phaseTxt}</strong></div>
            ${lines}
          </div>`
        },
      },
      legend: {
        top: 0,
        left: 0,
        icon: 'circle',
        itemWidth: 9,
        itemHeight: 9,
        textStyle: { color: '#425470', fontSize: 12, fontWeight: 600 },
      },
      grid: { top: 44, left: 52, right: 52, bottom: 28 },
      xAxis: {
        type: 'category',
        data: times,
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#DCE7F7' } },
        axisLabel: { color: '#788AA4', fontFamily: 'Inter, sans-serif', fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          name: 'Flow (L/s)',
          nameTextStyle: { color: '#788AA4', fontSize: 11, padding: [0, 0, 0, 8] },
          axisLabel: {
            color: '#788AA4',
            formatter: '{value}',
            fontFamily: 'Inter, sans-serif',
            fontSize: 11,
          },
          splitLine: { lineStyle: { color: '#EEF3FA' } },
        },
        {
          type: 'value',
          name: 'Tap Head (m)',
          min: 0,
          max: 36,
          nameTextStyle: { color: '#788AA4', fontSize: 11, padding: [0, 8, 0, 0] },
          axisLabel: {
            color: '#059669',
            formatter: '{value} m',
            fontFamily: 'Inter, sans-serif',
            fontSize: 11,
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: 'Actual Water Flow',
          type: 'line',
          smooth: 0.35,
          showSymbol: false,
          lineStyle: { width: 3, color: '#1479FF' },
          itemStyle: { color: '#1479FF' },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(20, 121, 255, 0.28)' },
              { offset: 1, color: 'rgba(0, 184, 244, 0.02)' },
            ]),
          },
          data: flowData,
          markArea: {
            silent: true,
            data: phaseBands.map((b) => [
              { xAxis: times[b.start], itemStyle: { color: b.color } },
              { xAxis: times[b.end] },
            ]),
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#0F1B33', type: 'dashed', width: 1.5 },
            label: { show: false },
            data: [{ xAxis: times[safeIdx] }],
          },
        },
        {
          name: 'Normal Refill Curve',
          type: 'line',
          smooth: 0.35,
          showSymbol: false,
          lineStyle: { width: 2, type: 'dashed', color: '#788AA4' },
          itemStyle: { color: '#788AA4' },
          data: baseData,
        },
        {
          name: 'End Tap Pressure',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.35,
          showSymbol: false,
          lineStyle: { width: 2.5, color: '#10B981' },
          itemStyle: { color: '#10B981' },
          data: tailData,
        },
      ],
    }
  }, [waveform, safeIdx, simDateInfo.fullDate])

  const isNormalPreset = activeZone === 'DMA-1' && selectedDay === 20
  const isLeakPreset = activeZone === 'DMA-2' && selectedDay === 18

  return (
    <div className="space-y-5">
      <DayStripBar
        items={dayStripItems}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
        trainStartIso={trainStartIso}
        contextLabel={`${waveform.dma_name} (${activeZone})${dmaScheduleWindow ? ` · ${dmaScheduleWindow}` : ''} · ${formatSimulationDateRange(
          bundle.dataset_summary.split_days.test[0],
          bundle.dataset_summary.split_days.test[1],
          trainStartIso
        )}`}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_375px] xl:items-stretch">
        <div className="flex min-w-0 flex-col">
          <WaterGridMap
            bundle={bundle}
            zoneScope={zoneScope}
            activeZone={activeZone}
            onSelectZone={setZoneScope}
            onInspect={setInspected}
            selectedAssetId={inspected?.id ?? null}
            currentPhase={currentPhase}
            leakActive={leakDetectedAtCursor}
            top1AreaId={waveform.top1_area_id}
            top2AreaId={waveform.top2_area_id}
            top1PipeId={top1PipeId}
            top2PipeId={top2PipeId}
            sensorDrops={waveform.sensor_pressure_drops_m}
            currentInletP={currentInletP}
            currentTailP={currentTailP}
            currentFlowLps={currentFlow}
            currentDate={simDateInfo.monthDay}
            currentTime={formattedCurrentTime}
            isStreaming={isPlaying}
            heightClassName="h-[440px] sm:h-[540px] xl:h-full xl:flex-1 xl:min-h-[660px]"
          />
        </div>

        {/* Right Side Panel */}
        <aside className="flex min-w-0 flex-col justify-between gap-4">
          {/* 1. Plain-Language Morning Check Banner (Spotlight Target for Tour Step 2) */}
          <div
            data-tour-target="map-verdict"
            className={cn(leakDetectedAtCursor ? 'coral-hero-card' : 'emerald-hero-card', 'p-5')}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white/90">{waveform.dma_name}</span>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-mono-num text-[11px] font-extrabold text-white whitespace-nowrap">
                {simDateInfo.monthDay} · {formattedCurrentTime}
              </span>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {leakDetectedAtCursor ? (
                  <AlertTriangle className="h-5 w-5 shrink-0 text-white" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-white" />
                )}
                <span className="font-display text-xl font-extrabold text-white">
                  {leakDetectedAtCursor ? 'Leak Confirmed' : 'Normal Morning Refill'}
                </span>
              </div>
              {leakDetectedAtCursor && cycleRecord && (
                <span className="rounded-full bg-white px-2.5 py-0.5 font-mono-num text-xs font-extrabold text-[#E11D48] shadow-xs">
                  {(cycleRecord.pravah_confidence * 100).toFixed(0)}% sure
                </span>
              )}
            </div>

            <p className="mt-1.5 text-xs text-white/90">
              {leakDetectedAtCursor && cycleRecord
                ? `Losing about ${Math.round(cycleRecord.pravah_est_leak_volume_l_day).toLocaleString()} liters/day even after household tanks are full.`
                : 'Water flow follows normal morning tank refilling — no broken-pipe leak.'}
            </p>

            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-white/15 px-3 py-2 backdrop-blur-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/75">
                  Old Monitor Check
                </div>
                <div className="mt-0.5 text-xs font-extrabold text-white">
                  {mnfFlaggedAtCursor
                    ? !waveform.pravah_pred_leak
                      ? 'False Alarm!'
                      : 'Flagged Leak'
                    : 'No Alert'}
                </div>
              </div>
              <div className="rounded-2xl bg-white px-3 py-2 text-[#0F1B33] shadow-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#647896]">
                  PRAVAH Check
                </div>
                <div
                  className={cn(
                    'mt-0.5 text-xs font-extrabold',
                    leakDetectedAtCursor ? 'text-[#E11D48]' : 'text-[#059669]'
                  )}
                >
                  {leakDetectedAtCursor ? 'Confirmed Leak' : 'Verified Normal'}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Live Household Tank Fill + Tap Pressure Dial */}
          <div className="aqua-card p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#0F1B33]">Morning Supply Status</span>
              <span className="font-mono-num text-[11px] font-bold text-[#1479FF]">
                {currentFlow.toFixed(1)} L/s
                {excessFlow !== null && excessFlow > 0.4 ? ` (+${excessFlow.toFixed(1)} extra)` : ''}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 items-center gap-3">
              <LiquidTankCylinder
                percent={tankFillPct}
                tone={
                  leakDetectedAtCursor
                    ? 'crit'
                    : currentPhase === 'FILLING_SURGE'
                      ? 'warn'
                      : 'water'
                }
                label="Household Tanks"
                sublabel={PHASES.find((p) => p.id === currentPhase)?.label ?? 'Off'}
                height={118}
                compact
              />

              <div className="flex flex-col items-center">
                <RadialDialGauge
                  value={currentPhase === 'OFF_EMPTY' ? 0 : currentTailP}
                  min={0}
                  max={36}
                  decimals={1}
                  unit="m tap pressure"
                  label={currentTailP >= 12 || currentPhase === 'OFF_EMPTY' ? 'Safe ≥ 12 m' : 'Low Pressure'}
                  tone={
                    currentPhase === 'OFF_EMPTY'
                      ? 'water'
                      : currentTailP < 12
                        ? 'crit'
                        : leakDetectedAtCursor
                          ? 'warn'
                          : 'ok'
                  }
                  size={134}
                />
                <div className="mt-1 font-mono-num text-[11px] font-semibold text-[#647896]">
                  Inlet pressure {currentInletP.toFixed(1)} m
                </div>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-4 gap-1 rounded-full bg-[#F1F6FD] p-1">
              {PHASES.map((ph) => {
                const active = ph.id === currentPhase
                return (
                  <div
                    key={ph.id}
                    className={cn(
                      'rounded-full py-1 text-center text-[11px] font-bold transition-colors',
                      active
                        ? ph.id === 'FILLING_SURGE'
                          ? 'bg-[#F59E0B] text-white shadow-xs'
                          : ph.id === 'PRESSURIZED'
                            ? 'bg-[#1479FF] text-white shadow-xs'
                            : ph.id === 'DRAINING'
                              ? 'bg-[#00B8F4] text-white shadow-xs'
                              : 'bg-[#0F1B33] text-white shadow-xs'
                        : 'text-[#647896]'
                    )}
                  >
                    {ph.label}
                  </div>
                )
              })}
            </div>
          </div>

          {/* 3. Where to Check First */}
          <div className="aqua-card flex-1 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#0F1B33]">Where to Check First</span>
              <span className="text-[11px] font-semibold text-[#788AA4]">Top 2 streets</span>
            </div>

            {leakDetectedAtCursor && rankedAreas.length > 0 ? (
              <div className="mt-3 space-y-3">
                {rankedAreas.slice(0, 2).map((cand, idx) => {
                  const pct = Math.max(0, Math.min(100, cand.cosine_similarity * 100))
                  const isFirst = idx === 0
                  return (
                    <div
                      key={cand.area_id}
                      className="rounded-2xl border border-[#EDF3FA] bg-[#FAFDFE] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-bold text-[#0F1B33]">
                          <span
                            className={cn(
                              'mr-1.5 font-mono-num font-extrabold',
                              isFirst ? 'text-[#E11D48]' : 'text-[#D97706]'
                            )}
                          >
                            #{idx + 1}
                          </span>
                          {formatAreaLabel(cand.area_id)}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono-num text-[11px] font-bold text-[#526582]">
                            {pct.toFixed(0)}% match
                          </span>
                          <button
                            type="button"
                            onClick={() => handleInspectSuspect((idx + 1) as 1 | 2)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#EAF3FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1479FF] hover:bg-[#1479FF] hover:text-white"
                          >
                            <Eye className="h-3 w-3" />
                            Inspect
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E5EFFB]">
                        <div
                          className={cn(
                            'h-full rounded-full',
                            isFirst
                              ? 'bg-gradient-to-r from-[#FF4D6D] to-[#E11D48]'
                              : 'bg-gradient-to-r from-[#FBBF24] to-[#D97706]'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="mt-3 rounded-2xl border border-dashed border-[#DCE7F7] bg-[#F8FBFF] p-3.5 text-center text-xs text-[#647896]">
                No leak flagged at {formattedCurrentTime} on {simDateInfo.fullDate}. Click any pipe
                or blue sensor on the map to inspect details.
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Friendly Playback Bar */}
      <div className="aqua-card flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePlayToggle}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#1479FF] to-[#009DFF] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:brightness-105"
            style={{ boxShadow: '0 8px 18px -6px rgba(20, 121, 255, 0.5)' }}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause' : 'Play Cycle'}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false)
              setReplayStep(getMidSteadySupplyStep(waveform))
            }}
            aria-label="Reset replay to steady supply"
            title="Jump to steady flow"
            className="rounded-full border border-[#DCE7F7] bg-[#F6F9FE] p-2 text-[#425470] hover:bg-[#EAF3FF] hover:text-[#1479FF]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex min-w-[180px] flex-1 items-center gap-3">
          <PrecisionSlider
            value={safeIdx}
            min={0}
            max={Math.max(1, totalSteps - 1)}
            step={1}
            onValueChange={(v) => {
              setIsPlaying(false)
              setReplayStep(v)
            }}
            ariaLabel="Supply cycle time slider"
            tone={leakDetectedAtCursor ? 'crit' : 'water'}
          />
          <span className="min-w-[68px] shrink-0 text-right font-mono-num text-xs font-extrabold text-[#0F1B33] whitespace-nowrap">
            {formattedCurrentTime}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
          className="rounded-full border border-[#DCE7F7] bg-[#F6F9FE] px-3 py-1.5 font-mono-num text-xs font-extrabold text-[#1479FF] hover:bg-[#EAF3FF]"
        >
          {speed}×
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => focusZoneDay('DMA-1', 20)}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors',
              isNormalPreset
                ? 'bg-[#10B981] text-white shadow-xs'
                : 'bg-[#E8FBF3] text-[#059669] hover:bg-[#D1FAE5]'
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Normal Morning (Jan 20)
          </button>
          <button
            type="button"
            onClick={() => focusZoneDay('DMA-2', 18)}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors',
              isLeakPreset
                ? 'bg-[#F43F5E] text-white shadow-xs'
                : 'bg-[#FFEDF1] text-[#E11D48] hover:bg-[#FFE4E6]'
            )}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Active Leak (Jan 18)
          </button>
        </div>
      </div>

      {/* Synchronized Flow & Pressure Graph */}
      <div className="aqua-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[16px] font-extrabold text-[#0F1B33]">
              Actual Flow vs. Normal Refill Curve
            </h2>
            <p className="text-xs text-[#647896]">
              When the solid blue flow stays above the dashed grey refill line, water is escaping
              through a leak
            </p>
          </div>
          <StatusBadge tone="water" className="font-mono-num whitespace-nowrap">
            {simDateInfo.fullDate} · {formattedCurrentTime}
          </StatusBadge>
        </div>
        <EChartBox option={chartOption} height={280} />
      </div>

      <TechnicalDetails
        title="Engineering Telemetry (For Hydraulic Review)"
        summary="Valve timing transitions, supply phase durations, CUSUM peak, and per-sensor drops"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <div className="font-bold text-[#0F1B33]">4-Phase FSM Timings &amp; Durations</div>
            <div className="mt-1 font-mono-num">
              Open {formatClock12h(waveform.cycle_summary.detected_open_time)} → Steady{' '}
              {formatClock12h(waveform.cycle_summary.pressurized_start_time)} → Close{' '}
              {formatClock12h(waveform.cycle_summary.detected_close_time)}
            </div>
            <div className="mt-0.5 font-mono-num text-[#647896]">
              Fill Guard: {waveform.cycle_summary.guard_window_minutes} min · Steady:{' '}
              {formatDurationMinutes(waveform.cycle_summary.pressurized_duration_minutes)} · Drain:{' '}
              {waveform.cycle_summary.low_pressure_drain_minutes} min
            </div>
          </div>
          <div>
            <div className="font-bold text-[#0F1B33]">Detector Statistics</div>
            <div className="mt-1 font-mono-num">
              CUSUM Peak: {cycleRecord ? cycleRecord.pravah_cusum_peak.toFixed(1) : '—'} · MNF
              Z-Score: {cycleRecord ? cycleRecord.mnf_z_score.toFixed(2) : '—'}
            </div>
          </div>
          <div>
            <div className="font-bold text-[#0F1B33]">Sensor Pressure Drops (ΔP)</div>
            <div className="mt-1 font-mono-num">
              {Object.entries(waveform.sensor_pressure_drops_m)
                .map(([k, v]) => `${k.split('_')[1]}: ${Number(v).toFixed(2)} m`)
                .join(' · ') || 'Baseline nominal'}
            </div>
          </div>
        </div>
      </TechnicalDetails>

      <ItemInspectorCard asset={inspected} onClose={() => setInspected(null)} />
    </div>
  )
}
