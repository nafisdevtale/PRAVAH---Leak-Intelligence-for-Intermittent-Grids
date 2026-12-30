import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import type { DemoBundle, PrvRecommendation, PrvSimulationResult } from '../types/pravah'
import { computeFavadClientSide, simulatePrvSetpoint } from '../lib/api'
import { cn } from '../lib/cn'
import { EChartBox } from '../components/charts/EChartBox'
import {
  AnimatedMetric,
  MotionCard,
  PrecisionSlider,
  SectionHeader,
  StatusBadge,
  TechnicalDetails,
} from '../components/ui/Primitives'
import { RadialDialGauge } from '../components/ui/WaterWidgets'

interface ZoneSimState {
  loading: boolean
  source: 'precomputed' | 'live' | 'snapshot'
  result: PrvSimulationResult | null
  error: string | null
}

const DEBOUNCE_MS = 260

export function PressureControlView({
  bundle,
  apiBaseUrl,
}: {
  bundle: DemoBundle
  apiBaseUrl: string | null
}) {
  const recs = bundle.prv_recommendations

  const [setpoints, setSetpoints] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {}
    for (const r of recs) init[r.dma_id] = r.recommended_prv_setpoint_m
    return init
  })

  const [simStates, setSimStates] = useState<Record<string, ZoneSimState>>(() => {
    const init: Record<string, ZoneSimState> = {}
    for (const r of recs) {
      init[r.dma_id] = {
        loading: false,
        source: 'precomputed',
        result: computeFavadClientSide(r, r.recommended_prv_setpoint_m, 12.0),
        error: null,
      }
    }
    return init
  })

  const timersRef = useRef<Record<string, number>>({})
  const controllersRef = useRef<Record<string, AbortController>>({})

  useEffect(() => {
    const timers = timersRef.current
    const ctrls = controllersRef.current
    return () => {
      Object.values(timers).forEach((id) => window.clearTimeout(id))
      Object.values(ctrls).forEach((c) => c.abort())
    }
  }, [])

  const runSimulation = useCallback(
    async (rec: PrvRecommendation, targetSp: number) => {
      controllersRef.current[rec.dma_id]?.abort()
      const ctrl = new AbortController()
      controllersRef.current[rec.dma_id] = ctrl

      setSimStates((prev) => ({
        ...prev,
        [rec.dma_id]: { ...prev[rec.dma_id], loading: true, error: null },
      }))

      const outcome = await simulatePrvSetpoint(apiBaseUrl, rec, targetSp, 12.0, ctrl.signal)
      if (ctrl.signal.aborted) return

      if (outcome.ok) {
        setSimStates((prev) => ({
          ...prev,
          [rec.dma_id]: {
            loading: false,
            source: outcome.source === 'live_api' ? 'live' : 'snapshot',
            result: outcome.result,
            error: null,
          },
        }))
      } else {
        setSimStates((prev) => ({
          ...prev,
          [rec.dma_id]: {
            loading: false,
            source: 'live',
            result: null,
            error: outcome.error,
          },
        }))
      }
    },
    [apiBaseUrl]
  )

  const handleSetpointChange = (rec: PrvRecommendation, rawVal: number) => {
    const clamped = Math.max(16.0, Math.min(rec.current_prv_setpoint_m, Number(rawVal.toFixed(2))))
    setSetpoints((prev) => ({ ...prev, [rec.dma_id]: clamped }))

    if (timersRef.current[rec.dma_id]) {
      window.clearTimeout(timersRef.current[rec.dma_id])
    }

    if (Math.abs(clamped - rec.recommended_prv_setpoint_m) < 0.005) {
      controllersRef.current[rec.dma_id]?.abort()
      setSimStates((prev) => ({
        ...prev,
        [rec.dma_id]: {
          loading: false,
          source: 'precomputed',
          result: computeFavadClientSide(rec, rec.recommended_prv_setpoint_m, 12.0),
          error: null,
        },
      }))
      return
    }

    setSimStates((prev) => ({
      ...prev,
      [rec.dma_id]: { ...prev[rec.dma_id], loading: true, error: null },
    }))
    timersRef.current[rec.dma_id] = window.setTimeout(() => {
      void runSimulation(rec, clamped)
    }, DEBOUNCE_MS)
  }

  const handleResetZone = (rec: PrvRecommendation) => {
    const opt = rec.recommended_prv_setpoint_m
    setSetpoints((prev) => ({ ...prev, [rec.dma_id]: opt }))
    if (timersRef.current[rec.dma_id]) window.clearTimeout(timersRef.current[rec.dma_id])
    controllersRef.current[rec.dma_id]?.abort()
    setSimStates((prev) => ({
      ...prev,
      [rec.dma_id]: {
        loading: false,
        source: 'precomputed',
        result: computeFavadClientSide(rec, opt, 12.0),
        error: null,
      },
    }))
  }

  const verifiedSafeList = recs
    .map((r) => simStates[r.dma_id])
    .filter((st) => st && !st.error && st.result && st.result.constraint_satisfied)

  const totalSavedLDay = verifiedSafeList.reduce(
    (s, st) => s + Math.max(0, st.result?.estimated_water_saved_l_day ?? 0),
    0
  )
  const totalSavedM3Mo = verifiedSafeList.reduce(
    (s, st) => s + Math.max(0, st.result?.estimated_water_saved_m3_month ?? 0),
    0
  )
  const unsafeCount = recs.filter(
    (r) => simStates[r.dma_id]?.result && !simStates[r.dma_id].result?.constraint_satisfied
  ).length
  const errorCount = recs.filter((r) => Boolean(simStates[r.dma_id]?.error)).length

  // Chart 1: Capsule Head Profile Comparison
  const headProfileOption: echarts.EChartsOption = useMemo(() => {
    const labels = recs.map((r) => r.dma_id)
    const currVals = recs.map((r) => r.current_prv_setpoint_m)
    const targetVals = recs.map((r) => setpoints[r.dma_id] ?? r.recommended_prv_setpoint_m)
    const tailVals = recs.map((r) => simStates[r.dma_id]?.result?.projected_min_tail_pressure_m ?? null)

    return {
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#DCE7F7',
        borderWidth: 1,
        textStyle: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 12 },
        extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
      },
      legend: { top: 0, left: 0, icon: 'circle', textStyle: { color: '#425470', fontSize: 12, fontWeight: 600 } },
      grid: { top: 44, left: 46, right: 86, bottom: 28 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: '#0F1B33', fontSize: 12, fontWeight: 700 },
        axisLine: { lineStyle: { color: '#DCE7F7' } },
      },
      yAxis: {
        type: 'value',
        max: 38,
        axisLabel: {
          color: '#788AA4',
          formatter: '{value} m',
          fontFamily: 'Inter, sans-serif',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#EEF3FA' } },
      },
      series: [
        {
          name: 'Current PRV',
          type: 'bar',
          barMaxWidth: 24,
          itemStyle: { color: '#CBD9EC', borderRadius: [8, 8, 0, 0] },
          data: currVals,
        },
        {
          name: 'Target PRV',
          type: 'bar',
          barMaxWidth: 24,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#00B8F4' },
              { offset: 1, color: '#1479FF' },
            ]),
            borderRadius: [8, 8, 0, 0],
          },
          data: targetVals,
        },
        {
          name: 'Projected Tail Head',
          type: 'bar',
          barMaxWidth: 24,
          itemStyle: { color: '#10B981', borderRadius: [8, 8, 0, 0] },
          data: tailVals.map((v) =>
            v === null
              ? null
              : {
                  value: v,
                  itemStyle: {
                    color: v < 12 ? '#F43F5E' : '#10B981',
                    borderRadius: [8, 8, 0, 0],
                  },
                }
          ),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#E11D48', type: 'dashed', width: 1.8 },
            label: {
              formatter: '12.0 m floor',
              position: 'end',
              distance: 6,
              color: '#E11D48',
              fontSize: 11,
              fontWeight: 700,
              fontFamily: 'Inter, sans-serif',
            },
            data: [{ yAxis: 12 }],
          },
        },
      ],
    }
  }, [recs, setpoints, simStates])

  // Chart 2: Smooth Multi-Spline FAVAD Response Curves (Reference Image 3 style)
  const favadCurveOption: echarts.EChartsOption = useMemo(() => {
    const deltas = [0, 2, 4, 6, 8, 10, 12]
    const colors = ['#1479FF', '#00B8F4', '#10B981']
    return {
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#FFFFFF',
        borderColor: '#DCE7F7',
        borderWidth: 1,
        textStyle: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 12 },
        extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
      },
      legend: { top: 0, left: 0, icon: 'circle', textStyle: { color: '#425470', fontSize: 12, fontWeight: 600 } },
      grid: { top: 44, left: 48, right: 20, bottom: 28 },
      xAxis: {
        type: 'category',
        data: deltas.map((d) => `-${d} m`),
        axisLabel: { color: '#526582', fontFamily: 'Inter, sans-serif', fontSize: 11 },
        axisLine: { lineStyle: { color: '#DCE7F7' } },
      },
      yAxis: {
        type: 'value',
        max: 55,
        axisLabel: {
          color: '#788AA4',
          formatter: '{value}%',
          fontFamily: 'Inter, sans-serif',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#EEF3FA' } },
      },
      series: recs.map((r, idx) => ({
        name: `${r.dma_id} (N₁=${r.favad_n1.toFixed(2)})`,
        type: 'line',
        smooth: 0.35,
        symbolSize: 7,
        lineStyle: { width: 2.8, color: colors[idx % colors.length] },
        itemStyle: { color: colors[idx % colors.length] },
        data: deltas.map((d) => {
          const pNew = Math.max(12, r.current_prv_setpoint_m - d)
          const cut = (1 - Math.pow(pNew / r.current_prv_setpoint_m, r.favad_n1)) * 100
          return Number(cut.toFixed(1))
        }),
      })),
    }
  }, [recs])

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Water Conservation"
        title="Save Water by Lowering Pipe Pressure"
        description="Gently dial down inlet valve pressure to slow leaks right away—while keeping upstairs tap pressure safely at or above 12.0 m."
      />

      {/* Bold Emerald-to-Cobalt Savings Hero Banner */}
      <MotionCard className="relative overflow-hidden rounded-[26px] p-5 text-white shadow-lg sm:p-6">
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(130deg, #1479FF 0%, #0EA5E9 55%, #10B981 100%)' }}
        />
        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-xs">
              <Droplets className="h-6 w-6 text-white" />
            </span>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-white/85">
                Projected Safe Water Savings
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <span className="font-mono-num text-3xl font-extrabold leading-none text-white sm:text-4xl">
                  <AnimatedMetric value={totalSavedLDay} locale />
                  <span className="ml-1.5 text-sm font-bold text-white/85">L/day</span>
                </span>
                <span className="rounded-full bg-white/20 px-3 py-1 font-mono-num text-xs font-extrabold text-white">
                  <AnimatedMetric value={totalSavedM3Mo} locale /> m³/mo
                </span>
              </div>
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-white/90">
                <Info className="h-3.5 w-3.5 shrink-0" />
                Planning simulator only — does not directly change physical street valves.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-2xl bg-white/15 px-4 py-2.5 text-center backdrop-blur-xs">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-white/80">
                Safe Tail Floor
              </div>
              <div className="mt-0.5 font-mono-num text-lg font-extrabold">≥ 12.0 m</div>
            </div>
            <div className="rounded-2xl bg-white/15 px-4 py-2.5 text-center backdrop-blur-xs">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-white/80">
                Safety Status
              </div>
              <div className="mt-0.5 font-mono-num text-lg font-extrabold">
                {unsafeCount + errorCount === 0
                  ? `${verifiedSafeList.length}/${recs.length} Safe`
                  : `${unsafeCount + errorCount} Alert`}
              </div>
            </div>
          </div>
        </div>
      </MotionCard>

      {/* 3 Tactile Radial Pressure Dial Cards (Reference Images 1 & 5) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {recs.map((rec, idx) => {
          const targetSp = setpoints[rec.dma_id] ?? rec.recommended_prv_setpoint_m
          const st = simStates[rec.dma_id]
          const sim = st?.result
          const isUnsafe = Boolean(sim && !sim.constraint_satisfied)
          const floorPct = (12 / 26) * 100
          const tailPct = sim
            ? Math.max(0, Math.min(100, (sim.projected_min_tail_pressure_m / 26) * 100))
            : 0
          const tailMargin = sim ? sim.projected_min_tail_pressure_m - 12.0 : null

          const dialTone = st?.error || isUnsafe ? 'crit' : tailMargin !== null && tailMargin < 1.2 ? 'warn' : 'ok'

          return (
            <div
              key={rec.dma_id}
              data-tour-target={idx === 0 ? 'pressure-first-dial' : undefined}
            >
            <MotionCard
              delay={0.05 * idx}
              className={cn(
                'aqua-card flex h-full flex-col overflow-hidden p-5',
                (st?.error || isUnsafe) && 'border-[#FDA4AF] ring-2 ring-[#F43F5E]/15'
              )}
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-[16px] font-extrabold text-[#0F1B33]">
                      {rec.dma_name}
                    </h2>
                  </div>
                  <div className="mt-0.5 text-[11.5px] font-medium text-[#788AA4]">
                    {rec.dma_id} · Starts at {rec.current_prv_setpoint_m.toFixed(1)} m inlet pressure
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleResetZone(rec)}
                  aria-label={`Reset ${rec.dma_id} to optimal setpoint`}
                  title="Reset to optimal setpoint"
                  className="rounded-full border border-[#DCE7F7] bg-[#F6F9FE] p-2 text-[#425470] transition-colors hover:bg-[#EAF3FF] hover:text-[#1479FF]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Status Badge + Live Source Indicator */}
              <div className="mt-3 flex items-center justify-between gap-2">
                <StatusBadge
                  tone={st?.loading ? 'water' : st?.error || isUnsafe ? 'crit' : 'ok'}
                  dot
                >
                  {st?.loading
                    ? 'Simulating...'
                    : st?.error
                      ? 'Unverified (API Error)'
                      : isUnsafe
                        ? 'Unsafe · Below 12.0 m'
                        : 'Safe · Optimal'}
                </StatusBadge>
                <span className="font-mono-num text-[11px] font-semibold text-[#788AA4]">
                  {st?.source === 'live'
                    ? 'Live API'
                    : st?.source === 'snapshot'
                      ? 'Snapshot'
                      : 'Optimal Baseline'}
                </span>
              </div>

              {/* Centered Radial Pressure Dial + < 24.09 > Stepper (Reference Image 5!) */}
              <div className="my-4 flex flex-col items-center">
                <RadialDialGauge
                  value={targetSp}
                  min={16.0}
                  max={rec.current_prv_setpoint_m}
                  decimals={2}
                  unit="m pressure"
                  label={isUnsafe ? 'Too Low' : `Optimal ${rec.recommended_prv_setpoint_m.toFixed(2)} m`}
                  tone={dialTone}
                  size={162}
                />

                {/* Tactile < 24.09 m > Stepper Pill */}
                <div className="mt-2 inline-flex items-center gap-3 rounded-full border border-[#DCE7F7] bg-[#F6FAFF] px-2 py-1">
                  <button
                    type="button"
                    onClick={() => handleSetpointChange(rec, targetSp - 0.5)}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#425470] shadow-xs transition-colors hover:bg-[#1479FF] hover:text-white"
                    title="Decrease 0.5 m"
                    aria-label={`Decrease ${rec.dma_id} setpoint by 0.5 meters`}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="min-w-[68px] text-center font-mono-num text-sm font-extrabold text-[#0F1B33]">
                    {targetSp.toFixed(2)} m
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSetpointChange(rec, targetSp + 0.5)}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#425470] shadow-xs transition-colors hover:bg-[#1479FF] hover:text-white"
                    title="Increase 0.5 m"
                    aria-label={`Increase ${rec.dma_id} setpoint by 0.5 meters`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Wide Cobalt Ruler Slider (Reference Image 1!) */}
              <div className="px-1">
                <PrecisionSlider
                  value={targetSp}
                  min={16.0}
                  max={rec.current_prv_setpoint_m}
                  step={0.01}
                  onValueChange={(v) => handleSetpointChange(rec, v)}
                  ariaLabel={`${rec.dma_id} target PRV setpoint in meters`}
                  tone={st?.error || isUnsafe ? 'crit' : 'water'}
                  ticks={[16, 20, 24, 28, Math.round(rec.current_prv_setpoint_m)]}
                />
              </div>

              {/* Error State OR Tail-Pressure Safety Meter */}
              {st?.error ? (
                <div
                  role="alert"
                  className="mt-4 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-3.5 text-xs text-[#9F1239]"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" />
                    <div className="min-w-0">
                      <div className="font-bold">Live simulation unavailable</div>
                      <p className="mt-0.5 break-words">{st.error}</p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => runSimulation(rec, targetSp)}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-bold text-[#E11D48] shadow-xs"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetZone(rec)}
                          className="rounded-full bg-white px-3 py-1 font-bold text-[#425470] shadow-xs"
                        >
                          Reset Optimal
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                sim && (
                  <>
                    <div className="mt-4 rounded-2xl border border-[#E6EEF8] bg-[#F7FAFF] p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#425470]">Projected Tail Tap</span>
                        <span
                          className={cn(
                            'font-mono-num font-extrabold',
                            isUnsafe ? 'text-[#E11D48]' : 'text-[#059669]'
                          )}
                        >
                          {sim.projected_min_tail_pressure_m.toFixed(2)} m (
                          {tailMargin !== null && tailMargin >= 0 ? '+' : ''}
                          {tailMargin?.toFixed(2)} m)
                        </span>
                      </div>
                      <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E3ECF7]">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            isUnsafe
                              ? 'bg-gradient-to-r from-[#FF4D6D] to-[#E11D48]'
                              : 'bg-gradient-to-r from-[#34D399] to-[#059669]'
                          )}
                          style={{ width: `${tailPct}%` }}
                        />
                        <div
                          className="absolute bottom-0 top-0 w-0.5 bg-[#0F1B33]"
                          style={{ left: `${floorPct}%` }}
                          title="12.0 m minimum safe floor"
                        />
                      </div>
                      <div className="mt-1 flex justify-between font-mono-num text-[10px] font-semibold text-[#788AA4]">
                        <span>0 m</span>
                        <span className="text-[#0F1B33]">12.0 m min floor</span>
                        <span>26 m</span>
                      </div>
                    </div>

                    {isUnsafe && (
                      <div
                        role="alert"
                        className="mt-3 flex items-start gap-2 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-3 text-xs font-semibold text-[#BE123C]"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Tail pressure falls below 12.0 m. Raise setpoint to at least{' '}
                          <strong className="font-mono-num">
                            {rec.recommended_prv_setpoint_m.toFixed(2)} m
                          </strong>
                          .
                        </span>
                      </div>
                    )}
                  </>
                )
              )}

              {/* Clean 3-Stat Savings Footer */}
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#EDF3FA] pt-3.5 text-center">
                <div className="rounded-xl bg-[#F5F9FF] py-2">
                  <div className="text-[10px] font-bold uppercase text-[#788AA4]">Leak Cut</div>
                  <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[#1479FF]">
                    {sim && !st.error ? `${sim.favad_leak_reduction_pct.toFixed(1)}%` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-[#E8FBF3]/70 py-2">
                  <div className="text-[10px] font-bold uppercase text-[#059669]">Daily</div>
                  <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[#059669]">
                    {sim && !st.error
                      ? `${Math.round(sim.estimated_water_saved_l_day).toLocaleString()} L`
                      : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F5F9FF] py-2">
                  <div className="text-[10px] font-bold uppercase text-[#788AA4]">Monthly</div>
                  <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[#0F1B33]">
                    {sim && !st.error
                      ? `${Math.round(sim.estimated_water_saved_m3_month).toLocaleString()} m³`
                      : '—'}
                  </div>
                </div>
              </div>
            </MotionCard>
            </div>
          )
        })}
      </div>

      {/* Dual Hydraulic Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-stretch">
        <div className="aqua-card flex flex-col justify-between p-5">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
            District Head Profile Comparison
          </h2>
          <p className="mb-3 text-xs text-[#647896]">
            Current PRV vs. target setpoint vs. projected tail tap pressure
          </p>
          <EChartBox option={headProfileOption} height={265} />
        </div>

        <div className="aqua-card p-5">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
            FAVAD Pressure–Leakage Response Curve
          </h2>
          <p className="mb-3 text-xs text-[#647896]">
            Expected leakage reduction (%) vs. inlet head reduction (ΔP) per district exponent N₁
          </p>
          <EChartBox option={favadCurveOption} height={265} />
        </div>
      </div>

      <TechnicalDetails
        title="FAVAD Hydraulic Constants & Baseline Losses"
        summary="Pressure-leakage power law Q_new / Q_curr = (P_new / P_curr)^N₁ per district"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {recs.map((r) => (
            <div key={r.dma_id} className="rounded-2xl border border-[#DCE7F7] bg-white p-3.5">
              <div className="flex items-center justify-between font-bold text-[#0F1B33]">
                <span>
                  {r.dma_id} · {r.dma_name}
                </span>
                <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              </div>
              <div className="mt-1.5 font-mono-num text-[11.5px] leading-relaxed text-[#526582]">
                <div>FAVAD N₁ = {r.favad_n1.toFixed(2)}</div>
                <div>
                  Baseline loss: {Math.round(r.baseline_est_leak_l_day).toLocaleString()} L/day
                </div>
                <div>
                  Head reduction: {r.current_prv_setpoint_m.toFixed(1)} m to{' '}
                  {r.recommended_prv_setpoint_m.toFixed(2)} m
                </div>
              </div>
            </div>
          ))}
        </div>
      </TechnicalDetails>
    </div>
  )
}
