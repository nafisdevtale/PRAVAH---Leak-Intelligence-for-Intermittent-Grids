import { useEffect, useMemo, useState } from 'react'
import * as echarts from 'echarts'
import { motion } from 'framer-motion'
import { Droplets, RotateCcw } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import {
  AnimatedNumber,
  DaylightSlider,
  StatusBadge,
  TechnicalDetails,
} from '../components/ui/Primitives'
import { computeFavadClientSide, simulatePrvSetpoint } from '../lib/api'
import { cn } from '../lib/cn'
import type { DemoBundle, PrvSimulationResult } from '../types/pravah'

interface PressureControlViewProps {
  bundle: DemoBundle
  apiBaseUrl: string | null
}

function buildPressureArcOption(tailPressureM: number, isUnsafe: boolean): echarts.EChartsOption {
  const safeStart = isUnsafe ? '#E11D48' : '#059669'
  const safeEnd = isUnsafe ? '#FB7185' : '#0EA5E9'

  return {
    animationDuration: 320,
    series: [
      {
        type: 'gauge',
        startAngle: 205,
        endAngle: -25,
        min: 0,
        max: 26,
        radius: '96%',
        center: ['50%', '64%'],
        progress: {
          show: true,
          width: 12,
          roundCap: true,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: safeStart },
              { offset: 1, color: safeEnd },
            ]),
          },
        },
        pointer: { show: false },
        axisLine: {
          roundCap: true,
          lineStyle: {
            width: 12,
            color: [
              [12 / 26, 'rgba(225, 29, 72, 0.14)'],
              [1, '#E8EEF5'],
            ],
          },
        },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        title: {
          offsetCenter: [0, '26%'],
          fontSize: 12,
          fontWeight: 600,
          color: isUnsafe ? '#BE123C' : '#64748B',
        },
        detail: {
          offsetCenter: [0, '-6%'],
          fontSize: 22,
          fontWeight: 700,
          fontFamily: 'JetBrains Mono, monospace',
          color: isUnsafe ? '#E11D48' : '#0C2340',
          formatter: (v: number) => `${v.toFixed(2)} m`,
        },
        data: [
          {
            value: Number(Math.max(0, Math.min(26, tailPressureM)).toFixed(2)),
            name: 'Tail Tap (min 12.0 m)',
          },
        ],
      },
    ],
  }
}

export function PressureControlView({ bundle, apiBaseUrl }: PressureControlViewProps) {
  const recs = bundle.prv_recommendations

  const [setpoints, setSetpoints] = useState<Record<string, number>>(() =>
    Object.fromEntries(recs.map((r) => [r.dma_id, r.recommended_prv_setpoint_m]))
  )
  const [sims, setSims] = useState<Record<string, PrvSimulationResult>>(() =>
    Object.fromEntries(
      recs.map((r) => [r.dma_id, computeFavadClientSide(r, r.recommended_prv_setpoint_m, 12.0)])
    )
  )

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

  const handleChange = (dmaId: string, val: number) => {
    setSetpoints((prev) => ({ ...prev, [dmaId]: val }))
    const rec = recs.find((r) => r.dma_id === dmaId)
    if (!rec) return
    setSims((prev) => ({
      ...prev,
      [dmaId]: computeFavadClientSide(rec, val, 12.0),
    }))
  }

  const totalSavedLDay = Object.values(sims).reduce(
    (s, item) => s + (item.constraint_satisfied ? Math.max(0, item.estimated_water_saved_l_day) : 0),
    0
  )
  const totalSavedM3Mo = Object.values(sims).reduce(
    (s, item) =>
      s + (item.constraint_satisfied ? Math.max(0, item.estimated_water_saved_m3_month) : 0),
    0
  )

  const chartOption: echarts.EChartsOption = useMemo(() => {
    const labels = recs.map((r) => `${r.dma_id} · ${r.dma_name}`)
    const currVals = recs.map((r) => r.current_prv_setpoint_m)
    const targetVals = recs.map(
      (r) =>
        (sims[r.dma_id] ?? computeFavadClientSide(r, r.recommended_prv_setpoint_m))
          .target_prv_setpoint_m
    )
    const tailVals = recs.map(
      (r) =>
        (sims[r.dma_id] ?? computeFavadClientSide(r, r.recommended_prv_setpoint_m))
          .projected_min_tail_pressure_m
    )

    return {
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8F0',
        textStyle: { color: '#0F172A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: '#475569', fontSize: 12, fontWeight: 600 },
      },
      grid: { top: 44, left: 48, right: 20, bottom: 28 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: '#475569', fontSize: 12, fontWeight: 600 },
        axisLine: { lineStyle: { color: '#E2E8F0' } },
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
          itemStyle: { color: '#CBD5E1', borderRadius: [8, 8, 0, 0] },
          data: currVals,
        },
        {
          name: 'Target PRV',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#0EA5E9' },
              { offset: 1, color: '#0369A1' },
            ]),
            borderRadius: [8, 8, 0, 0],
          },
          data: targetVals,
        },
        {
          name: 'Projected Tail Tap',
          type: 'bar',
          barMaxWidth: 28,
          data: tailVals.map((v) => ({
            value: v,
            itemStyle: {
              color:
                v < 12
                  ? new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: '#FB7185' },
                      { offset: 1, color: '#E11D48' },
                    ])
                  : new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: '#10B981' },
                      { offset: 1, color: '#059669' },
                    ]),
              borderRadius: [8, 8, 0, 0],
            },
          })),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#E11D48', type: 'dashed', width: 1.5 },
            label: {
              formatter: '12.0 m min floor',
              position: 'insideEndTop',
              color: '#BE123C',
              fontSize: 11,
              fontWeight: 600,
            },
            data: [{ yAxis: 12 }],
          },
        },
      ],
    }
  }, [recs, sims])

  return (
    <div className="space-y-6">
      {/* Emerald-Ocean Combined Savings Banner */}
      <div className="emerald-ocean-banner relative overflow-hidden rounded-2xl px-6 py-5 text-white">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
          viewBox="0 0 1200 180"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 135 Q300 72 620 122 T1200 92 V180 H0 Z" fill="#FFFFFF" fillOpacity="0.28" />
        </svg>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/12 backdrop-blur-sm">
              <Droplets className="h-5 w-5 text-emerald-200" />
            </span>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
                Combined Safe FAVAD Pressure Savings
              </div>
              <div className="text-sm text-white/90">
                Projected daily and monthly water recovery while keeping tail taps ≥ 12.0 m.
              </div>
            </div>
          </div>

          <div className="flex items-baseline gap-3.5">
            <div className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              <AnimatedNumber value={totalSavedLDay} locale />{' '}
              <span className="text-sm font-medium text-emerald-100">L/day</span>
            </div>
            <span className="rounded-full border border-white/20 bg-white/15 px-3.5 py-1 text-sm font-bold backdrop-blur-sm">
              <AnimatedNumber value={totalSavedM3Mo} locale suffix=" m³/mo" />
            </span>
          </div>
        </div>
      </div>

      {/* 3 Balanced Zone Cards with Circular Arc Pressure Gauges */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {recs.map((rec, i) => {
          const targetSp = setpoints[rec.dma_id] ?? rec.recommended_prv_setpoint_m
          const sim = sims[rec.dma_id] ?? computeFavadClientSide(rec, targetSp, 12.0)
          const isUnsafe = !sim.constraint_satisfied
          const isOptimal = Math.abs(targetSp - rec.recommended_prv_setpoint_m) < 0.02

          return (
            <motion.div
              key={rec.dma_id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05, duration: 0.3 }}
              className={cn(
                'bento-card bento-card-interactive flex flex-col justify-between p-6',
                isUnsafe && 'ring-2 ring-rose-500/60'
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-bold text-[#0C2340]">
                      {rec.dma_id} · {rec.dma_name}
                    </h2>
                    <StatusBadge
                      tone={isUnsafe ? 'alert' : isOptimal ? 'healthy' : 'info'}
                      dot
                    >
                      {isUnsafe ? 'Unsafe' : isOptimal ? 'Optimal' : 'Safe'}
                    </StatusBadge>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleChange(rec.dma_id, rec.recommended_prv_setpoint_m)}
                    title="Reset to recommended"
                    className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#0C2340]"
                    aria-label={`Reset ${rec.dma_id}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* ECharts Circular Arc Pressure Gauge */}
                <div className="mx-auto mt-2 max-w-[232px]">
                  <EChartBox
                    option={buildPressureArcOption(sim.projected_min_tail_pressure_m, isUnsafe)}
                    height={148}
                  />
                </div>

                {/* Exact 0.01 m Radix Slider */}
                <div className="mt-2">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <span className="text-xs font-medium text-slate-500">PRV Setpoint </span>
                      <span className="font-mono-num text-xl font-bold text-[#0C2340]">
                        {targetSp.toFixed(2)} m
                      </span>
                    </div>
                    <span className="font-mono-num text-xs text-slate-500">
                      Opt {rec.recommended_prv_setpoint_m.toFixed(2)} m
                    </span>
                  </div>

                  <div className="mt-2.5">
                    <DaylightSlider
                      value={targetSp}
                      min={16.0}
                      max={rec.current_prv_setpoint_m}
                      step={0.01}
                      onValueChange={(v) => handleChange(rec.dma_id, v)}
                      ariaLabel={`${rec.dma_id} PRV setpoint`}
                      tone={isUnsafe ? 'alert' : 'water'}
                    />
                  </div>
                  <div className="mt-1 flex justify-between font-mono-num text-xs text-slate-400">
                    <span>16.0 m</span>
                    <span>Max {rec.current_prv_setpoint_m.toFixed(1)} m</span>
                  </div>
                </div>

                {isUnsafe && (
                  <div className="mt-3 rounded-xl bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-500/20">
                    Unsafe setpoint — tail taps drop below the 12.0 m minimum service pressure.
                  </div>
                )}
              </div>

              {/* Bottom Stats */}
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div className="text-xs font-medium text-slate-500">Leak Cut</div>
                  <div className="mt-0.5 text-lg font-bold text-[#0369A1]">
                    <AnimatedNumber value={sim.favad_leak_reduction_pct} suffix="%" />
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-500/8 px-3.5 py-2.5 text-right">
                  <div className="text-xs font-medium text-emerald-800">Water Saved</div>
                  <div className="mt-0.5 text-lg font-bold text-emerald-700">
                    <AnimatedNumber value={sim.estimated_water_saved_l_day} locale suffix=" L/d" />
                  </div>
                </div>
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* Rounded-Bar Head Profile Chart */}
      <div className="bento-card p-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold text-[#0C2340]">District Head Profile Comparison</h2>
          <span className="font-mono-num text-xs text-slate-500">
            Current PRV vs. Target PRV vs. Tail Tap Head
          </span>
        </div>
        <EChartBox option={chartOption} height={290} />
      </div>

      {/* Collapsed FAVAD Technical Details */}
      <TechnicalDetails
        title="Technical details"
        subtitle="FAVAD pressure-leakage law (Q ∝ P^N₁) and zone exponents"
      >
        <p className="text-xs text-slate-600">
          FAVAD scaling:{' '}
          <code className="font-mono-num font-semibold text-slate-900">
            Q_new / Q_curr = (P_new / P_curr)^N₁
          </code>
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left font-mono-num text-xs">
            <thead className="border-b border-slate-100 text-slate-500">
              <tr>
                <th className="py-2 pr-4">Zone</th>
                <th className="py-2 pr-4">PRV</th>
                <th className="py-2 pr-4">Tail Node</th>
                <th className="py-2 pr-4">N₁</th>
                <th className="py-2 text-right">Baseline Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-900">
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
