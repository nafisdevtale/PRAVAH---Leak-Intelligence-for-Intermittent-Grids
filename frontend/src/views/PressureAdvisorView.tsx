import { useEffect, useMemo, useState } from 'react'
import type * as echarts from 'echarts'
import { AlertTriangle, CheckCircle2, Gauge, RotateCcw, ShieldAlert } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { RadixSlider, TermHint } from '../components/ui/Primitives'
import { computeFavadClientSide, simulatePrvSetpoint } from '../lib/api'
import type { DemoBundle, PrvSimulationResult } from '../types/pravah'

interface PressureAdvisorViewProps {
  bundle: DemoBundle
  apiBaseUrl: string | null
}

export function PressureAdvisorView({ bundle, apiBaseUrl }: PressureAdvisorViewProps) {
  const recs = bundle.prv_recommendations

  const [setpoints, setSetpoints] = useState<Record<string, number>>(() =>
    Object.fromEntries(recs.map((r) => [r.dma_id, r.recommended_prv_setpoint_m]))
  )
  const [sims, setSims] = useState<Record<string, PrvSimulationResult>>(() =>
    Object.fromEntries(
      recs.map((r) => [r.dma_id, computeFavadClientSide(r, r.recommended_prv_setpoint_m, 12.0)])
    )
  )

  // Debounced live FastAPI verification when connected (including same-origin "" on Vercel)
  useEffect(() => {
    if (apiBaseUrl === null) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      for (const rec of recs) {
        const target = setpoints[rec.dma_id] ?? rec.recommended_prv_setpoint_m
        simulatePrvSetpoint(apiBaseUrl, rec, target, 12.0).then((res) => {
          if (!cancelled) {
            setSims((prev) => ({ ...prev, [rec.dma_id]: res }))
          }
        })
      }
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [apiBaseUrl, recs, setpoints])

  const handleSliderChange = (dmaId: string, nextVal: number) => {
    setSetpoints((prev) => ({ ...prev, [dmaId]: nextVal }))
    const rec = recs.find((r) => r.dma_id === dmaId)
    if (!rec) return
    setSims((prev) => ({
      ...prev,
      [dmaId]: computeFavadClientSide(rec, nextVal, 12.0),
    }))
  }

  const totalSavedLDay = Object.values(sims).reduce(
    (sum, s) => sum + (s.constraint_satisfied ? Math.max(0, s.estimated_water_saved_l_day) : 0),
    0
  )
  const totalSavedM3Mo = Object.values(sims).reduce(
    (sum, s) => sum + (s.constraint_satisfied ? Math.max(0, s.estimated_water_saved_m3_month) : 0),
    0
  )
  const anyUnsafe = Object.values(sims).some((s) => !s.constraint_satisfied)

  const headProfileOption: echarts.EChartsOption = useMemo(() => {
    const dmaLabels = recs.map((r) => `${r.dma_id} · ${r.dma_name}`)
    const currVals = recs.map((r) => r.current_prv_setpoint_m)
    const targetVals = recs.map(
      (r) => (sims[r.dma_id] ?? computeFavadClientSide(r, r.recommended_prv_setpoint_m)).target_prv_setpoint_m
    )
    const tailVals = recs.map(
      (r) =>
        (sims[r.dma_id] ?? computeFavadClientSide(r, r.recommended_prv_setpoint_m))
          .projected_min_tail_pressure_m
    )

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#101522',
        borderColor: 'rgba(255,255,255,0.14)',
        textStyle: { color: '#F8FAFC', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: '#A3B1C6', fontSize: 12 },
      },
      grid: { top: 44, left: 48, right: 24, bottom: 32 },
      xAxis: {
        type: 'category',
        data: dmaLabels,
        axisLabel: { color: '#CBD5E1', fontSize: 12 },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
      },
      yAxis: {
        type: 'value',
        max: 38,
        axisLabel: { color: '#A3B1C6', formatter: '{value} m', fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
      },
      series: [
        {
          name: 'Current PRV (m)',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#475569', borderRadius: [5, 5, 0, 0] },
          data: currVals,
        },
        {
          name: 'Target PRV (m)',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#22D3EE', borderRadius: [5, 5, 0, 0] },
          data: targetVals,
        },
        {
          name: 'Projected Min Tail Pressure (m)',
          type: 'bar',
          barMaxWidth: 28,
          data: tailVals.map((v) => ({
            value: v,
            itemStyle: {
              color: v < 12 ? '#F43F5E' : v < 13.5 ? '#FBBF24' : '#34D399',
              borderRadius: [5, 5, 0, 0],
            },
          })),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#F43F5E', type: 'dashed', width: 1.8 },
            label: {
              formatter: '12.0 m Safe Tail Floor',
              position: 'insideEndTop',
              color: '#F43F5E',
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: 11,
            },
            data: [{ yAxis: 12 }],
          },
        },
      ],
    }
  }, [recs, sims])

  return (
    <div className="space-y-6">
      {/* FAVAD Summary Header */}
      <div
        className={`flex flex-col gap-4 rounded-2xl border p-5 lg:flex-row lg:items-center lg:justify-between ${
          anyUnsafe
            ? 'border-[#F43F5E]/60 bg-[#F43F5E]/10'
            : 'border-white/8 bg-[#101522]'
        }`}
      >
        <div className="flex items-start gap-3">
          <Gauge className="mt-0.5 h-5 w-5 shrink-0 text-[#22D3EE]" />
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Safe <TermHint term="PRV" /> Tuning via <TermHint term="FAVAD" /> Physics
            </h2>
            <p className="mt-1 text-[13px] text-[#A3B1C6]">
              Tune each zone’s inlet pressure valve with 0.01 m precision. Lowering excess head cuts
              leakage immediately while PRAVAH guards the{' '}
              <strong className="font-mono-num text-[#F8FAFC]">≥ 12.0 m</strong> tail-end service
              standard.
            </p>
          </div>
        </div>

        <div className="shrink-0 rounded-xl border border-[#34D399]/35 bg-[#090C12] px-4 py-3 text-right">
          <div className="text-xs font-medium uppercase tracking-wider text-[#A3B1C6]">
            Combined Safe Savings
          </div>
          <div className="mt-1 font-mono-num text-xl font-bold text-[#34D399]">
            {Math.round(totalSavedLDay).toLocaleString()} L/day ·{' '}
            {Math.round(totalSavedM3Mo).toLocaleString()} m³/mo
          </div>
        </div>
      </div>

      {/* 3 Spacious Interactive DMA Cards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {recs.map((rec) => {
          const targetSp = setpoints[rec.dma_id] ?? rec.recommended_prv_setpoint_m
          const sim = sims[rec.dma_id] ?? computeFavadClientSide(rec, targetSp, 12.0)
          const isUnsafe = !sim.constraint_satisfied
          const isTight = sim.safety_status === 'SAFE_TIGHT_MARGIN'

          // Visual pressure-margin bar positions on 0..36 m scale
          const maxScale = 36
          const floorPct = (12 / maxScale) * 100
          const tailPct = Math.max(0, Math.min(100, (sim.projected_min_tail_pressure_m / maxScale) * 100))
          const targetPct = Math.max(0, Math.min(100, (sim.target_prv_setpoint_m / maxScale) * 100))
          const currPct = Math.max(0, Math.min(100, (rec.current_prv_setpoint_m / maxScale) * 100))

          return (
            <div
              key={rec.dma_id}
              className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                isUnsafe
                  ? 'border-[#F43F5E]/70 bg-[#F43F5E]/10'
                  : isTight
                    ? 'border-[#FBBF24]/55 bg-[#101522]'
                    : 'border-white/8 bg-[#101522]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-base font-bold text-[#F8FAFC]">
                        {rec.dma_id}
                      </span>
                      <span className="rounded-md border border-white/10 bg-[#090C12] px-2 py-0.5 font-mono-num text-xs text-[#22D3EE]">
                        N₁ = {rec.favad_n1.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[13px] text-[#A3B1C6]">
                      {rec.dma_name} · Tail Node {rec.critical_tail_node}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSliderChange(rec.dma_id, rec.recommended_prv_setpoint_m)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#090C12] px-2.5 py-1.5 text-xs font-medium text-[#A3B1C6] transition hover:border-[#22D3EE]/50 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Optimal
                  </button>
                </div>

                {/* Radix 0.01 m Precision Slider */}
                <div className="mt-5 rounded-xl border border-white/8 bg-[#090C12] p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[13px] text-[#A3B1C6]">Target PRV Setpoint</span>
                    <div className="font-mono-num">
                      <span className="text-2xl font-bold text-[#22D3EE]">
                        {targetSp.toFixed(2)} m
                      </span>
                      <span className="ml-2 text-xs text-[#A3B1C6]">
                        / {rec.current_prv_setpoint_m.toFixed(1)} m
                      </span>
                    </div>
                  </div>

                  <div className="mt-3">
                    <RadixSlider
                      value={targetSp}
                      min={16.0}
                      max={rec.current_prv_setpoint_m}
                      step={0.01}
                      onValueChange={(v) => handleSliderChange(rec.dma_id, v)}
                      ariaLabel={`${rec.dma_id} PRV setpoint slider`}
                      accent={isUnsafe ? 'rose' : isTight ? 'amber' : 'cyan'}
                    />
                  </div>

                  <div className="mt-1 flex justify-between font-mono-num text-xs text-[#64748B]">
                    <span>16.00 m</span>
                    <span className="text-[#34D399]">
                      Optimal {rec.recommended_prv_setpoint_m.toFixed(2)} m
                    </span>
                    <span>{rec.current_prv_setpoint_m.toFixed(1)} m</span>
                  </div>
                </div>

                {/* Visual Pressure-Margin Gauge Bar (0..36 m) */}
                <div className="mt-5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-[#A3B1C6]">Pressure Margin Gauge (0–36 m)</span>
                    <span
                      className={`font-mono-num font-bold ${
                        isUnsafe ? 'text-[#F43F5E]' : isTight ? 'text-[#FBBF24]' : 'text-[#34D399]'
                      }`}
                    >
                      Tail {sim.projected_min_tail_pressure_m.toFixed(2)} m
                    </span>
                  </div>

                  <div className="relative mt-2.5 h-3.5 w-full overflow-hidden rounded-full bg-[#090C12] ring-1 ring-white/10">
                    {/* Danger zone 0..12 m */}
                    <div
                      className="absolute bottom-0 left-0 top-0 bg-[#F43F5E]/20"
                      style={{ width: `${floorPct}%` }}
                    />
                    {/* Current inlet range marker */}
                    <div
                      className="absolute bottom-0 top-0 bg-white/10"
                      style={{ left: `${targetPct}%`, width: `${Math.max(0, currPct - targetPct)}%` }}
                    />
                    {/* Active safe headloss span from tail to target inlet */}
                    <div
                      className={`absolute bottom-0 top-0 rounded-full transition-all ${
                        isUnsafe ? 'bg-[#F43F5E]/75' : isTight ? 'bg-[#FBBF24]/75' : 'bg-[#22D3EE]/70'
                      }`}
                      style={{
                        left: `${Math.min(tailPct, targetPct)}%`,
                        width: `${Math.max(2, targetPct - tailPct)}%`,
                      }}
                    />
                    {/* 12.0 m service floor marker */}
                    <div
                      className="absolute bottom-0 top-0 w-0.5 bg-[#F43F5E]"
                      style={{ left: `${floorPct}%` }}
                    />
                    {/* Projected tail marker dot */}
                    <div
                      className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#090C12] ${
                        isUnsafe ? 'bg-[#F43F5E]' : isTight ? 'bg-[#FBBF24]' : 'bg-[#34D399]'
                      }`}
                      style={{ left: `${tailPct}%` }}
                    />
                  </div>

                  <div className="mt-1.5 flex justify-between font-mono-num text-xs text-[#A3B1C6]">
                    <span className="text-[#F43F5E]">12m Floor</span>
                    <span>Tail {sim.projected_min_tail_pressure_m.toFixed(1)}m</span>
                    <span className="text-[#22D3EE]">PRV {sim.target_prv_setpoint_m.toFixed(1)}m</span>
                  </div>
                </div>

                {/* Live Safety Callout */}
                <div
                  className={`mt-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] ${
                    isUnsafe
                      ? 'border-[#F43F5E]/65 bg-[#F43F5E]/15 text-rose-100'
                      : isTight
                        ? 'border-[#FBBF24]/50 bg-[#FBBF24]/12 text-amber-100'
                        : 'border-[#34D399]/35 bg-[#34D399]/10 text-emerald-100'
                  }`}
                >
                  {isUnsafe ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F43F5E]" />
                  ) : isTight ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#34D399]" />
                  )}
                  <div>
                    {isUnsafe ? (
                      <>
                        <div className="font-semibold text-[#F43F5E]">
                          UNSAFE — TAIL STARVATION RISK
                        </div>
                        <p className="mt-0.5 text-xs text-rose-100/90">{sim.warning}</p>
                      </>
                    ) : (
                      <span>
                        {sim.warning ??
                          `Safe -${sim.pressure_reduction_m.toFixed(2)} m cut preserving ≥ 2.0 m buffer above 12 m.`}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* FAVAD Output Row */}
              <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/8 pt-4 text-center">
                <div>
                  <div className="text-xs text-[#A3B1C6]">Leak Cut</div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-[#22D3EE]">
                    {sim.favad_leak_reduction_pct.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#A3B1C6]">Saved / Day</div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-[#F8FAFC]">
                    {Math.round(sim.estimated_water_saved_l_day).toLocaleString()} L
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#A3B1C6]">Saved / Mo</div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-[#34D399]">
                    {Math.round(sim.estimated_water_saved_m3_month).toLocaleString()} m³
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Combined ECharts Head-Profile Comparison */}
      <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
        <h3 className="text-base font-semibold text-[#F8FAFC]">
          DMA Head-Profile Comparison vs. 12.0 m Safe Tail Floor
        </h3>
        <p className="mb-3 mt-1 text-[13px] text-[#A3B1C6]">
          Updates live as you move any zone PRV slider above.
        </p>
        <EChartBox option={headProfileOption} height={290} />
      </div>
    </div>
  )
}
