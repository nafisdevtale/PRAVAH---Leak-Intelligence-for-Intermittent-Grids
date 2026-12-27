import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, AlertTriangle, CheckCircle2, ShieldAlert, Zap } from 'lucide-react'
import { resolveSensitivityScenario } from '../lib/api'
import type { DemoBundle } from '../types/pravah'

interface NoiseStressViewProps {
  bundle: DemoBundle
}

const NOISE_LEVELS = [0, 2, 5, 10, 15]
const DROPOUT_LEVELS = [0, 5, 15, 30]

export function NoiseStressView({ bundle }: NoiseStressViewProps) {
  const matrix = bundle.noise_dropout_sensitivity
  const [noisePct, setNoisePct] = useState<number>(0)
  const [dropoutPct, setDropoutPct] = useState<number>(0)

  const { row: activeRow, isExactSimulated } = useMemo(
    () => resolveSensitivityScenario(matrix, noisePct, dropoutPct),
    [matrix, noisePct, dropoutPct]
  )

  const noiseChartData = matrix.gaussian_noise_sweep.map((r) => ({
    level: `${r.noise_pct}%`,
    Precision: Number((r.detection_precision * 100).toFixed(1)),
    Recall: Number((r.detection_recall * 100).toFixed(1)),
    'Area Top-2': Number((r.localization_top2_accuracy * 100).toFixed(1)),
    MAPE: Number(r.water_loss_mape_pct.toFixed(1)),
  }))

  const dropoutChartData = matrix.missing_data_dropout_sweep.map((r) => ({
    level: `${r.dropout_pct}%`,
    Precision: Number((r.detection_precision * 100).toFixed(1)),
    Recall: Number((r.detection_recall * 100).toFixed(1)),
    'Area Top-2': Number((r.localization_top2_accuracy * 100).toFixed(1)),
    MAPE: Number(r.water_loss_mape_pct.toFixed(1)),
  }))

  const allMatrixRows = [
    ...matrix.gaussian_noise_sweep,
    ...matrix.missing_data_dropout_sweep.slice(1),
    ...matrix.combined_stress,
  ]

  const statusStyles = {
    NOMINAL: {
      border: 'border-[#1F8A3F]/60 bg-[#1F8A3F]/12',
      pill: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
    },
    DEGRADED_WARN: {
      border: 'border-[#C9A227]/60 bg-[#C9A227]/12',
      pill: 'bg-[#C9A227]/20 text-[#F5C443] border-[#C9A227]/50',
      icon: <AlertTriangle className="h-4 w-4 text-[#F5C443]" />,
    },
    HIGH_UNCERTAINTY_ALERT: {
      border: 'border-[#D9402B] bg-[#D9402B]/15',
      pill: 'bg-[#D9402B]/20 text-red-300 border-[#D9402B]/60',
      icon: <ShieldAlert className="h-4 w-4 text-[#D9402B]" />,
    },
  }[activeRow.warning_level]

  return (
    <div className="space-y-5">
      {/* Interactive Stress Selector */}
      <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              SC-3 Bonus 3 — Sensor Noise & Missing-Data Resilience Harness
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Frozen model evaluated on unseen Test Days 17–21 with rolling-median stabilization,
              short-gap interpolation, and automatic confidence degradation warnings.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setNoisePct(10)
              setDropoutPct(15)
            }}
            className={`inline-flex items-center gap-1.5 self-start rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              noisePct === 10 && dropoutPct === 15
                ? 'border-[#C9A227] bg-[#C9A227]/20 text-[#F5C443]'
                : 'border-[#253354] bg-[#0B1120] text-slate-300 hover:border-[#C9A227]/60'
            }`}
          >
            <Zap className="h-3.5 w-3.5 text-[#F5C443]" />
            Combined Stress: 10% Noise + 15% Dropout
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <div className="mb-2 text-xs font-medium text-slate-300">
              Gaussian Sensor Noise (σ)
            </div>
            <div className="flex flex-wrap gap-2">
              {NOISE_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setNoisePct(lvl)
                    if (lvl !== 10 || dropoutPct !== 15) setDropoutPct(0)
                  }}
                  className={`rounded-lg border px-3.5 py-1.5 font-mono-num text-xs font-semibold transition ${
                    noisePct === lvl
                      ? 'border-[#1E9FBF] bg-[#1E9FBF] text-[#0B1120]'
                      : 'border-[#253354] bg-[#0B1120] text-slate-300 hover:border-[#1E9FBF]/60'
                  }`}
                >
                  {lvl}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-medium text-slate-300">
              Random Telemetry Dropouts (Missing NaN Rate)
            </div>
            <div className="flex flex-wrap gap-2">
              {DROPOUT_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setDropoutPct(lvl)
                    if (noisePct !== 10 || lvl !== 15) setNoisePct(0)
                  }}
                  className={`rounded-lg border px-3.5 py-1.5 font-mono-num text-xs font-semibold transition ${
                    dropoutPct === lvl
                      ? 'border-[#C9A227] bg-[#C9A227] text-[#0B1120]'
                      : 'border-[#253354] bg-[#0B1120] text-slate-300 hover:border-[#C9A227]/60'
                  }`}
                >
                  {lvl}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Telemetry Quality & Zero-NaN Status Banner */}
        <div
          className={`mt-4 flex flex-col gap-2 rounded-lg border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${statusStyles.border}`}
        >
          <div className="flex items-center gap-2.5">
            {statusStyles.icon}
            <span className="text-xs font-semibold text-white">{activeRow.scenario}</span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${statusStyles.pill}`}
            >
              {activeRow.warning_level}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px]">
            <span className="rounded bg-[#0B1120]/90 px-2.5 py-1 text-emerald-300">
              NaNs After Cleaning: {activeRow.nan_count_after_cleaning}
            </span>
            <span className="rounded bg-[#0B1120]/90 px-2.5 py-1 text-slate-300">
              Conf. Scale: {activeRow.confidence_degradation_factor.toFixed(2)}×
            </span>
            <span className="rounded bg-[#0B1120]/90 px-2.5 py-1 text-[#38BDF8]">
              {isExactSimulated ? 'EXACT WNTR RUN' : 'CLIENT INTERPOLATED'}
            </span>
          </div>
        </div>
      </div>

      {/* Live Scenario KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs text-slate-400">Detection Precision</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-400">
            {(activeRow.detection_precision * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs text-slate-400">Detection Recall</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[#38BDF8]">
            {(activeRow.detection_recall * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs text-slate-400">Area Top-1 Acc.</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-white">
            {(activeRow.localization_top1_accuracy * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs text-slate-400">Area Top-2 Acc.</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[#38BDF8]">
            {(activeRow.localization_top2_accuracy * 100).toFixed(1)}%
          </div>
        </div>
        <div className="col-span-2 rounded-xl border border-[#1F2942] bg-[#12172B] p-4 lg:col-span-1">
          <div className="text-xs text-slate-400">Water-Loss MAPE</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[#F5C443]">
            {activeRow.water_loss_mape_pct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Degradation Curves */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#1E9FBF]" />
            <h3 className="text-sm font-semibold text-white">
              Degradation Curve — Gaussian Sensor Noise (0% → 15%)
            </h3>
          </div>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={noiseChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2942" />
                <XAxis
                  dataKey="level"
                  tick={{ fill: '#CBD5E1', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  stroke="#475569"
                />
                <YAxis
                  domain={[0, 105]}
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
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="Precision" stroke="#34D399" strokeWidth={2.2} />
                <Line type="monotone" dataKey="Recall" stroke="#1E9FBF" strokeWidth={2.2} />
                <Line type="monotone" dataKey="Area Top-2" stroke="#C9A227" strokeWidth={2.2} />
                <Line
                  type="monotone"
                  dataKey="MAPE"
                  name="Water-Loss MAPE (%)"
                  stroke="#D9402B"
                  strokeDasharray="5 3"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#C9A227]" />
            <h3 className="text-sm font-semibold text-white">
              Degradation Curve — Random Telemetry Dropouts (0% → 30%)
            </h3>
          </div>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dropoutChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2942" />
                <XAxis
                  dataKey="level"
                  tick={{ fill: '#CBD5E1', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  stroke="#475569"
                />
                <YAxis
                  domain={[0, 105]}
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
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="Precision" stroke="#34D399" strokeWidth={2.2} />
                <Line type="monotone" dataKey="Recall" stroke="#1E9FBF" strokeWidth={2.2} />
                <Line type="monotone" dataKey="Area Top-2" stroke="#C9A227" strokeWidth={2.2} />
                <Line
                  type="monotone"
                  dataKey="MAPE"
                  name="Water-Loss MAPE (%)"
                  stroke="#D9402B"
                  strokeDasharray="5 3"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Full Verified Matrix Table */}
      <div className="overflow-hidden rounded-xl border border-[#1F2942] bg-[#12172B]">
        <div className="border-b border-[#1F2942] px-4 py-3">
          <h3 className="text-sm font-semibold text-white">
            Verified Stress-Test Evaluation Matrix (Zero Retraining · Zero NaNs)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0B1120]/80 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Scenario</th>
                <th className="px-4 py-2.5 text-right">Precision</th>
                <th className="px-4 py-2.5 text-right">Recall</th>
                <th className="px-4 py-2.5 text-right">Area T1</th>
                <th className="px-4 py-2.5 text-right">Area T2</th>
                <th className="px-4 py-2.5 text-right">Loss MAPE</th>
                <th className="px-4 py-2.5 text-right">NaNs</th>
                <th className="px-4 py-2.5">Alert Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2942]">
              {allMatrixRows.map((r) => {
                const isSelected =
                  Math.abs(r.noise_pct - noisePct) < 0.01 &&
                  Math.abs(r.dropout_pct - dropoutPct) < 0.01
                return (
                  <tr
                    key={r.scenario}
                    onClick={() => {
                      setNoisePct(r.noise_pct)
                      setDropoutPct(r.dropout_pct)
                    }}
                    className={`cursor-pointer transition ${
                      isSelected ? 'bg-[#1E9FBF]/15' : 'hover:bg-[#17203B]/50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-medium text-white">{r.scenario}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-emerald-400">
                      {(r.detection_precision * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-[#38BDF8]">
                      {(r.detection_recall * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-slate-200">
                      {(r.localization_top1_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-slate-200">
                      {(r.localization_top2_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-[#F5C443]">
                      {r.water_loss_mape_pct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-emerald-400">
                      {r.nan_count_after_cleaning}
                    </td>
                    <td className="px-4 py-2.5 font-mono-num text-[11px] text-slate-300">
                      {r.warning_level}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
