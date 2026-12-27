import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import { AlertCircle, Info, RefreshCw, RotateCcw } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import {
  KpiTile,
  PrecisionSlider,
  StatusBadge,
  TechnicalDetails,
} from '../components/ui/Primitives'
import { computeFavadClientSide, simulatePrvSetpoint } from '../lib/api'
import { cn } from '../lib/cn'
import type { DemoBundle, PrvRecommendation, PrvSimulationResult } from '../types/pravah'

interface PressureControlViewProps {
  bundle: DemoBundle
  apiBaseUrl: string | null
}

interface ZoneSimState {
  loading: boolean
  source: 'precomputed' | 'live_api' | 'offline_snapshot'
  result: PrvSimulationResult | null
  error: string | null
}

function safetyBadgeMeta(state: ZoneSimState) {
  if (state.error || !state.result) {
    return { label: 'Unverified (API Error)', tone: 'crit' as const }
  }
  const s = state.result.safety_status
  if (s === 'UNSAFE_TAIL_PRESSURE_VIOLATION') {
    return { label: 'Unsafe · Below 12.0 m', tone: 'crit' as const }
  }
  if (s === 'SAFE_TIGHT_MARGIN') {
    return { label: 'Safe · Tight Margin', tone: 'warn' as const }
  }
  return { label: 'Safe · Optimal', tone: 'ok' as const }
}

export function PressureControlView({ bundle, apiBaseUrl }: PressureControlViewProps) {
  const recs = bundle.prv_recommendations

  const [setpoints, setSetpoints] = useState<Record<string, number>>(() =>
    Object.fromEntries(recs.map((r) => [r.dma_id, r.recommended_prv_setpoint_m]))
  )

  const [simStates, setSimStates] = useState<Record<string, ZoneSimState>>(() =>
    Object.fromEntries(
      recs.map((r) => [
        r.dma_id,
        {
          loading: false,
          source: 'precomputed',
          result: computeFavadClientSide(r, r.recommended_prv_setpoint_m, 12.0),
          error: null,
        },
      ])
    )
  )

  const timersRef = useRef<Record<string, number>>({})
  const controllersRef = useRef<Record<string, AbortController>>({})

  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach((t) => window.clearTimeout(t))
      Object.values(controllersRef.current).forEach((c) => c.abort())
    }
  }, [])

  const runSimulation = useCallback(
    (rec: PrvRecommendation, targetVal: number) => {
      const dmaId = rec.dma_id
      if (timersRef.current[dmaId]) {
        window.clearTimeout(timersRef.current[dmaId])
      }
      controllersRef.current[dmaId]?.abort()

      // Offline snapshot mode: evaluate immediately using verified analytical FAVAD formula
      if (apiBaseUrl === null) {
        setSimStates((prev) => ({
          ...prev,
          [dmaId]: {
            loading: false,
            source: 'offline_snapshot',
            result: computeFavadClientSide(rec, targetVal, 12.0),
            error: null,
          },
        }))
        return
      }

      // Live API mode: debounce 180ms and call POST /api/v1/prv-advisor/simulate
      setSimStates((prev) => ({
        ...prev,
        [dmaId]: { ...prev[dmaId], loading: true, error: null },
      }))

      timersRef.current[dmaId] = window.setTimeout(async () => {
        const controller = new AbortController()
        controllersRef.current[dmaId] = controller
        const outcome = await simulatePrvSetpoint(apiBaseUrl, rec, targetVal, 12.0, controller.signal)
        if (!outcome.ok && outcome.aborted) return

        if (outcome.ok) {
          setSimStates((prev) => ({
            ...prev,
            [dmaId]: {
              loading: false,
              source: outcome.source,
              result: outcome.result,
              error: null,
            },
          }))
        } else {
          // Never invent safety status when live simulation endpoint fails
          setSimStates((prev) => ({
            ...prev,
            [dmaId]: {
              loading: false,
              source: 'live_api',
              result: null,
              error: outcome.error,
            },
          }))
        }
      }, 180)
    },
    [apiBaseUrl]
  )

  const handleSetpointChange = (rec: PrvRecommendation, val: number) => {
    setSetpoints((prev) => ({ ...prev, [rec.dma_id]: val }))
    runSimulation(rec, val)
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

  const chartOption: echarts.EChartsOption = useMemo(() => {
    const labels = recs.map((r) => r.dma_id)
    const currVals = recs.map((r) => r.current_prv_setpoint_m)
    const targetVals = recs.map((r) => setpoints[r.dma_id] ?? r.recommended_prv_setpoint_m)
    const tailVals = recs.map((r) => {
      const st = simStates[r.dma_id]
      if (!st?.result) return null
      return st.result.projected_min_tail_pressure_m
    })

    return {
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        textStyle: { color: '#0B1F3A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: '#475569', fontSize: 12, fontWeight: 500 },
      },
      grid: { top: 44, left: 46, right: 16, bottom: 28 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: '#334155', fontSize: 12, fontWeight: 600 },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
      },
      yAxis: {
        type: 'value',
        max: 38,
        axisLabel: {
          color: '#64748B',
          formatter: '{value} m',
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      series: [
        {
          name: 'Current PRV',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#94A3B8', borderRadius: [5, 5, 0, 0] },
          data: currVals,
        },
        {
          name: 'Target PRV',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#0369A1', borderRadius: [5, 5, 0, 0] },
          data: targetVals,
        },
        {
          name: 'Projected Tail Head',
          type: 'bar',
          barMaxWidth: 28,
          // Explicit series color ensures legend swatch is emerald green (not ECharts default purple)
          itemStyle: { color: '#059669', borderRadius: [5, 5, 0, 0] },
          data: tailVals.map((v) =>
            v === null
              ? null
              : {
                  value: v,
                  itemStyle: {
                    color: v < 12 ? '#DC2626' : '#059669',
                    borderRadius: [5, 5, 0, 0],
                  },
                }
          ),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#DC2626', type: 'dashed', width: 1.5 },
            label: {
              formatter: '12.0 m min floor',
              position: 'insideEndTop',
              color: '#B91C1C',
              fontSize: 11,
              fontWeight: 600,
            },
            data: [{ yAxis: 12 }],
          },
        },
      ],
    }
  }, [recs, setpoints, simStates])

  return (
    <div className="space-y-5">
      {/* Advisory Boundary Disclaimer + Mode Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-4 py-2.5 text-xs text-[#075985]">
        <span className="inline-flex items-center gap-2 font-medium">
          <Info className="h-4 w-4 shrink-0 text-[#0369A1]" />
          Advisory FAVAD hydraulic simulation only — does not actuate or control physical utility valves.
        </span>
        <span className="font-mono-num font-semibold">
          {apiBaseUrl !== null
            ? 'POST /api/v1/prv-advisor/simulate (debounced)'
            : 'Offline Snapshot · Analytical FAVAD Formula'}
        </span>
      </div>

      {/* Compact Summary KPIs */}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiTile
          label="Verified Safe Savings"
          value={Math.round(totalSavedLDay).toLocaleString()}
          unit="L/day"
          context={`${verifiedSafeList.length} of ${recs.length} DMAs meeting ≥ 12.0 m`}
          tone="ok"
        />
        <KpiTile
          label="Projected Monthly Recovery"
          value={Math.round(totalSavedM3Mo).toLocaleString()}
          unit="m³/mo"
          context="30-day FAVAD scaling estimate"
          tone="info"
        />
        <KpiTile
          label="Service Pressure Floor"
          value="12.0"
          unit="m"
          context="Minimum allowable tail-end head"
        />
        <KpiTile
          label="Safety Violations / Errors"
          value={String(unsafeCount + errorCount)}
          context={
            errorCount > 0
              ? `${errorCount} API failure · ${unsafeCount} floor violation`
              : unsafeCount > 0
                ? `${unsafeCount} zone below 12.0 m floor`
                : 'All districts within safe envelope'
          }
          tone={unsafeCount + errorCount > 0 ? 'crit' : 'ok'}
        />
      </div>

      {/* 3 District PRV Control Cards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {recs.map((rec) => {
          const targetSp = setpoints[rec.dma_id] ?? rec.recommended_prv_setpoint_m
          const st = simStates[rec.dma_id]
          const sim = st?.result
          const badge = safetyBadgeMeta(st)
          const isUnsafe = Boolean(sim && !sim.constraint_satisfied)
          const floorPct = (12 / 26) * 100
          const tailPct = sim
            ? Math.max(0, Math.min(100, (sim.projected_min_tail_pressure_m / 26) * 100))
            : 0

          return (
            <div
              key={rec.dma_id}
              className={cn(
                'panel flex min-w-0 flex-col justify-between p-5',
                (isUnsafe || st.error) && 'border-[#FECACA]'
              )}
            >
              <div>
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-bold text-[#0B1F3A]">
                      {rec.dma_id} · {rec.dma_name}
                    </h2>
                    <div className="mt-0.5 font-mono-num text-xs text-[#64748B]">
                      {rec.prv_id} · Tail {rec.critical_tail_node} · N₁={rec.favad_n1.toFixed(2)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResetZone(rec)}
                    title="Reset to precomputed optimal setpoint"
                    aria-label={`Reset ${rec.dma_id} setpoint`}
                    className="rounded-md border border-[#E2E8F0] p-1.5 text-[#64748B] transition-colors hover:bg-[#F8FAFC] hover:text-[#0B1F3A]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Status Row */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge tone={badge.tone} dot>
                    {badge.label}
                  </StatusBadge>
                  <span className="font-mono-num text-[11px] text-[#64748B]">
                    {st.loading
                      ? 'Simulating…'
                      : st.source === 'live_api'
                        ? 'Live API'
                        : st.source === 'offline_snapshot'
                          ? 'Offline Formula'
                          : 'Precomputed Optimal'}
                  </span>
                </div>

                {/* Setpoint Readout + Slider */}
                <div className="mt-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-[#64748B]">Target PRV Setpoint</span>
                    <span className="font-mono-num text-xl font-bold text-[#0B1F3A]">
                      {targetSp.toFixed(2)} <span className="text-xs font-normal text-[#64748B]">m</span>
                    </span>
                  </div>

                  <div className="mt-2">
                    <PrecisionSlider
                      value={targetSp}
                      min={16.0}
                      max={rec.current_prv_setpoint_m}
                      step={0.01}
                      onValueChange={(v) => handleSetpointChange(rec, v)}
                      ariaLabel={`${rec.dma_id} target PRV setpoint in meters`}
                      tone={st.error || isUnsafe ? 'crit' : 'water'}
                    />
                  </div>

                  <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#64748B]">
                    <span>16.0 m</span>
                    <span>Opt {rec.recommended_prv_setpoint_m.toFixed(2)} m</span>
                    <span>Curr {rec.current_prv_setpoint_m.toFixed(1)} m</span>
                  </div>
                </div>

                {/* API Error State (never invents safety result) */}
                {st.error ? (
                  <div
                    role="alert"
                    className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                      <div className="min-w-0">
                        <div className="font-semibold">Live simulation failed</div>
                        <p className="mt-0.5 break-words text-[#B91C1C]">{st.error}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => runSimulation(rec, targetSp)}
                            className="inline-flex items-center gap-1 rounded border border-[#FCA5A5] bg-white px-2 py-0.5 font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Retry
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetZone(rec)}
                            className="rounded border border-[#CBD5E1] bg-white px-2 py-0.5 font-semibold text-[#334155] hover:bg-[#F8FAFC]"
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
                      {/* Horizontal Tail-Head Safety Bar (crisp at all widths, zero text clipping) */}
                      <div className="mt-4">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#475569]">Projected Tail Head</span>
                          <span
                            className={cn(
                              'font-mono-num font-bold',
                              isUnsafe
                                ? 'text-[#B91C1C]'
                                : sim.safety_status === 'SAFE_TIGHT_MARGIN'
                                  ? 'text-[#B45309]'
                                  : 'text-[#047857]'
                            )}
                          >
                            {sim.projected_min_tail_pressure_m.toFixed(2)} m
                          </span>
                        </div>

                        <div className="relative mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className="absolute bottom-0 left-0 top-0 bg-[#FEE2E2]"
                            style={{ width: `${floorPct}%` }}
                          />
                          <div
                            className={cn(
                              'relative h-full rounded-full transition-all',
                              isUnsafe
                                ? 'bg-[#DC2626]'
                                : sim.safety_status === 'SAFE_TIGHT_MARGIN'
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#059669]'
                            )}
                            style={{ width: `${tailPct}%` }}
                          />
                          <div
                            className="absolute bottom-0 top-0 w-0.5 bg-[#0B1F3A]"
                            style={{ left: `${floorPct}%` }}
                            title="12.0 m minimum service floor"
                          />
                        </div>

                        <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#64748B]">
                          <span>0 m</span>
                          <span>12.0 m floor</span>
                          <span>26 m</span>
                        </div>
                      </div>

                      {sim.warning && (
                        <div
                          className={cn(
                            'mt-3 rounded-lg border px-3 py-2 text-xs font-medium',
                            isUnsafe
                              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                              : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                          )}
                        >
                          {sim.warning}
                        </div>
                      )}
                    </>
                  )
                )}
              </div>

              {/* Footer Metrics */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[#E2E8F0] pt-3.5">
                <div className="panel-subtle px-3 py-2">
                  <div className="text-[11px] text-[#64748B]">FAVAD Leak Cut</div>
                  <div className="mt-0.5 font-mono-num text-base font-bold text-[#0369A1]">
                    {sim ? `${sim.favad_leak_reduction_pct.toFixed(1)}%` : '—'}
                  </div>
                </div>
                <div className="panel-subtle px-3 py-2 text-right">
                  <div className="text-[11px] text-[#64748B]">Projected Savings</div>
                  <div
                    className={cn(
                      'mt-0.5 font-mono-num text-base font-bold',
                      !sim || isUnsafe ? 'text-[#64748B]' : 'text-[#047857]'
                    )}
                  >
                    {sim ? `${Math.round(sim.estimated_water_saved_l_day).toLocaleString()} L/d` : '—'}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* District Head Profile Chart */}
      <div className="panel min-w-0 p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0B1F3A]">District Head Profile Comparison</h2>
          <span className="font-mono-num text-xs text-[#64748B]">
            Inlet PRV setpoint vs. critical tail head (m)
          </span>
        </div>
        <EChartBox option={chartOption} height={270} />
      </div>

      <TechnicalDetails
        title="FAVAD Model Parameters"
        subtitle="Pressure-leakage power law (Q ∝ P^N₁) and baseline zone losses"
      >
        <p className="text-xs text-[#475569]">
          FAVAD scaling:{' '}
          <code className="font-mono-num font-semibold text-[#0B1F3A]">
            Q_new / Q_curr = (P_new / P_curr)^N₁
          </code>
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left font-mono-num text-xs">
            <thead className="border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="py-2 pr-4">DMA</th>
                <th className="py-2 pr-4">PRV Asset</th>
                <th className="py-2 pr-4">Critical Tail</th>
                <th className="py-2 pr-4">N₁</th>
                <th className="py-2 text-right">Baseline Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-[#0B1F3A]">
              {recs.map((r) => (
                <tr key={r.dma_id}>
                  <td className="py-2 pr-4 font-semibold">{r.dma_id}</td>
                  <td className="py-2 pr-4">{r.prv_id}</td>
                  <td className="py-2 pr-4">{r.critical_tail_node}</td>
                  <td className="py-2 pr-4">{r.favad_n1.toFixed(2)}</td>
                  <td className="py-2 text-right">
                    {Math.round(r.baseline_est_leak_l_day).toLocaleString()} L/d
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </TechnicalDetails>
    </div>
  )
}
