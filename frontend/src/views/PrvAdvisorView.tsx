import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, CheckCircle2, Gauge, RotateCcw, ShieldAlert } from 'lucide-react'
import { computeFavadClientSide, simulatePrvSetpoint } from '../lib/api'
import type { DemoBundle, PrvSimulationResult } from '../types/pravah'

interface PrvAdvisorViewProps {
  bundle: DemoBundle
  apiBaseUrl: string | null
}

export function PrvAdvisorView({ bundle, apiBaseUrl }: PrvAdvisorViewProps) {
  const recs = bundle.prv_recommendations

  const [setpoints, setSetpoints] = useState<Record<string, number>>(() =>
    Object.fromEntries(recs.map((r) => [r.dma_id, r.recommended_prv_setpoint_m]))
  )
  const [sims, setSims] = useState<Record<string, PrvSimulationResult>>(() =>
    Object.fromEntries(
      recs.map((r) => [r.dma_id, computeFavadClientSide(r, r.recommended_prv_setpoint_m, 12.0)])
    )
  )

  // Synchronize live API FAVAD simulation (including same-origin "" on Vercel) with 120ms debounce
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
    // Immediate zero-latency client calculation while optional live API confirms
    setSims((prev) => ({
      ...prev,
      [dmaId]: computeFavadClientSide(rec, nextVal, 12.0),
    }))
  }

  const handleResetOptimal = (dmaId: string) => {
    const rec = recs.find((r) => r.dma_id === dmaId)
    if (!rec) return
    handleSliderChange(dmaId, rec.recommended_prv_setpoint_m)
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

  const chartData = recs.map((rec) => {
    const sim = sims[rec.dma_id] ?? computeFavadClientSide(rec, rec.recommended_prv_setpoint_m)
    return {
      dma: rec.dma_id,
      'Current PRV (m)': rec.current_prv_setpoint_m,
      'Target PRV (m)': sim.target_prv_setpoint_m,
      'Projected Min Tail (m)': sim.projected_min_tail_pressure_m,
    }
  })

  return (
    <div className="space-y-5">
      {/* FAVAD Physics Summary Banner */}
      <div
        className={`flex flex-col gap-3 rounded-xl border p-4 lg:flex-row lg:items-center lg:justify-between ${
          anyUnsafe
            ? 'border-[#D9402B] bg-[#D9402B]/12'
            : 'border-[#1E9FBF]/40 bg-[#12172B]'
        }`}
      >
        <div className="flex items-start gap-3">
          <Gauge className="mt-0.5 h-5 w-5 shrink-0 text-[#1E9FBF]" />
          <div>
            <h2 className="text-sm font-semibold text-white">
              SC-3 Bonus 2 — FAVAD PRV Pressure-Management Advisor (Q ∝ P^N₁)
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              Drag any zone PRV setpoint slider below to evaluate real-time FAVAD leakage reduction
              while enforcing the <span className="font-mono-num text-white">≥ 12.0 m</span>{' '}
              minimum critical tail-end service pressure standard.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-lg border border-[#1F2942] bg-[#0B1120] px-3.5 py-2 text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Safe Combined Savings
            </div>
            <div className="font-mono-num text-base font-bold text-emerald-400">
              {Math.round(totalSavedLDay).toLocaleString()} L/day ·{' '}
              {Math.round(totalSavedM3Mo).toLocaleString()} m³/mo
            </div>
          </div>
        </div>
      </div>

      {/* 3 Interactive DMA PRV Cards */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {recs.map((rec) => {
          const targetSp = setpoints[rec.dma_id] ?? rec.recommended_prv_setpoint_m
          const sim = sims[rec.dma_id] ?? computeFavadClientSide(rec, targetSp, 12.0)
          const isUnsafe = !sim.constraint_satisfied
          const isTight = sim.safety_status === 'SAFE_TIGHT_MARGIN'
          const tailBarPct = Math.max(0, Math.min(100, (sim.projected_min_tail_pressure_m / 28) * 100))
          const floorMarkerPct = (12 / 28) * 100

          return (
            <div
              key={rec.dma_id}
              className={`flex flex-col justify-between rounded-xl border p-5 transition ${
                isUnsafe
                  ? 'border-[#D9402B] bg-[#D9402B]/10'
                  : isTight
                    ? 'border-[#C9A227]/70 bg-[#12172B]'
                    : 'border-[#1F2942] bg-[#12172B]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-base font-bold text-white">
                        {rec.dma_id}
                      </span>
                      <span className="rounded bg-[#0B1120] px-2 py-0.5 font-mono-num text-[11px] text-slate-300">
                        N₁ = {rec.favad_n1.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400">
                      {rec.dma_name} · {rec.prv_id} (Tail: {rec.critical_tail_node})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResetOptimal(rec.dma_id)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#253354] bg-[#0B1120] px-2 py-1 text-[11px] text-slate-300 hover:border-[#1E9FBF] hover:text-white"
                    title="Reset to recommended safe optimal PRV setpoint"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Optimal
                  </button>
                </div>

                {/* Interactive PRV Slider */}
                <div className="mt-5 rounded-lg border border-[#1E2942] bg-[#0B1120] p-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-400">Target PRV Setpoint</span>
                    <div className="font-mono-num">
                      <span className="text-xl font-bold text-[#38BDF8]">
                        {targetSp.toFixed(2)} m
                      </span>
                      <span className="ml-2 text-xs text-slate-400">
                        (Curr {rec.current_prv_setpoint_m.toFixed(1)} m)
                      </span>
                    </div>
                  </div>

                  <input
                    type="range"
                    min={16.0}
                    max={rec.current_prv_setpoint_m}
                    step={0.01}
                    value={targetSp}
                    onChange={(e) => handleSliderChange(rec.dma_id, Number(e.target.value))}
                    className="pravah-slider mt-3 w-full"
                    aria-label={`${rec.dma_id} PRV setpoint slider`}
                  />

                  <div className="mt-1.5 flex justify-between font-mono-num text-[10px] text-slate-500">
                    <span>16.0 m</span>
                    <span className="text-emerald-400">
                      Rec: {rec.recommended_prv_setpoint_m.toFixed(2)} m
                    </span>
                    <span>{rec.current_prv_setpoint_m.toFixed(1)} m</span>
                  </div>
                </div>

                {/* Tail-End Safety Floor Meter */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Projected Min Tail Pressure</span>
                    <span
                      className={`font-mono-num font-bold ${
                        isUnsafe
                          ? 'text-[#F87171]'
                          : isTight
                            ? 'text-[#F5C443]'
                            : 'text-emerald-400'
                      }`}
                    >
                      {sim.projected_min_tail_pressure_m.toFixed(2)} m
                    </span>
                  </div>
                  <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#0B1120]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isUnsafe
                          ? 'bg-[#D9402B]'
                          : isTight
                            ? 'bg-[#C9A227]'
                            : 'bg-[#1F8A3F]'
                      }`}
                      style={{ width: `${tailBarPct}%` }}
                    />
                    <div
                      className="absolute top-0 h-full w-0.5 bg-white"
                      style={{ left: `${floorMarkerPct}%` }}
                      title="12.0 m minimum service pressure floor"
                    />
                  </div>
                  <div className="mt-1 flex justify-between font-mono-num text-[10px] text-slate-400">
                    <span>0 m</span>
                    <span className="text-slate-200">12.0 m Min Standard</span>
                    <span>Obs: {rec.observed_min_tail_pressure_m.toFixed(1)} m</span>
                  </div>
                </div>

                {/* Safety Alert Banner */}
                <div
                  className={`mt-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                    isUnsafe
                      ? 'border-[#D9402B] bg-[#D9402B]/20 text-red-200'
                      : isTight
                        ? 'border-[#C9A227]/60 bg-[#C9A227]/15 text-amber-200'
                        : 'border-[#1F8A3F]/50 bg-[#1F8A3F]/15 text-emerald-200'
                  }`}
                >
                  {isUnsafe ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D9402B]" />
                  ) : isTight ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F5C443]" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  <span>
                    {sim.warning ??
                      `Safe pressure reduction (-${sim.pressure_reduction_m.toFixed(2)} m) with ≥ 2.0 m peak safety margin.`}
                  </span>
                </div>
              </div>

              {/* FAVAD Output KPIs */}
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#1E2942] pt-4 text-center">
                <div>
                  <div className="text-[10px] uppercase text-slate-400">Leak Cut</div>
                  <div className="mt-0.5 font-mono-num text-base font-bold text-[#38BDF8]">
                    {sim.favad_leak_reduction_pct.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400">Saved / Day</div>
                  <div className="mt-0.5 font-mono-num text-base font-bold text-white">
                    {Math.round(sim.estimated_water_saved_l_day).toLocaleString()} L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400">Saved / Mo</div>
                  <div className="mt-0.5 font-mono-num text-base font-bold text-emerald-400">
                    {Math.round(sim.estimated_water_saved_m3_month).toLocaleString()} m³
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Recharts Comparison: Current vs Target PRV & Projected Tail Floor */}
      <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
        <h3 className="text-sm font-semibold text-white">
          DMA Head Profile vs. 12.0 m Minimum Service Pressure Floor
        </h3>
        <div className="mt-3 h-[250px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E2942" />
              <XAxis
                dataKey="dma"
                tick={{ fill: '#CBD5E1', fontSize: 12, fontFamily: 'JetBrains Mono' }}
                stroke="#475569"
              />
              <YAxis
                domain={[0, 38]}
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                stroke="#475569"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1120',
                  borderColor: '#263354',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <ReferenceLine
                y={12}
                stroke="#D9402B"
                strokeDasharray="5 4"
                label={{
                  value: '12.0 m Min Service Floor',
                  position: 'insideTopRight',
                  fill: '#F87171',
                  fontSize: 11,
                }}
              />
              <Bar dataKey="Current PRV (m)" fill="#475569" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Target PRV (m)" fill="#1E9FBF" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Projected Min Tail (m)" fill="#1F8A3F" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
