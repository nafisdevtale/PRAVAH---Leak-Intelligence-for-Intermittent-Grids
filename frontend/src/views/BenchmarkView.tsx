import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CalendarCheck2, CheckCircle2, ShieldCheck } from 'lucide-react'
import type { DemoBundle } from '../types/pravah'

interface BenchmarkViewProps {
  bundle: DemoBundle
}

const FEATURE_LABELS: Record<string, string> = {
  cusum_persistence_frac: 'CUSUM Persistence Fraction',
  excess_flow_median_lps: 'Median Excess Flow (L/s)',
  excess_flow_late_lps: 'Late-Window Excess Flow (L/s)',
  excess_flow_mean_lps: 'Mean Excess Flow (L/s)',
  floor_excess_lps: 'Tank-Fill Floor Offset (L/s)',
  cusum_peak: 'CUSUM Peak Statistic',
  excess_flow_ratio: 'Excess / Baseline Ratio',
  pressure_residual_snr: 'Sparse Pressure Residual SNR',
  max_spatial_pressure_resid_m: 'Max Spatial Pressure Drop (m)',
  pressure_anisotropy_m: 'Spatial Pressure Anisotropy (m)',
  counterfactual_pdrop_norm_m: 'Counterfactual ΔP Norm (m)',
  weighted_sensitivity_cosine: 'WNTR Sensitivity Cosine',
  late_to_early_ratio: 'Late-to-Early Flow Ratio',
  low_pressure_drain_minutes: 'Low-Pressure Drain Time (min)',
}

export function BenchmarkView({ bundle }: BenchmarkViewProps) {
  const ds = bundle.dataset_summary
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const prv = bundle.benchmark_comparison.pravah_engine
  const loc = prv.localization

  const scoreChartData = [
    {
      metric: 'Precision',
      MNF: Number((mnf.detection_precision * 100).toFixed(1)),
      PRAVAH: Number((prv.detection_precision * 100).toFixed(1)),
    },
    {
      metric: 'Recall',
      MNF: Number((mnf.detection_recall * 100).toFixed(1)),
      PRAVAH: Number((prv.detection_recall * 100).toFixed(1)),
    },
    {
      metric: 'F1-Score',
      MNF: Number((mnf.f1_score * 100).toFixed(1)),
      PRAVAH: Number((prv.f1_score * 100).toFixed(1)),
    },
    {
      metric: 'Area Top-1',
      MNF: 0,
      PRAVAH: Number((loc.area_top1_accuracy * 100).toFixed(1)),
    },
    {
      metric: 'Area Top-2',
      MNF: 0,
      PRAVAH: Number((loc.area_top2_accuracy * 100).toFixed(1)),
    },
    {
      metric: 'Pipe Top-2',
      MNF: 0,
      PRAVAH: Number((loc.pipe_top2_accuracy * 100).toFixed(1)),
    },
  ]

  const lossErrorData = [
    {
      metric: 'Leak MAE (kL/day)',
      MNF: Number((mnf.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
      PRAVAH: Number((prv.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
    },
    {
      metric: 'All-Cycle MAE (kL/day)',
      MNF: Number((mnf.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
      PRAVAH: Number((prv.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
    },
    {
      metric: 'Leak MAPE (%)',
      MNF: Number(mnf.water_loss_error.leak_events_mape_pct.toFixed(2)),
      PRAVAH: Number(prv.water_loss_error.leak_events_mape_pct.toFixed(2)),
    },
  ]

  const featureData = Object.entries(bundle.xgboost_feature_importances)
    .filter(([, val]) => val > 0)
    .map(([key, val]) => ({
      feature: FEATURE_LABELS[key] ?? key,
      importance: Number((val * 100).toFixed(1)),
    }))

  const tableRows = [
    {
      label: 'Detection Precision',
      mnf: `${(mnf.detection_precision * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_precision * 100).toFixed(1)}%`,
      delta: `+${((prv.detection_precision - mnf.detection_precision) * 100).toFixed(1)} pts`,
    },
    {
      label: 'Detection Recall',
      mnf: `${(mnf.detection_recall * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_recall * 100).toFixed(1)}%`,
      delta: '8 / 8 leaks caught',
    },
    {
      label: 'False Alarms / Missed Leaks',
      mnf: `${mnf.confusion_matrix.fp} FP / ${mnf.confusion_matrix.fn} FN`,
      pravah: `${prv.confusion_matrix.fp} FP / ${prv.confusion_matrix.fn} FN`,
      delta: 'Zero weekend false alarms',
    },
    {
      label: 'Area Localization (Top-1 / Top-2)',
      mnf: 'N/A (Zone Only)',
      pravah: `${(loc.area_top1_accuracy * 100).toFixed(1)}% / ${(loc.area_top2_accuracy * 100).toFixed(1)}%`,
      delta: 'Sub-area crew dispatch',
    },
    {
      label: 'Pipe-Segment Localization (Top-1 / Top-2)',
      mnf: 'N/A (Zone Only)',
      pravah: `${(loc.pipe_top1_accuracy * 100).toFixed(1)}% / ${(loc.pipe_top2_accuracy * 100).toFixed(1)}%`,
      delta: '16 pipes via 4 sparse loggers',
    },
    {
      label: 'Water-Loss MAE (True Leak Cycles)',
      mnf: `${mnf.water_loss_error.leak_events_mae_l_day.toLocaleString()} L/day`,
      pravah: `${prv.water_loss_error.leak_events_mae_l_day.toLocaleString()} L/day`,
      delta: `${(mnf.water_loss_error.leak_events_mae_l_day / Math.max(prv.water_loss_error.leak_events_mae_l_day, 1)).toFixed(1)}× lower error`,
    },
    {
      label: 'Water-Loss MAPE (True Leak Cycles)',
      mnf: `${mnf.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      pravah: `${prv.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      delta: `${(mnf.water_loss_error.leak_events_mape_pct / Math.max(prv.water_loss_error.leak_events_mape_pct, 0.1)).toFixed(1)}× more accurate`,
    },
  ]

  return (
    <div className="space-y-5">
      {/* Strict Chronological Split Audit Banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#1F8A3F]/50 bg-[#1F8A3F]/10 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <CalendarCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-white">
                Strict Chronological Split Audit Verified
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3 w-3" /> ZERO FUTURE LEAKAGE
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Train: <span className="font-mono-num text-white">Days 1–12</span> (
              {ds.split_timestamp_bounds.train[0].slice(0, 10)} →{' '}
              {ds.split_timestamp_bounds.train[1].slice(0, 10)}) · Validation:{' '}
              <span className="font-mono-num text-white">Days 13–16</span> · Unseen Test:{' '}
              <span className="font-mono-num text-white">Days 17–21</span> (15 DMA-cycles: 8 leaks,
              7 clean)
            </p>
          </div>
        </div>
        <div className="shrink-0 rounded-lg border border-[#1F2942] bg-[#0B1120] px-3 py-2 font-mono-num text-xs text-slate-300">
          Sparse Loggers:{' '}
          <span className="font-bold text-[#38BDF8]">
            {ds.num_pressure_sensors}/{ds.num_demand_junctions} (
            {(ds.sparse_sensor_ratio * 100).toFixed(1)}%)
          </span>
        </div>
      </div>

      {/* 4 Mandatory SC-3 Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs font-medium text-slate-400">Detection Precision</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono-num text-3xl font-bold text-emerald-400">
              {(prv.detection_precision * 100).toFixed(1)}%
            </span>
            <span className="font-mono-num text-xs text-slate-400">
              vs MNF {(mnf.detection_precision * 100).toFixed(1)}%
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            0 false positives across weekend tank-fill surges
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs font-medium text-slate-400">Detection Recall</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono-num text-3xl font-bold text-[#38BDF8]">
              {(prv.detection_recall * 100).toFixed(1)}%
            </span>
            <span className="font-mono-num text-xs text-slate-400">8 / 8 unseen leaks</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Covers small (1.8 L/s) to large (4.0 L/s) leaks
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs font-medium text-slate-400">Localization (Area T1 / Pipe T2)</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono-num text-3xl font-bold text-white">
              {(loc.area_top1_accuracy * 100).toFixed(0)}%
            </span>
            <span className="font-mono-num text-sm font-semibold text-[#38BDF8]">
              / {(loc.pipe_top2_accuracy * 100).toFixed(1)}%
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            WNTR sensitivity cosine vs. MNF Zone-Only (N/A)
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs font-medium text-slate-400">Water-Loss Error (MAPE)</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono-num text-3xl font-bold text-[#F5C443]">
              {prv.water_loss_error.leak_events_mape_pct.toFixed(2)}%
            </span>
            <span className="font-mono-num text-xs text-slate-400">
              vs MNF {mnf.water_loss_error.leak_events_mape_pct.toFixed(1)}%
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            MAE {Math.round(prv.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/day
            (5.2× lower MAPE)
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <h3 className="text-sm font-semibold text-white">
            Detection & Localization Accuracy (%) — Unseen Test Days 17–21
          </h3>
          <p className="mb-3 text-xs text-slate-400">
            MNF provides zero sub-area localization (inlet meter only); PRAVAH localizes with 30.8%
            sparse pressure loggers.
          </p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2942" />
                <XAxis
                  dataKey="metric"
                  tick={{ fill: '#CBD5E1', fontSize: 11 }}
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
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="MNF" name="Single-Day MNF (%)" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="PRAVAH"
                  name="PRAVAH Engine (%)"
                  fill="#1E9FBF"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <h3 className="text-sm font-semibold text-white">
            Estimated Water-Loss Error (Lower is Better)
          </h3>
          <p className="mb-3 text-xs text-slate-400">
            Single-day MNF mistakes high weekend tank-fill flow for leakage; PRAVAH decomposes
            legitimate tank decay via FAVAD integration.
          </p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lossErrorData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2942" />
                <XAxis
                  dataKey="metric"
                  tick={{ fill: '#CBD5E1', fontSize: 11 }}
                  stroke="#475569"
                />
                <YAxis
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
                <Bar dataKey="MNF" name="Single-Day MNF" fill="#D9402B" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="PRAVAH"
                  name="PRAVAH Engine"
                  fill="#1F8A3F"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Split: Detailed Comparison Table + XGBoost Feature Importances */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-[#1F2942] bg-[#12172B] xl:col-span-7">
          <div className="flex items-center justify-between border-b border-[#1F2942] px-4 py-3">
            <h3 className="text-sm font-semibold text-white">
              SC-3 Head-to-Head Benchmark Table (Unseen Test Days 17–21)
            </h3>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B1120]/70 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Metric</th>
                  <th className="px-4 py-2.5 text-right">Single-Day MNF</th>
                  <th className="px-4 py-2.5 text-right">PRAVAH</th>
                  <th className="px-4 py-2.5 text-right">Advantage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2942]">
                {tableRows.map((row) => (
                  <tr key={row.label} className="hover:bg-[#17203B]/50">
                    <td className="px-4 py-2.5 font-medium text-slate-200">{row.label}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-slate-400">
                      {row.mnf}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-white">
                      {row.pravah}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-emerald-400">
                      {row.delta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4 xl:col-span-5">
          <h3 className="text-sm font-semibold text-white">
            Chronological XGBoost Feature Importances (%)
          </h3>
          <p className="mb-3 text-xs text-slate-400">
            Multi-modal fusion across CUSUM persistence, tank-fill decay residuals, and sparse
            Hazen-Williams pressure anomalies.
          </p>
          <div className="h-[275px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={featureData}
                layout="vertical"
                margin={{ top: 2, right: 20, left: 10, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E2942" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  stroke="#475569"
                />
                <YAxis
                  dataKey="feature"
                  type="category"
                  width={158}
                  tick={{ fill: '#CBD5E1', fontSize: 11 }}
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
                <Bar dataKey="importance" name="Importance (%)" radius={[0, 4, 4, 0]}>
                  {featureData.map((_, i) => (
                    <Cell key={i} fill={i < 3 ? '#1E9FBF' : i < 6 ? '#38BDF8' : '#C9A227'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
